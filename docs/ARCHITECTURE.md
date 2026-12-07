# Architecture

How **Huffaz API** is structured, why storage and background jobs are split the way they are, and how tenancy is enforced. Endpoints and local setup are in the [README](../README.md).

<p align="center">
  <img src="images/architecture-flowchart.png" alt="Huffaz API Architecture — NestJS API Hub, Auth & Throttler, Pure Streak Rules, Redis 8 Cache & BullMQ, PostgreSQL 17, MongoDB 8, Notification Worker, and Live Dashboard" width="100%" />
</p>

## Design goals

1. Isolate HTTP/WebSocket traffic (`dist/main.js`) from slow outbound webhooks (`dist/worker.js`) using one Docker image and two processes.
2. Enforce institution boundaries in the database (composite foreign keys) as well as in service queries (`StudentsService.scope`).
3. Keep daily pace and streak logic (`src/students/summary.ts`) as pure TypeScript functions so unit tests need no databases.
4. Serve hot student summaries from Redis while keeping lesson logs strongly consistent in PostgreSQL.

## Process & module layout

| Component | Entry / Path | Responsibility |
| --- | --- | --- |
| **HTTP + WS API** | `src/main.ts` -> `AppModule` | Runs startup migration, global `ValidationPipe`, `ThrottlerGuard`, `AuthGuard`, REST routes, static dashboard (`public/dashboard.html`) and `/live` Socket.IO gateway |
| **Notification Worker** | `src/worker.ts` -> `WorkerModule` | Headless Nest application context (`databaseModule({ migrate: false })`) consuming the `notifications` BullMQ queue (`NotificationsProcessor`) |
| **Auth & Security** | `src/auth/` | Scrypt password hashing (`16`-byte random salt, `timingSafeEqual`), 8-hour JWT signing, `@Public()` / `@Roles()` decorators and global `AuthGuard` |
| **Students & Streaks** | `src/students/` | Role-scoped queries, decimal mushaf logging (`0.25..604` pages), pure `summarise()` streak calculator, 60 s Redis cache read/invalidation |
| **Activity Audit** | `src/activity/` | Global Mongoose `ActivityService` writing append-only audit events (`institutionId`, `actorId`, `action`, `entityId`, `at`) |
| **Core & Config** | `src/config.ts`, `src/database/`, `src/common/` | Strict env validation at boot (enforces `>= 32`-char `JWT_SECRET`), TypeORM entities & `Init1796515200000` migration, Redis client |

## Lesson logging & notification flow

```mermaid
sequenceDiagram
  participant C as Client / Dashboard
  participant A as NestJS API (main.ts)
  participant P as PostgreSQL 17
  participant R as Redis 8
  participant M as MongoDB 8
  participant W as BullMQ Worker (worker.ts)
  participant N as Webhook (optional)

  C->>A: POST /students/:id/logs (JWT + role)
  A->>P: Insert lesson_logs (scoped institution)
  A->>R: DEL summary:{studentId}:{today}
  A->>M: Insert Activity (lesson.logged)
  opt Student has parentId
    A->>R: Enqueue BullMQ 'lesson-logged' (5 attempts, 2s backoff)
  end
  A-->>C: Emit 'lesson.logged' to scoped Socket.IO rooms
  R->>W: Dequeue 'lesson-logged'
  W->>P: Insert notifications row (orIgnore on log_id)
  alt sent_at is null & NOTIFY_WEBHOOK_URL set
    W->>N: POST JSON payload (10s timeout)
    W->>P: Update notifications.sent_at
  end
```

## Multi-tenancy & access model

- **Database boundary (`src/database/init.migration.ts`):** `users` and `students` expose `unique (id, institution_id)` composite keys. Foreign keys on `students (teacher_id, institution_id)`, `students (parent_id, institution_id)`, and `lesson_logs (student_id, institution_id)` make cross-institution references impossible at the SQL level. Row-level security is enabled on all five tables with no policies, blocking public Supabase REST access while the API connects as owner.
- **Query scoping (`StudentsService.scope`):** `admin` accesses every student in their institution, `teacher` only students where `teacherId === user.id`, and `parent` only students where `parentId === user.id`. Unauthorized or cross-tenant lookups return `404 NotFoundException`.
- **Live socket rooms (`LiveGateway`):** Socket.IO authenticates `socket.handshake.auth.token` before the connection completes and joins `institution:${institutionId}` for admins or `user:${id}` for teachers and parents.

## Design trade-offs

| Decision | Benefit | Trade-off |
| --- | --- | --- |
| **One Docker image, two commands** | Shared TypeORM entities and config; slow webhooks cannot block API threads | Requires deploying/running two processes (`api` and `worker`) |
| **Redis 60 s cache on summaries** | Reduces repeated Postgres 365-day log scans on dashboard refreshes | Up to 60 s staleness if cache invalidation fails |
| **PostgreSQL + MongoDB split** | Strict relational integrity for core records, schema-free append-only audit trail | Operates a third datastore beyond Postgres + Redis |
| **Unique `log_id` on notifications** | Safe BullMQ retries (`attempts: 5`, exponential `2s` backoff) never duplicate rows | At-least-once webhook delivery; consumers must deduplicate on notification `id` |
| **In-memory Socket.IO adapter** | Simple single-node deployment (`replicas: 1` in `k8s/app.yaml`) | Scaling API horizontally beyond 1 pod requires `@socket.io/redis-adapter` |

## Testing & verification layers

| Layer | Runner / Command | Coverage |
| --- | --- | --- |
| **Unit** | `npm test` (`vitest.config.ts`) | Password scrypt hashing (`password.spec.ts`), pure streak & weekly off-day rules (`summary.spec.ts`), config & Redis TLS parsing (`config.spec.ts`) |
| **Integration / E2E** | `npm run test:e2e` (`test/app.e2e-spec.ts`) | Auth rate limits, validation, role isolation, cross-tenant rejection, Postgres + Mongo + Redis + BullMQ retry + Socket.IO checks against real services |
| **Process smoke** | `npm run smoke` (`scripts/smoke.mjs`) | Boots built `dist/main.js` and `dist/worker.js`, exercises full login -> student -> lesson log -> summary -> local webhook receipt |
| **Browser E2E** | `npm run e2e:browser` (`e2e/dashboard.pw.ts`) | Playwright Chromium verifies parent dashboard receives a live `lesson.logged` update without reloading |
| **Kubernetes CI** | `.github/workflows/ci.yml` (`kubernetes` job) | Builds Docker image, loads into `kind`, deploys Postgres/Mongo/Redis + `api` (1 replica) + `worker` (2 replicas), verifies `/health` |

## Planned improvements

| Area | Today | Next step |
| --- | --- | --- |
| **Write durability** | Enqueue after Postgres commit (logged error if Redis is down) | Transactional outbox table drained by the worker |
| **Horizontal WS scale** | Single API replica (`k8s/app.yaml`) | Add Redis adapter for multi-replica Socket.IO fan-out |
| **Schedule flexibility** | Institution goals, timezone and off-days use defaults | Admin endpoints to update institution settings and holiday calendars |
| **Lifecycle CRUD** | Create + read flows only | Edit/delete endpoints, password reset and token revocation |
