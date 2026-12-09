# ExportReady AI

A per-shipment workspace that helps a small Sri Lankan exporter find inconsistencies across shipment documents **before** the pack goes to the Customs House Agent (CHA).

**Guiding principle:** AI reads and explains, code compares, people decide.

This is an **internal document-readiness check**. It gives no legal, customs or tariff advice, and it never claims compliance, approval or guaranteed clearance. HS codes stay unverified until a CHA confirms them.

## Scope

| In scope | Out of scope |
| --- | --- |
| Upload and read a shipment pack (PDF, PNG, JPEG) | ASYCUDA submission |
| Evidence-linked values (document, page, snippet) | Tariff classification |
| Deterministic consistency checks R1–R9 | Valuation |
| Issue queue with owners, due dates and overrides | Permit issuance |
| Clarification email drafts with approval | Letter-of-credit compliance |
| Readiness report (PDF, CSV) and CHA hand-off pack | Any legal or customs determination |
| Audit trail and delete-my-data | |

## Stack

- Next.js 16 (App Router, Turbopack), TypeScript strict, Tailwind 4 with semantic tokens
- Supabase Postgres, Auth, row-level security and a private storage bucket
- Path B: PDF text layer with Tesseract OCR fallback
- Path A (optional): Gemini multimodal extraction. Off by default.
- `pdf-lib` for the report, `zod` for every input

## Setup

### 1. Use a separate development Supabase project

Never run the schema against a production project. Create a new Supabase project for development, then copy `.env.example` to `.env.local` and fill in:

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project settings → API → anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Project settings → API → service_role key (server only) |
| `GEMINI_API_KEY` | Optional. Leave blank to run Path B plus manual entry. |

`.env*` is in `.gitignore`. Never commit a key.

### 2. Create the database

In this order:

1. Run `supabase/schema.sql` in the Supabase SQL Editor. It is safe to run more than once.
2. Create the two test users through GoTrue: `npm run db:seed-auth`. GoTrue must own the `auth.users` rows; a raw SQL insert makes the auth API fail.
3. Run `supabase/seed.sql`. It creates one organisation, one test owner (`demo-owner@exportready.local`) and three empty shipments.
4. Run `supabase/seed-rls.sql`. It adds a second organisation for the isolation tests.

If you have the database connection string, you can run the SQL files from the terminal instead:

```bash
SUPABASE_DB_URL="postgresql://..." npx tsx scripts/apply-sql.ts supabase/schema.sql --yes
```

Check the result:

```bash
npm run db:check -- --yes
```

It prints the project host and a pass or fail table for tables, row-level security and the private bucket. It writes nothing.

### 3. Run

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000 and sign in with the seeded test owner.

For a demo on a machine where the browser blocks the refresh websocket, run the production build instead:

```bash
npm run build
npm start
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest suite |
| `npm run verify` | lint, typecheck, test, build |
| `npm run verify:logic` | Runs the core logic checks with `tsx` (no test runner needed) |
| `npm run db:check -- --yes` | Database readiness table |
| `npm run db:seed-auth` | Creates the two test users through GoTrue |
| `npm run e2e` | End-to-end run against the development database |
| `npm run db:seed-demo` | Builds the demo shipment `DEMO-2026-001` with real issues through the API |
| `npm run db:cleanup -- --yes` | Removes the shipments that e2e runs leave behind |
| `npm run eval` | Synthetic evaluation |

## Architecture

```
app/                     routes and screens
  api/                   server routes (auth, role checks, audit)
  shipments/[id]/        workspace: documents, review, issues, checklist, report, audit
  handoff/[token]/       public CHA hand-off view
src/lib/
  rules/                 pure consistency engine (R1–R9), gates, routing, explanation text
  workflow/              shipment state machine and issue lifecycle (pure)
  auth/permissions.ts    role matrix, used by the server
  extract/               Path B reader and the A/B merge
  ai/                    Gemini extraction and explanation, with post-checks
  report/                PDF and CSV export, email template
  security/injection.ts  detects instruction-like text in documents
