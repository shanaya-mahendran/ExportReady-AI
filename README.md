# ExportReady AI

A per-shipment workspace that helps a small Sri Lankan exporter find inconsistencies across shipment documents before the pack goes to the Customs House Agent (CHA).

**AI reads and explains, code compares, people decide.**

**Live demo:** https://export-ready-2026.vercel.app/

This is an internal document-readiness check. It gives no legal, customs or tariff advice, and never claims compliance, approval or guaranteed clearance. HS codes stay unverified until a CHA confirms them.

## What it does

- Reads shipment documents (PDF, PNG, JPEG) with Gemini and a second, independent reader
- Links every value to its document, page, snippet and confidence
- Compares values with 16 deterministic rules
- Routes issues with severity, owners, due dates, a suggested document to fix and audited overrides
- Drafts clarification emails with Gemini, which a person approves
- Offers side-by-side page review, buyer name aliases, a pack preflight and a 30-day export window reminder
- Produces a readiness report (PDF, CSV) and a CHA hand-off pack
- Keeps an audit trail and supports delete-my-data

**Out of scope:** ASYCUDA submission, tariff classification, valuation, permit issuance, letter of credit compliance and any legal or customs determination.

## How AI is used

| Step | Done by |
| --- | --- |
| Read a document (Path A) | Gemini |
| Independent second read (Path B) | PDF text layer, with Tesseract OCR fallback |
| Compare values and set severity | TypeScript rules |
| Explain a mismatch and draft the email | Gemini |
| Confirm, approve, override, hand off | A person |

The demo uses `gemini-3.5-flash-lite`. The model ID comes from `GEMINI_MODEL_ID`, or `config/model.json` when that is empty. Without `GEMINI_API_KEY`, Gemini features are off and the app uses Path B, manual entry and rule-based text.

## Stack

- Next.js 16 (App Router, Turbopack), TypeScript strict, Tailwind 4
- Supabase Postgres, Auth, row-level security and a private storage bucket
- Gemini API, Tesseract OCR, pdf-lib, zod

## Setup

### 1. Use a separate development Supabase project

Never run the schema against a production project. Create a new Supabase project, copy `.env.example` to `.env.local` and fill in:

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project settings → API → anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Project settings → API → service_role key (server only) |
| `GEMINI_API_KEY` | Google AI Studio. Leave blank to run without Gemini. |

`.env*` is in `.gitignore`. Never commit a key.

### 2. Create the database

Install dependencies first with `npm install`, then, in this order:

1. Run `supabase/schema.sql` in the Supabase SQL Editor. It is safe to run more than once.
2. Run `npm run db:seed-auth` to create the test users. Do not insert them with raw SQL.
3. Run `supabase/seed.sql` for the organisation, test owner and empty shipments.
4. Run `supabase/seed-rls.sql` to add a second organisation for isolation tests.
5. Run `supabase/indexes.sql` once to add the read indexes.

With a database connection string you can run SQL files from the terminal:

```bash
SUPABASE_DB_URL="postgresql://..." npx tsx scripts/apply-sql.ts supabase/schema.sql --yes
npm run db:check -- --yes
```

### 3. Run

```bash
npm run dev
```

Open http://127.0.0.1:3000. To create the demo users and the demo shipment `DEMO-2026-001`, run `npm run db:seed-demo` while the app is running.

If your browser blocks the refresh websocket, use `npm run build && npm start`.

## Demo logins

All three use the password `exportready-demo-only`. Use them with synthetic data only.

| Role | Email | Can do |
| --- | --- | --- |
| Documentation Officer | demo-officer@exportready.local | Upload, confirm, resolve, request approval |
| Exporter Manager (owner) | demo-manager@exportready.local | Approve, override, delete data |
| Researcher | demo-researcher@exportready.local | Read only, plus the evaluation page |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest suite |
| `npm run verify` | Lint, typecheck, test, build |
| `npm run verify:logic` | Core logic checks without the test runner |
| `npm run db:check -- --yes` | Database readiness table |
| `npm run db:seed-auth` | Creates test users |
| `npm run db:seed-demo` | Builds the demo users and shipment |
| `npm run e2e` | End-to-end run against the development database |
| `npm run db:cleanup -- --yes` | Removes shipments left by e2e runs |
| `npm run eval` | Synthetic evaluation |

## Architecture

```text
app/                     routes and screens
  api/                   server routes (auth, role checks, audit)
  shipments/[id]/        shipment workspace
  handoff/[token]/       CHA hand-off view
src/lib/
  rules/                 pure consistency engine, gates, routing, explanation text
  workflow/              shipment state machine and issue lifecycle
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

The `claims` table is the Shipment Truth Ledger: each value stores its document, fact, page, snippet, confidence, extraction path, model version and who confirmed it. Tolerances are set in `config/tolerances.json`.

## Safeguards

- AI never decides whether two values match.
- Document text is treated as data. The model has no tools during extraction, and instruction-like text is logged and not obeyed.
- Missing inputs give "not enough data", never a pass.
- Approvals and critical overrides need a named person with the right role. Overrides need a written reason.
- Nothing is sent automatically.
- Organisations are isolated by row-level security. Files are reached through signed, time-limited links.
- A new document version returns the shipment to review and cancels the earlier approval.

## Privacy

Use synthetic documents only in the demo. Do not upload real customer data. Delete-my-data removes files, claims and derived outputs, and records a deletion event. Personal data handling must be reviewed under the Personal Data Protection Act, No. 9 of 2022 before real use.

## Deploy to Vercel

Import the repository with the Next.js preset, add the variables from `.env.example`, and run the database scripts once. Full steps are in `docs/deploy-vercel.md`.

Uploads are limited to about 4.5 MB per request. OCR may fail in a serverless function; PDFs with a text layer work.

## Known limitations

- Gemini's field accuracy is not yet measured.
- An earlier evaluation without Gemini, on 15 synthetic packs, scored 86.7% field accuracy and found 7 of 13 planted errors (53.8%). This is not evidence of broad accuracy.
- No checks yet for PO or LC number, volume, origin, ports, vessel, container or seal.
- Check runs are stored, but there is no side-by-side comparison of two runs.
- Documents are processed inside the upload request, not in a durable queue.
- The report PDF does not support non-Latin text.
- `npm test` may be blocked on locked-down Windows machines. See `docs/build-log.md`.
