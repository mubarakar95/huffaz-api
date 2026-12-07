<div align="center">
  <a href="https://github.com/mubarakar95/huffaz-api">
    <img src="docs/images/huffaz-logo.png" alt="Huffaz API logo" width="144" />
  </a>

  <h1>Huffaz API</h1>

  <p><b>Multi-tenant Quran memorization (Hifz) backend — NestJS, PostgreSQL, MongoDB, Redis &amp; BullMQ, and WebSockets</b></p>

  <p>
    <a href="https://github.com/mubarakar95/huffaz-api/actions/workflows/ci.yml"><img src="https://github.com/mubarakar95/huffaz-api/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <img src="https://img.shields.io/badge/NestJS-12-1B4332?logo=nestjs&logoColor=white" alt="NestJS 12" />
    <img src="https://img.shields.io/badge/PostgreSQL-17-2D6A4F?logo=postgresql&logoColor=white" alt="PostgreSQL 17" />
    <img src="https://img.shields.io/badge/MongoDB-8-3ECF8E?logo=mongodb&logoColor=white" alt="MongoDB 8" />
    <img src="https://img.shields.io/badge/Redis_%2B_BullMQ-8-2D6A4F?logo=redis&logoColor=white" alt="Redis and BullMQ" />
    <img src="https://img.shields.io/badge/Socket.IO-%2Flive-455A64?logo=socketdotio&logoColor=white" alt="Socket.IO" />
    <img src="https://img.shields.io/badge/Docker_%26_K8s-Ready-DBBE7D?labelColor=1B4332" alt="Docker and Kubernetes Ready" />
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#api--websockets">API &amp; WebSockets</a> ·
    <a href="#data-model">Data Model</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#checks--ci">Checks &amp; CI</a> ·
    <a href="#deployment">Deployment</a>
  </p>

  <br />

  <img src="docs/images/hero-banner.jpg" alt="Huffaz API — NestJS Backend with JWT Roles, PostgreSQL 17, MongoDB 8, Redis Cache, BullMQ Worker, and Live WebSockets" width="100%" />
</div>

<br />

**Huffaz API** is a dedicated backend architecture project built for the Huffaz Quran-memorization domain. It handles institution sign-up, role-scoped lesson logging across the three daily Hifz tracks (**Sabaq** new lesson, **Sabqi** recent revision, **Manzil** older revision), streak calculation, live WebSocket updates, append-only activity auditing, and queued parent webhook notifications.