supabase/                schema and seed
synthetic/               synthetic packs and ground truth
eval/                    evaluation runner and results
tests/                   unit tests
```

**Data model.** `claims` is the Shipment Truth Ledger: every value stores its document, fact, value, page, snippet, confidence, extraction path, model version and who confirmed it. `check_runs` keeps every run so two runs can be compared. `issues` are matched by rule code, so an owner, a due date and an override survive a re-run.

**Invariants enforced in code:**

1. AI never decides whether two values match. `src/lib/rules/rules.ts` does.
2. Document text is data. The model has no tools during extraction. Instruction-like text is logged to `security_events` and never obeyed.
3. Missing inputs give `na` ("not enough data"), never `pass`.
4. Critical confirmation, email approval, report approval and a critical override each need a named human with the right role. Overrides need a written reason and are audited.
5. Nothing is sent automatically. Email drafts are editable and copyable only, and copy is blocked until an approver approves the draft.
6. Organisations are isolated by row-level security, and files are reached only through signed, time-limited links.
7. A new document version returns the shipment to review and invalidates the earlier approval.

## Privacy

- Synthetic documents only in the demo. Do not upload real customer data.
- The storage bucket is private. Files are read through signed links that expire.
- The report and the hand-off pack carry the label *internal document-readiness check*.
- Delete-my-data removes the files, claims and derived outputs, and leaves a deletion audit event.
- Personal data handling must be reviewed under the Personal Data Protection Act, No. 9 of 2022 before any real use.

## Screens

| Screen | Route | What it does |
| --- | --- | --- |
| Sign in | `/login` | Email and password, inline errors, three demo logins |
| Sign up | `/signup` | New account, create or join an organisation, role choice |
| Forgot password | `/forgot-password` | Sends a reset link, or says the mail provider is not set |
| Access denied | `/access-denied` | Shown for a role or organisation violation |
| Dashboard | `/dashboard` | Counts, recent shipments, needs attention, recent activity |
| Shipments | `/shipments` | List with search, status filter, create dialog |
| Exception queue | `/issues` | All open issues, severity filter, overdue flag |
| Checklists | `/checklists` | Required documents per shipment |
| Buyers | `/buyers` | Buyer names and approved aliases |
| Reports | `/reports` | Readiness per shipment and the blockers |
| Team & permissions | `/team` | Members, roles, role change |
| Audit trail | `/audit` | Organisation-wide events |
| Settings | `/settings` | Organisation, access, privacy, retention |
| Evaluation | `/evaluation` | Last recorded synthetic run |
| Notifications | `/notifications` | Overdue, unowned Critical, waiting for approval |
| Shipment workspace | `/shipments/<id>` | Overview, Documents, Review, Checks, Issues, Checklist, Report, Audit |
| Hand-off pack | `/handoff/<token>` | Read-only pack for the CHA |

## Speed

- `apiFetch` keeps GET answers for 30 seconds and merges equal requests in flight. Any write clears the cache.
- `supabase/indexes.sql` adds the indexes for the read paths. Run it once per project.
- The shell draws the page at once and fills the side bar when `/api/me` answers.

## Deploy to Vercel

The project builds with `npm run build` and needs no custom server. Full steps are in `docs/deploy-vercel.md`.

1. Push the repository to GitHub, GitLab or Bitbucket.
2. Import it in Vercel. Framework preset: Next.js.
3. Add the environment variables from `.env.example` in the Vercel project settings.
4. Run the database scripts once against the development project.
5. Open `/login` and sign in with a demo account.

Limits on Vercel: a function accepts about 4.5 MB per upload, and the OCR path may fail in a serverless function. PDFs with a text layer work.

## Demo logins

All three use the password `exportready-demo-only` and sit in `ExportReady Demo Organisation`.

| Role | Email | Can do |
| --- | --- | --- |
| Documentation Officer | `demo-officer@exportready.local` | Upload, confirm, resolve, request approval |
| Exporter Manager (owner) | `demo-manager@exportready.local` | Approve, override, delete data |
| Researcher | `demo-researcher@exportready.local` | Read only, plus the evaluation page |

`npm run db:seed-demo` creates these three users, then builds `DEMO-2026-001`.

## Where AI is used

| Step | Who does it | Where you see it |
| --- | --- | --- |
| Read a document | Gemini AI (Path A) | Extracted values tab, badge "Read by Gemini AI" |
| Second, independent read | PDF text layer (Path B) | Extracted values tab, badge "Read by PDF text layer" |
| Compare values, set severity | TypeScript rules | Consistency checks and Issues tabs |
| Explain a mismatch | Gemini AI | Issue card, line "AI-assisted explanation" |
| Draft a clarification email | Gemini AI | Issue card, draft with Approve and Copy |
| Approve, override, hand off | A person | Report and hand-off tab |

The model id comes from `GEMINI_MODEL_ID`, or `config/model.json` when that is empty. The demo uses `gemini-3.5-flash-lite`. With no key, Path A and the AI text stay off and the app uses Path B plus the rule text.

## Known limitations

- The evaluation uses 15 synthetic packs and 13 planted errors. Recall is 53.8%. This is not evidence of broad accuracy.
- Path A (Gemini) is not configured by default. The app runs on Path B plus manual entry.
- Document processing runs inside the upload request, not in a durable queue.
- The report PDF uses a standard font, so non-Latin text is not supported.
- Buyer aliases, side-by-side review, version comparison, Paperless Pack Preflight and the 30-day export window reminder are not built.
- `npm test` needs a machine where rollup's native module is allowed to load. See `docs/build-log.md`.
- On some locked-down Windows machines `npm run dev` serves the pages but the browser blocks the refresh websocket, so the page never gets its scripts. Check `npm run build && npm start` before you report a fault.
