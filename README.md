# Axiom Assess — AI-powered, proctored IQ assessment platform

A production-grade platform for colleges, universities and individual candidates to run secure, proctored intelligence and reasoning assessments, with automatic IRT-based scoring, rankings, analytics, certificates and AI insights.

Built with **Next.js 14 (App Router) · TypeScript · PostgreSQL + Prisma · Tailwind CSS · MediaPipe (on-device face detection) · Claude API**.

---

## Run locally with Docker (recommended)

Needs only [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose).

```bash
git clone <this repo> iq-platform && cd iq-platform
docker compose up --build
```

Open **http://localhost:3100** once the log shows `Ready`. The first start takes a few minutes: it builds the image, creates the schema and seeds the 3,000-question bank and demo data. Later starts reuse the database volume and skip seeding.

- Stop: `Ctrl+C`, or `docker compose down`. Wipe all data: `docker compose down -v`.
- Enable AI features: `ANTHROPIC_API_KEY=sk-... docker compose up`.
- **Set your own `AUTH_SECRET` and `SETTINGS_KEY` before any real use.** The defaults in `docker-compose.yml` are publicly known: anyone can forge a login session, and anyone can decrypt saved SMTP and AI secrets. Generate both and keep them: `AUTH_SECRET=$(openssl rand -base64 48) SETTINGS_KEY=$(openssl rand -base64 48) docker compose up`. Set `SETTINGS_KEY` before you first save SMTP or AI secrets in Settings; changing it later makes saved secrets unreadable and you must re-enter them.
- Test email locally with Mailpit: `docker compose --profile dev up`. In Settings use SMTP host `mailpit`, port `1025`, security None. The inbox is at http://127.0.0.1:8025 (bound to localhost only).
- Port 3100 is taken? Change the left side of `"3100:3100"` in `docker-compose.yml`.

## Run without Docker

```bash
cd iq-platform
cp .env.example .env            # set DATABASE_URL and AUTH_SECRET (openssl rand -base64 48)
npm install                      # also copies the MediaPipe WASM runtime into /public
npm run db:migrate               # create or update the schema
npm run db:seed                  # 3,000-question bank + demo colleges, users, assessments, results
npm run dev                      # http://localhost:3100
```

`npm run dev` uses the database owner's login, so it does **not** keep companies apart. To run it as in production, with the limited login, also set `APP_DB_PASSWORD` in `.env` (`openssl rand -hex 32`), then:

```bash
npm run build
set -a; . ./.env; set +a
sh scripts/docker-entrypoint.sh  # migrates, switches to the limited login, serves on http://localhost:3100
```

`npm start` alone refuses the owner's login.

`npm run db:seed -- --reset` wipes and rebuilds everything. `npm run bank:verify -- --sample` regenerates the bank in memory, checks it and prints sample items.

### Demo accounts (password `Passw0rd!`)

| Role | Email |
|---|---|
| Company Admin | `admin@axiom.test` |
| Organisation Admin | `admin@nit.test`, `admin@wcas.test`, `admin@rvu.test` |
| Candidate | `student@nit.test`, `student@wcas.test`, `student@rvu.test` |

Demo students also have login IDs of the form `COLLEGECODE-ROLL` (for example `NIT-NIT1000`); sign in with either the email or the login ID. The seed adds a demo subject "Aptitude" with 20 questions. Re-running the seed does not duplicate anything.

The login page offers one-click demo buttons outside production (`SHOW_DEMO_ACCOUNTS=1` shows them in production).

> Webcam/microphone access needs a secure context: `localhost` or HTTPS.

---

## Roles & permissions

Role-based access is enforced in three layers: the edge middleware (route prefixes `/console`, `/me`, `/api`), server components (`requireRole`), and every server action / API handler (re-checked against the database on each request, so deactivation takes effect immediately).

| Capability | Company Admin | Organisation Admin | Candidate |
|---|---|---|---|
| Organisations, administrators, platform settings, audit log | ✅ | — | — |
| Question bank (browse, edit, retire, AI drafting) | ✅ | — | — |
| Create / schedule assessments | ✅ platform-wide | ✅ own college | — |
| Assign to colleges / departments / batches | ✅ any | ✅ own college only | — |
| Upload & manage candidates (CSV) | ✅ any college | ✅ own college | — |
| Live monitor, extend time, terminate | ✅ | ✅ own candidates | — |
| Proctoring review: confirm/dismiss flags, invalidate results | ✅ | ✅ own candidates | — |
| Publish / withhold results | ✅ | ✅ own assessments | — |
| Rankings, analytics, CSV export | ✅ all | ✅ own college | — |
| Take assigned tests, view published results, rank, certificate | — | — | ✅ |