> **Project status:** Standalone backend architecture experiment using test data. It is **not connected** to the production [`huffaz`](https://github.com/mubarakar95/huffaz) web dashboard or [`huffaz-app`](https://github.com/mubarakar95/huffaz-app) mobile client.

---

## Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [API & WebSockets](#api--websockets)
4. [Data model](#data-model)
5. [Security & tenancy](#security--tenancy)
6. [Tech stack](#tech-stack)
7. [Project structure](#project-structure)
8. [Getting started](#getting-started)
9. [Configuration](#configuration)
10. [Checks & CI](#checks--ci)
11. [Deployment](#deployment)
12. [Known limitations & roadmap](#known-limitations--roadmap)
13. [Related projects](#related-projects)
14. [License](#license)

---

## Features

<table>
  <tr>
    <td valign="top" width="50%">
      <h4>Domain API &amp; streak engine</h4>
      <ul>
        <li><b>Three Hifz tracks:</b> log decimal page progress (<code>0.25</code>–<code>604</code> pages, up to 2 decimal places) for <b>Sabaq</b>, <b>Sabqi</b>, and <b>Manzil</b>, rejecting future dates relative to the institution's timezone (default <code>Asia/Dubai</code>).</li>
        <li><b>Pure streak evaluation:</b> checks all three daily goals (default <code>1 / 10 / 20</code> pages), preserves chains across configured <code>weekly_off_days</code>, and leaves the open current day non-breaking.</li>
        <li><b>Institution onboarding:</b> transactional admin &amp; institution registration plus role-scoped teacher and parent creation.</li>
      </ul>
      <h4>Multi-store persistence &amp; caching</h4>
      <ul>
        <li><b>PostgreSQL 17 (TypeORM):</b> core relational tables with composite foreign keys enforcing strict institution isolation.</li>
        <li><b>Redis 8 cache:</b> serves hot student summaries (<code>summary:&lt;studentId&gt;:&lt;today&gt;</code>, 60 s TTL) and invalidates immediately on new logs.</li>
        <li><b>MongoDB 8 audit log:</b> append-only <code>Activity</code> collection recording institution, actor, action, entity ID, and timestamp.</li>
      </ul>
    </td>
    <td valign="top" width="50%">
      <h4>Live updates &amp; async worker</h4>
      <ul>
        <li><b>Real-time WebSockets (<code>/live</code>):</b> Socket.IO gateway pushes <code>lesson.logged</code> events strictly to the institution's admin room and the student's assigned teacher and parent rooms.</li>
        <li><b>BullMQ worker process (<code>dist/worker.js</code>):</b> separates webhook delivery (e.g., n8n or email gateway via <code>NOTIFY_WEBHOOK_URL</code>) with 5 attempts and 2 s exponential backoff.</li>
        <li><b>Idempotent notifications:</b> unique constraint on <code>log_id</code> prevents duplicate notification records across queue retries.</li>
      </ul>
      <h4>Operations &amp; built-in trial UI</h4>
      <ul>
        <li><b>Live test dashboard:</b> lightweight client served at <code>/dashboard.html</code> displaying student totals, streaks, and live WebSocket feed updates without page reload.</li>
        <li><b>Health readiness check:</b> public <code>GET /health</code> verifies Postgres, Redis, and MongoDB connectivity (HTTP <code>200</code> / <code>503</code>).</li>
        <li><b>Container &amp; K8s ready:</b> multi-stage Node 22 Dockerfile, Docker Compose stack, and Kubernetes manifests verified against a CI <code>kind</code> cluster.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Architecture

<p align="center">
  <img src="docs/images/architecture-flowchart.png" alt="Huffaz API Architecture — NestJS API Hub, Auth &amp; Throttler, Pure Streak Rules, Redis 8 Cache &amp; BullMQ, PostgreSQL 17, MongoDB 8, Notification Worker, and Live Dashboard" width="100%" />
</p>

| Decision | Choice | Trade-off |
| --- | --- | --- |
| **Two processes from one image** | `dist/main.js` (HTTP + WS + startup migrations) and `dist/worker.js` (BullMQ consumer) | Slow external webhooks cannot block API requests, at the cost of running two containers |
| **Database-level tenancy** | Composite `unique (id, institution_id)` foreign keys across child tables | Prevents cross-tenant row linking even on service bugs |
| **Polyglot storage split** | Postgres for core relational data, MongoDB for audit trail, Redis for cache & queues | Adds operational footprint (three datastores) |
| **RLS lockdown** | Row-level security enabled on all 5 Postgres tables with zero policies | Blocks public Supabase REST exposure; API connects as table owner |

Full request sequence diagrams, entity relationships and trade-offs are documented in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## API & WebSockets

All routes run under a global strict `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) and global `AuthGuard` unless explicitly marked `@Public()`.

| Method &amp; Path | Auth / Role | Purpose |
| --- | --- | --- |
| `POST /auth/register` | Public (rate-limited) | Transactionally create an `Institution` and its initial `admin` user; returns 8 h JWT |
| `POST /auth/login` | Public (rate-limited) | Verify scrypt hash and issue an 8 h JWT + role |
| `GET /auth/me` | Signed in | Return decoded `{ id, institutionId, role }` |
| `POST /users` | `admin` | Create a `teacher` or `parent` inside the admin's institution (`409` on duplicate email) |
| `GET /users` | `admin` | List users in the institution ordered by name |
| `GET /students` | `admin`, `teacher`, `parent` | List role-scoped students (`admin`: all; `teacher`: assigned; `parent`: own children) |
| `POST /students` | `admin` | Create a student, validating optional `teacherId` / `parentId` belong to the same institution |
| `POST /students/:id/logs` | `admin`, `teacher` | Record `sabaq`, `sabqi`, or `manzil` log, clear Redis cache, audit to Mongo, queue notification &amp; emit WS |
| `GET /students/:id/logs` | Scoped role | Return up to 100 recent lesson logs ordered by `day DESC, createdAt DESC` |
| `GET /students/:id/summary` | Scoped role | Compute `{ today, metToday, streak, cached }` (Redis 60 s TTL backed by 365-day Postgres scan) |
| `GET /activity` | `admin` | Latest 50 append-only activity records from MongoDB for the institution |
| `GET /health` | Public (`@SkipThrottle`) | Check Postgres (`SELECT 1`), Redis (`PING`), and MongoDB (`admin().ping()`) |
| `GET /dashboard.html` | Public static asset | Minimal browser dashboard connecting via REST + `/live` WebSocket |
| `WS /live` | Valid JWT in handshake | Emits `lesson.logged` exclusively to `institution:<id>` and matching `user:<id>` rooms |

---

## Data model

PostgreSQL schema initialized at API startup via `Init1796515200000` (`src/database/init.migration.ts`):

| Table | Columns / Highlights | Isolation &amp; Integrity |
| --- | --- | --- |
| `institutions` | `id`, `name`, `timezone` (`Asia/Dubai`), `weekly_off_days`, `goal_sabaq` (`1`), `goal_sabqi` (`10`), `goal_manzil` (`20`) | Root tenant record; goals stored as `numeric(5,2)` |
| `users` | `id`, `institution_id`, `email` (lowercase unique), `password_hash`, `name`, `role` (`admin \| teacher \| parent`) | `unique (id, institution_id)` composite key |
| `students` | `id`, `institution_id`, `name`, `teacher_id`, `parent_id` | Composite FKs bind `teacher_id` &amp; `parent_id` to same institution |
| `lesson_logs` | `id`, `institution_id`, `student_id`, `day`, `track`, `pages` (`> 0` and `<= 604`), `created_by`, `created_at` | Composite FK to `students (id, institution_id)`; indexed on `(student_id, day)` |
| `notifications` | `id`, `institution_id`, `user_id`, `log_id` (unique), `message`, `sent_at` | Unique `log_id` enforces one notification row per lesson |

Alongside PostgreSQL, MongoDB stores append-only **Activity** events (`{ institutionId, actorId, action, entityId, at }`) indexed on `{ institutionId: 1, at: -1 }`.

---

## Security & tenancy

- **Password hashing (`src/auth/password.ts`):** Node `crypto.scrypt` with 16-byte random salt (`64`-byte derived key) verified via `timingSafeEqual`.
- **Fail-closed tenancy:** Any cross-institution or unauthorized `:id` lookup returns `404 NotFoundException`, preventing resource enumeration.
- **Throttling:** Global rate limit (`300` req/min via `@nestjs/throttler`) plus strict `AUTH_RATE_LIMIT` per minute on `/auth/register` and `/auth/login`.
- **Startup config validation (`src/config.ts`):** Refuses to boot if `JWT_SECRET` is missing or shorter than 32 characters (`DATABASE_URL`, `MONGO_URL`, `REDIS_URL` required).

---

## Tech stack

| Area | Choice |
| --- | --- |
| **Framework &amp; runtime** | NestJS 12 (`@nestjs/core`, `@nestjs/platform-express`), Node 22, TypeScript 6 (ESM) |
| **Validation &amp; security** | `class-validator`, `class-transformer`, `@nestjs/jwt`, `@nestjs/throttler`, Node `crypto.scrypt` |
| **Relational DB** | PostgreSQL 17 via TypeORM + `pg` (migrations executed by API process on boot) |
| **Document audit store** | MongoDB 8 via Mongoose (`@nestjs/mongoose`) |
| **Cache &amp; job queue** | Redis 8 via `ioredis` + BullMQ (`@nestjs/bullmq`, exponential retry backoff) |
| **Realtime transport** | Socket.IO (`@nestjs/platform-socket.io`, `/live` namespace) |
| **Quality &amp; testing** | Vitest (`vitest run`), Supertest, Playwright, `mongodb-memory-server`, `oxlint`, Prettier |
| **Containers &amp; orchestration** | Multi-stage `Dockerfile` (`node:22-slim`), `docker-compose.yml`, Kubernetes (`k8s/`) |

---

## Project structure

```text
src/
  activity/        MongoDB activity schema, append-only service & GET /activity controller
  auth/            JWT + scrypt AuthController, AuthGuard, @Public / @Roles decorators
  common/          Timezone date utilities and RedisService lifecycle client
  database/        TypeORM EntitiesModule and Init1796515200000 PostgreSQL migration
  health/          GET /health readiness probe (Postgres + Redis + Mongo)
  live/            Socket.IO /live WebSocket gateway with JWT room scoping
  notifications/   BullMQ NotificationsQueue producer & NotificationsProcessor consumer
  students/        StudentsController, StudentsService (Redis caching) & pure streak rules
  users/           Admin-only UsersController (create & list teachers/parents)
  main.ts          HTTP + WebSocket server entrypoint
  worker.ts        Headless BullMQ worker entrypoint
public/            Minimal /dashboard.html live verification client
test/              End-to-end Vitest integration suite (app.e2e-spec.ts)
e2e/               Playwright Chromium WebSocket UI test (dashboard.pw.ts)
scripts/           Two-process smoke script (smoke.mjs) & temporary DB harness (with-services.mjs)
k8s/               Kubernetes Deployments/Service manifests for API, 2 workers & local DBs
```

---

## Getting started

### Option 1 — Docker Compose (recommended)

```bash
git clone https://github.com/mubarakar95/huffaz-api.git
cd huffaz-api
cp .env.example .env
# Generate a >=32 character secret into .env (JWT_SECRET=...)
openssl rand -hex 32
docker compose up --build
```

Services started by `docker-compose.yml`: `postgres` (`postgres:17`), `mongo` (`mongo:8`), `redis` (`redis:8`), `api` (`127.0.0.1:3000`, health-checked before `worker` starts), and `worker` (`node dist/worker.js`).

### Option 2 — Local Node processes (Node >= 22 + external Postgres, Mongo, Redis)

```bash
npm ci
npm run build
set -a; . ./.env; set +a
npm start             # Runs Postgres migration + starts API on PORT (default 3000)
npm run start:worker  # Run in a second terminal for BullMQ notification delivery
```

Open **`http://localhost:3000/dashboard.html`** to sign in and watch real-time `lesson.logged` updates.

---

## Configuration

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string (`postgres://...`) |
| `MONGO_URL` | Yes | — | MongoDB connection string (`mongodb://...`) |
| `REDIS_URL` | Yes | — | Redis connection string (`redis://...` or TLS `rediss://...`) |
| `JWT_SECRET` | Yes | — | Random secret, minimum 32 characters (`openssl rand -hex 32`) |
| `PORT` | No | `3000` | HTTP + WebSocket listen port |
| `AUTH_RATE_LIMIT` | No | `10` | Sign-in and registration attempts permitted per minute per IP |
| `NOTIFY_WEBHOOK_URL` | No | Unset | Optional HTTP POST endpoint (e.g., n8n or email gateway) for parent alerts |

---

## Checks & CI

| Command | Scope | Covers |
| --- | --- | --- |
| `npm run typecheck` | Static types | Strict `tsc --noEmit` across sources &amp; tests |
| `npm run lint` | Linter | Type-aware `oxlint` rules across `src/` &amp; `test/` |
| `npm test` | 7 unit tests | Password scrypt hashing, pure streak &amp; off-day rules, config &amp; Redis TLS URL parsing |
| `npm run test:e2e` | 12 E2E tests | Real Postgres, Redis &amp; MongoDB: auth throttling, RBAC, tenancy, caching, BullMQ retry &amp; Socket.IO |
| `npm run smoke` | Multi-process | Launches built `dist/main.js` + `dist/worker.js` and verifies end-to-end lesson to webhook delivery |
| `npm run e2e:browser` | Playwright Chromium | Verifies parent UI in `/dashboard.html` updates live over `/live` without page refresh |
| `npm run test:local` | All integration suites | Spins up ephemeral local databases via `scripts/with-services.mjs` with zero Docker |

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) executes all unit/E2E/smoke/Playwright suites and runs a full **`kind` Kubernetes cluster** deployment test (`postgres`, `mongo`, `redis`, `api`, 2x `worker`, checking `GET /health` over port-forward) on every push to `main` and pull request.

---

## Deployment

Manifests in [`k8s/`](k8s) deploy two worker replicas alongside the single-replica API (matching the in-memory Socket.IO adapter requirement) backed by a `huffaz-api-env` Kubernetes `Secret`:

```bash
docker build -t huffaz-api:local .
kubectl apply -f k8s/local-databases.yaml
kubectl create secret generic huffaz-api-env \
  --from-literal=DATABASE_URL=... \
  --from-literal=MONGO_URL=... \
  --from-literal=REDIS_URL=... \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)"
kubectl apply -f k8s/app.yaml
```

> **Note:** Keep `api` at `replicas: 1` unless you attach `@socket.io/redis-adapter`, and configure Express `trust proxy` when running behind a reverse proxy or ingress controller so rate limiting tracks client IPs accurately.

---

## Known limitations & roadmap

- **No transactional outbox:** Enqueueing to Redis happens after the Postgres log write; if Redis is unavailable at that instant, the notification job is logged as an error rather than replayed automatically.
- **Single API replica:** Socket.IO room broadcasts rely on in-memory state (`k8s/app.yaml`).
- **Default institution settings:** Goals (`1 / 10 / 20`), `Asia/Dubai` timezone, and `weekly_off_days` lack management endpoints (`PATCH /institution`), and streaks do not yet track per-holiday exclusions like `huffaz-app`.
- **Lifecycle management:** Password reset, token revocation, and edit/delete operations for users, students, and logs are not implemented yet.

---

## Related projects

| Project | What it is | Relationship |
| --- | --- | --- |
| [**huffaz**](https://github.com/mubarakar95/huffaz) | Next.js web dashboard | Shares the Supabase backend schema with `huffaz-app` |
| [**huffaz-app**](https://github.com/mubarakar95/huffaz-app) | Native Flutter Android &amp; iOS mobile app | Offline-first Hive companion (`1.0.4+6`); **not connected** to this service |
| [**holyquran-ai**](https://github.com/mubarakar95/holyquran-ai) | Flutter Quran reader &amp; recitation companion | Same author; separate product |

---

## License

No license has been specified (`UNLICENSED` in `package.json`). All rights reserved by the author.

<br />

<div align="center">
  <img src="docs/images/featured-banner.jpg" alt="Huffaz — Every student, every lesson. All in one calm hub." width="100%" />
  <br /><br />
  <p>Built by <a href="https://github.com/mubarakar95">Mubarak AR</a> for Hifz institutions.</p>
</div>
