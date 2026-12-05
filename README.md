# Huffaz API

A separate backend built for the Huffaz domain (Quran memorisation institutions): lesson logs for the three
tracks (*sabaq* new lesson, *sabqi* recent revision, *manzil* older revision), streaks, live updates and parent
notifications.

**Status: not connected to the Huffaz production app or its database. All data is test data.**

## Design

```mermaid
flowchart LR
  C[Dashboard and API clients] -->|REST + JWT| A[API service<br/>NestJS]
  A <-->|WebSocket| C
  A --> P[(PostgreSQL<br/>core data)]
  A --> M[(MongoDB<br/>activity record)]
  A --> R[(Redis<br/>cache and queue)]
  R -->|BullMQ job| W[Notification worker<br/>NestJS, own process]
  W --> P
  W -->|optional webhook| N[n8n, email gateway, ...]
```

| Decision | Reason | Cost |
| --- | --- | --- |
| One image, two processes (API, worker) | A slow or failing webhook can't slow requests | Two things to deploy |
| PostgreSQL for core data, composite foreign keys | Rows can't be linked across institutions | Access rules live in the service |
| MongoDB for the activity record | Append-only, shaped by the action, never joined | A third database to run |
| Summary cached in Redis for 60 s, cleared on a new log | Dashboards read far more than teachers write | Can be stale for up to 60 s if a clear is lost |
| Worker keeps one notification per lesson | Retries never create a second record | Delivery is at-least-once; receivers should ignore a repeated `id` |
| Row-level security on, no policies | On Supabase, closes its public API on these tables | The service must connect as the table owner |

**Access.** An admin sees their institution, a teacher their assigned students, a parent their own children.
Anything else answers 404. Live updates follow the same rule. Passwords are hashed with scrypt, tokens last
8 hours, sign-in is rate limited.

## API

| Method and path | Who |
| --- | --- |
| `POST /auth/register`, `POST /auth/login` | anyone |
| `GET /auth/me` | signed in |
| `POST /users`, `GET /users`, `POST /students`, `GET /activity` | admin |
| `GET /students`, `GET /students/:id/logs`, `GET /students/:id/summary` | scoped by role |
| `POST /students/:id/logs` | admin, assigned teacher |
| `GET /health`, `GET /dashboard.html`, WebSocket namespace `/live` | see above |

## Run it

With Docker: copy `.env.example` to `.env`, set `JWT_SECRET`, then `docker compose up --build`.

Without Docker, with PostgreSQL, Redis and MongoDB running:

```sh
npm install
npm run build
set -a; . ./.env; set +a
npm start            # API, runs migrations
npm run start:worker # in a second terminal
```

Open http://localhost:3000/dashboard.html.

## Checks

| Command | Covers |
| --- | --- |
| `npm test` | Streak rules, password hashing, configuration |
| `npm run test:e2e` | The service against real PostgreSQL, Redis and MongoDB: roles, tenancy, cache, WebSockets, retry |
| `npm run smoke` | The built API and worker as two processes, lesson to webhook |
| `npm run e2e:browser` | A parent sees a lesson appear live (Playwright) |
| `npm run test:local` | All but the first, with temporary databases and no Docker (needs PostgreSQL tools and `redis-server`) |

CI also builds the image and deploys it to a throwaway Kubernetes cluster (kind), then checks `/health`.

## Limits

- Streak rules are simpler than the production app's: weekly days off, but no holidays or excused days.
- Goals, time zone and days off have no endpoint yet; they use defaults unless set in the database.
- No password reset, token revocation, or editing and deleting of users, students and logs.
- If Redis is down when a lesson is saved, that notification is lost (no transactional outbox).
- One API replica, because live updates are in memory.
- Behind a load balancer the rate limit would see one address; set Express "trust proxy" first.
- Not deployed to a cloud, and not tested against a hosted Supabase database.