Organisation Admins can never read another institution's candidates, attempts, snapshots or exports (pages return 404; actions throw).

---

## Assessment operations

- **Students**: upload an .xlsx or .csv (template at `/api/templates/students.xlsx`). Each student gets a login ID `COLLEGECODE-ROLL` and a temporary password and must change it at first sign-in. Students need no email. College codes are 2-12 letters or digits.
- **Credentials**: download an .xlsx, or email each student, or email the college placement contact one sheet (configure SMTP in Settings). Retry sends only the failures. Passwords are never stored in plain text.
- **Subjects**: Company Admin creates subjects with their own marks per right and wrong answer and an optional pass mark, then uploads questions (`/api/templates/questions.xlsx`) or drafts them with AI. Blank difficulty cells are rated by AI when it is on, otherwise set to 3.
- **Mixed tests**: an assessment can combine IQ questions with subject questions and an IQ weight; results show per-subject scores, a combined score and ranking.
- **AI providers**: Claude, any OpenAI-compatible API, or a self-hosted server such as Ollama, chosen in Settings with a "Test connection" button. With nothing saved, `ANTHROPIC_API_KEY` still works.

## Question bank — 3,000 verified items

`src/lib/bank` is a deterministic, seeded generator. Instead of hand-typing 3,000 items (which can't be checked), each domain has a rule engine that **builds the item from its answer and proves the answer is unique**:

| Domain | Item types | How correctness is guaranteed |
|---|---|---|
| Numerical Series | arithmetic/geometric, second-order differences, powers ± c, Fibonacci-like, interleaved, linear recurrences, prime gaps, cyclic operations; next-term or missing-middle | generated from the rule |
| Quantitative Reasoning | work-rate, pipes & cisterns, relative speed, harmonic-mean speed, ages, successive %, mixtures/alligation, profit & discount, ratio, clock angles, calendar, compound interest, combinatorics | parameters chosen so the answer is an exact integer |
| Logical Deduction | syllogisms (3–4 terms), ordering puzzles, truth-teller/liar islands, conditional fallacies | **exhaustive model checking**: Venn-region models for syllogisms, all permutations for orderings, all 2ⁿ worlds for truth-tellers (uniqueness required) |
| Abstract Matrices | 3×3 figural matrices with 1–4 attributes following row rules (constant, progression, Latin square, rotation), rendered as SVG | every attribute is fully determined; each distractor breaks at least one rule |
| Verbal Reasoning | analogies across 12 relation types (with cross-relation traps), synonyms/antonyms by vocabulary level, odd-one-out | ambiguity rejection (one answer per relation) |
| Coding & Decoding | shifts, reversal, alternating shifts, mirror alphabet, positional shifts, half-swaps, numeric codes | the encoding function is applied directly |
| Spatial Reasoning | mental rotation, reflection, "not a rotation", rotate-then-reflect, on asymmetric polyominoes | only fully chiral shapes (all 8 symmetries distinct) are used |
| Pattern Recognition | letter series, letter-pair/triplet series, number grids, numeric odd-one-out | rival-rule check rejects grids or odd-one-outs that a second rule explains |

Each domain has **375 items** split across 5 difficulty levels (56 / 75 / 113 / 75 / 56). Items are de-duplicated by signature and structurally validated (5 distinct options, answer present). Correct-answer positions are spread evenly across A–E.

Admins can add manual items, edit or retire any item, and use **AI drafting** (Claude) to propose new text items. Drafts are always saved *inactive* until a person reviews and activates them.

---

## Assessment engine

- **Unique paper per candidate**: the question count is apportioned across categories by weight and across difficulty levels by the difficulty mix (largest-remainder method). Within each cell the least-exposed items are preferred, with random jitter (exposure control). If a cell runs short it borrows from adjacent levels. Question order and option order are shuffled for each candidate.
- **The server holds the answer key.** The client receives stems and options only. The server enforces the deadline (`min(start + duration, window end)` plus a 15 s network grace). Answers are merged atomically into JSONB, so rapid clicks can't overwrite each other.
- **Resilience**: answers are queued locally and retried when offline. Refresh or reconnect resumes the same attempt. Expired attempts are auto-submitted (the client timer, and a server sweep on monitor and dashboard loads).
- **Scoring**: ability θ is estimated with **EAP under a 3PL IRT model** (guessing floor = 1/options, a = 1.2). Item difficulty starts from the authored level and blends in empirical difficulty after 40 or more exposures, so the bank self-calibrates. IQ = 100 + 15θ (clamped to 55–160). Results also report the norm percentile, cohort and college rank (ties share a rank), per-domain accuracy, and an optional raw score with negative marking.

## Proctoring

| Signal | How |
|---|---|
| No face / multiple faces / looking away | **MediaPipe BlazeFace**, self-hosted WASM + model, runs on-device (falls back to the native FaceDetector API, then luminance-only) |
| Camera covered / too dark | frame luminance and variance |
| Speech / noise | Web Audio RMS against a configurable sensitivity (1–5), sustained ≥ 3 s |
| Camera / mic stopped | `MediaStreamTrack` ended |
| Tab switch, focus loss, full-screen exit, multiple displays, offline | page visibility, blur, `fullscreenchange`, `screen.isExtended`, online/offline |
| Copy / paste / right-click / dev-tools & print shortcuts | blocked and logged |
| Identity | photo capture + name confirmation before start; IP and user-agent recorded |
| Evidence | periodic webcam snapshots (configurable) and a snapshot attached to every camera-related flag |

Each event has a severity and an integrity penalty (`src/lib/engine/config.ts`). Medium and high events count as violations, and attempts **auto-terminate** at the configured limit. Invigilators see a live wall with the latest snapshot, progress, time left, connection state and integrity for each candidate. They can extend time or terminate, confirm or dismiss each flag, invalidate or reinstate a result, and generate an **AI proctoring summary**. Automated flags are framed as signals for human review, never as verdicts.

## AI features (Claude)

Set `ANTHROPIC_API_KEY` to enable these. Each has a deterministic fallback, so the platform works fully without a key.

- **Cognitive profile**: a short, non-diagnostic narrative for each candidate. It is generated after results are published and cached.
- **Proctoring summary**: a neutral risk summary of an attempt's flag timeline for reviewers.
- **Question drafting**: structured-output generation of new items for human review.

The model defaults to `claude-opus-5-5` (override with `AI_MODEL`).

## Security

- bcrypt password hashes. HS256 JWT sessions in `httpOnly`, `SameSite=Lax` cookies, re-validated against the DB on every request.
- Login rate limiting per IP and per account, with uniform error messages and a constant-work password check.
- CSRF defence: same-origin check on all mutating API calls (server actions carry Next's built-in protection).
- Zod validation on every API body. Snapshots are size- and MIME-checked.
- CSV export neutralises spreadsheet formula injection.
- Security headers (`X-Frame-Options`, `nosniff`, a `Permissions-Policy` limiting camera/mic to same origin).
- Audit log for every administrative action (viewable in Settings).

## Production notes

- Snapshots are stored as small JPEG data URLs in Postgres for simplicity. At large scale, move them to object storage (S3/GCS) and store the URL.
- The rate limiter, the mail and import in-flight guards are in-memory and per process. Use Redis (or a DB-backed limiter) before running multiple instances.
- Email is sent in process from the request; there is no queue. The schema is applied with reviewed migrations (`prisma/migrations`, ADR-006).
- Database tests need a throwaway Postgres: set `TEST_DATABASE_URL` to a server used only for tests. Without it `npm test` skips them; CI always runs them.
- Run behind HTTPS (required for camera access).
- The expiry sweep runs on page loads. For strict timing at scale, also schedule it (e.g. a cron hitting a protected endpoint).
- IQ scores are estimates from a single sitting. The UI says so and avoids clinical claims.

## Project layout

```
prisma/schema.prisma        data model (colleges, users, questions, assessments, assignments, attempts, events, audit)
prisma/seed.ts              bank import + demo data + simulated historical results
src/lib/bank/               question generators, validator, bank builder
src/lib/engine/             paper assembly, scoring (IRT), attempt lifecycle, proctoring rules
src/lib/proctor-client.ts   in-browser proctoring engine
src/lib/ai.ts               Claude integrations with fallbacks
src/app/console/            Company Admin + Organisation Admin console (server components + server actions)
src/app/me/                 candidate portal, pre-test checks, test room, results, certificate
src/app/api/                auth, attempt lifecycle, proctoring events, CSV export
src/app/verify/[code]       public certificate verification
```
