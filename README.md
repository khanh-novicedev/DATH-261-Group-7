# Class2Life – A Soft Skill Learning Platform

Class2Life is a learning platform for soft skills. A learner studies a short lesson and then
practises it with other learners in a live session that belongs to the same course: breakout
rooms, room chat, a shared sticky-note whiteboard and instructor broadcasts, all in real time.

Group 7, class CC03 – CO3103 Programming Integration Project, Semester 261.

| | |
|---|---|
| Live app | https://class2life.vercel.app |
| Backend API | https://class2life-api.onrender.com/api |
| WebSocket | `wss://class2life-api.onrender.com/ws` |
| API reference | [APIList.md](APIList.md) |
| Test Report | https://drive.google.com/file/d/1oAdh34arbV-g9Tt-lwKnmI-fswDO2_IU/view |

## Contents

1. [Tech stack](#tech-stack)
2. [Repository layout](#repository-layout)
3. [Run with Docker](#run-with-docker)
4. [Demo accounts and sample data](#demo-accounts-and-sample-data)
5. [Configuration](#configuration)
6. [Run without Docker](#run-without-docker)
7. [Tests](#tests)
8. [Deployment](#deployment)
9. [Troubleshooting](#troubleshooting)

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS 4, Axios, a small STOMP client over the browser WebSocket |
| Backend | Spring Boot 4.1 on Java 21, Spring Security with JWT, Spring Data JPA |
| Database | PostgreSQL 18, schema and seed data managed by Flyway |
| Cache | Redis 8: refresh tokens and the live whiteboard of each room |
| File storage | MinIO for local runs, Supabase Storage when deployed |
| Real time | STOMP over WebSocket on `/ws`, Spring simple broker |

## Repository layout

```
.
├── backend/                     Spring Boot application (Maven)
│   └── src/main/
│       ├── java/com/class2life/ controller, service, repository, entity, dto,
│       │                        mapper, security, config, exception, common
│       └── resources/
│           ├── application.properties
│           └── db/migration/    V1 schema, V2–V4 seed data (Flyway)
├── frontend/                    React + Vite application
│   └── src/
│       ├── Common Pages/        landing, log in, sign up, password reset
│       ├── Features Student/    learner pages (catalogue, lessons, quizzes, live room)
│       ├── Features Teacher/    instructor pages (courses, grading, live sessions)
│       ├── Features Admin/      admin pages (users, courses, reports, audit log)
│       ├── Routes/              route tree per role
│       └── Shared/              API client, layouts, UI components, context
├── e2e/                         Playwright end-to-end tests
├── live-tests/                  Node.js scripts that test the live classroom
├── backend-regression-test.ps1  REST API regression test
├── docs/schema.dbml             database diagram source (dbdiagram.io)
├── APIList.md                   every endpoint with request, response and errors
├── docker-compose.yml           local stack: postgres, redis, minio, backend, frontend
└── .env.example                 secrets to copy into .env
```

## Run with Docker

The only requirement is Docker Desktop.

```bash
git clone https://github.com/khanh-novicedev/DATH-261-Group-7.git
cd DATH-261-Group-7
cp .env.example .env
```

Open `.env` and fill in every value:

- `POSTGRES_PASSWORD` and `SPRING_DATASOURCE_PASSWORD`: the same password for both.
- `SECURITY_JWT_SECRET`: Base64 of at least 32 random bytes, for example the output of
  `openssl rand -base64 64`. The backend does not start without it.
- `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD`: any user name, and a password of at least
  8 characters. Use the same two values for `APP_STORAGE_MINIO_ACCESS_KEY` and
  `APP_STORAGE_MINIO_SECRET_KEY`.

`.env` is ignored by Git. Then start the stack:

```bash
docker compose up -d --build
```

The first build downloads the images and the Maven and npm packages, so it takes a few
minutes. When it is done:

| Service | Address | Notes |
|---|---|---|
| frontend | http://localhost:5173 | Vite dev server; it forwards `/api` and `/ws` to the backend |
| backend | http://localhost:8080/api | REST API; WebSocket at `ws://localhost:8080/ws` |
| postgres | localhost:5432 | database and user `class2life`, password from `.env` |
| redis | localhost:6379 | no password |
| minio | http://localhost:9001 | MinIO console; the S3 API is on port 9000 |

Check that everything is up:

```bash
docker compose ps                                   # five services, all "Up"
docker compose logs backend | grep "Started"        # the backend has started
docker compose exec postgres psql -U class2life -d class2life -c "\dt"   # 21 tables + flyway_schema_history
```

Then open http://localhost:5173 and log in with a demo account.

Everyday commands:

```bash
docker compose up -d --build   # after changing backend or frontend code
docker compose down            # stop; the database and files are kept
docker compose down -v         # stop and delete all data; the next start seeds it again
docker compose logs -f backend # follow the backend log
```

## Demo accounts and sample data

On the first start Flyway creates the 21 tables and loads three seed files:

- `V2__seed_users.sql` and `V3__seed_instructor.sql`: one account for each role.
- `V4__seed_demo_data.sql`: the published course *MC Fundamentals: Host with Confidence*
  with four lessons. Lesson 4 is a live practice lesson, so a live session can be opened
  on it straight away.

| Role | Email |
|---|---|
| Administrator | `admin@class2life.com` |
| Instructor | `instructor@class2life.com` |
| Learner | `learner@class2life.com` |

The passwords are given in the submission, not in this file. New learner accounts can be
created on the sign-up page.

To try the live classroom: log in as the instructor, open lesson 4 of the course, press
**Load enrolled learners**, split them into groups and start the session. Only learners who
have enrolled in the course are loaded, so enrol the learner account first. Each learner
then opens lesson 4 and presses **Join live practice**. Use a private window for the
second account, because both accounts would otherwise share one browser session.

## Configuration

The backend reads these environment variables. With Docker, `docker-compose.yml` passes
them from `.env`. When the backend runs from the IDE or with `mvnw`, it reads `.env` from
the repository root itself.

| Variable | Purpose |
|---|---|
| `SPRING_DATASOURCE_URL`, `_USERNAME`, `_PASSWORD` | PostgreSQL connection |
| `SPRING_DATA_REDIS_HOST`, `_PORT` | Redis connection |
| `SECURITY_JWT_SECRET` | Key that signs the JWTs; required |
| `APP_STORAGE_PROVIDER` | `minio` (default) or `supabase` |
| `APP_STORAGE_MINIO_ENDPOINT`, `_ACCESS_KEY`, `_SECRET_KEY`, `_BUCKET`, `_PUBLIC_BASE_URL` | MinIO connection and the public URL of stored files |
| `APP_STORAGE_SUPABASE_URL`, `_KEY`, `_BUCKET` | Supabase Storage (used when the provider is `supabase`); the bucket must be public |
| `APP_FRONTEND_URL` | Base of the password-reset link. No email is sent: the link is written to the backend log (`docker compose logs backend`) |
| `APP_CORS_ALLOWED_ORIGINS` | Origins allowed to call the API, separated by commas |

Frontend variables:

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend URL (default `/api`). The WebSocket uses the same host. |
| `VITE_PROXY_TARGET` | Where the Vite dev server forwards `/api` and `/ws` (default `http://localhost:8080`) |

## Run without Docker

Needs JDK 21 and Node.js 20. Start only the services from Docker:

```bash
docker compose up -d postgres redis minio
```

Backend (reads `../.env`):

```bash
cd backend
./mvnw spring-boot:run          # Windows: mvnw.cmd spring-boot:run
```

Frontend, in a second terminal:

```bash
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

## Tests

All tests below expect the local stack from [Run with Docker](#run-with-docker). Results are
written up in the [Test Report](https://drive.google.com/file/d/1oAdh34arbV-g9Tt-lwKnmI-fswDO2_IU/view).

**Unit tests** (JUnit 5 and Mockito). The service tests need nothing else; the one
application-context test (`BackendApplicationTests`) needs `.env` and the postgres and redis
containers:

```bash
cd backend
./mvnw test
```

**REST API regression test** (PowerShell). It creates its own users, courses and sessions
with new names on every run, so it can be repeated on the same database. The seed account
passwords are parameters (`-AdminPassword`, `-InstructorPassword`):

```powershell
powershell -ExecutionPolicy Bypass -File .\backend-regression-test.ps1
```

**End-to-end tests** (Playwright, three flows: learner enrols and completes a lesson,
instructor creates a course, admin suspends a user):

```bash
cd e2e
npm install
npx playwright install chromium
npx playwright test
```

The seed passwords can be passed with `ADMIN_PASSWORD` and `INSTRUCTOR_PASSWORD`.

**Live classroom tests** (Node.js with `@stomp/stompjs`). First set `REPO_DIR` and
`SCRATCH_DIR` at the top of `live-tests/lib.mjs` to this folder and a results folder on your
machine; the scripts call `docker compose` from `REPO_DIR` and log in with the seed
instructor account.

```bash
cd live-tests
npm install
node live-features.mjs   # access rules, chat, whiteboard, save at the end
node reconnect.mjs       # 10 of 100 learners drop for 15 s and come back
node conflicts.mjs       # two users edit the same note at the same time
node load.mjs            # 100 learners and 1 instructor for 5 minutes
node stability.mjs       # the same load for 20 minutes
```

## Deployment

| Part | Platform |
|---|---|
| Frontend | Vercel (`frontend/`, static build; `vercel.json` sends every path to `index.html`) |
| Backend | Render (Docker image from `backend/Dockerfile`) |
| PostgreSQL | Render |
| Redis | Render |
| Uploaded files and saved whiteboards | Supabase Storage (`APP_STORAGE_PROVIDER=supabase`) |

On Vercel, set `VITE_API_BASE_URL` to the backend URL ending in `/api`. On Render, set the
backend variables from [Configuration](#configuration), including `APP_CORS_ALLOWED_ORIGINS`
with the Vercel address.

## Troubleshooting

**The backend stops at start-up.** Run `docker compose logs backend`. A missing
`SECURITY_JWT_SECRET` or a wrong database password in `.env` is the usual cause.

**Password authentication failed for user "class2life".** The `pgdata` volume keeps the
password it was created with. Put the old password back in `.env`, or delete the data with
`docker compose down -v` and start again.

**Postgres does not start after an image upgrade.** An old data volume does not match the
new Postgres version. Run `docker compose down -v` and start again.

**Port already in use.** A local Postgres or Redis may already use 5432 or 6379. Stop it,
or change the host port in `docker-compose.yml`, for example `"5433:5432"`.

**Upload is refused.** Files are limited to 10 MB.

**Uploaded files do not open.** Check that MinIO is running and that
`APP_STORAGE_MINIO_PUBLIC_BASE_URL` is `http://localhost:9000`.
