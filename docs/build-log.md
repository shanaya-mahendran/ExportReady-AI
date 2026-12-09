# Build log

## 2026-12-09 — Phase 0: orientation and audit

**Changed**

- Added `docs/gap-analysis.md`: every user story with its code path, its verification and its gap.

**Verified**

- `npm run lint`: pass, 1 warning (`tests/adk-pipeline.test.ts:86`).
- `npx tsc --noEmit`: **fail** — `app/layout.tsx(9,50): error TS2304: Cannot find name 'LayoutProps'`.
- `npm test`: **blocked** — `ERR_DLOPEN_FAILED` on `@rollup/rollup-win32-x64-msvc`: "An Application Control policy has blocked this file."
- `npm run build`: **fail** — `@next/swc-win32-x64-msvc` would not load.
- There is no `.git` in this folder, so no branch and no commits were possible.

**Open**

- The workspace screen was a static mock. No button called an API.
- `getServerContext()` fell back to "the first owner profile" when a request had no token, so any anonymous caller acted as the demo owner.
- The schema could not run: `current_organisation_ids()` was created before `profiles` existed.

## 2026-12-09 — Phase 1: database scripts (not run against a database)

**Changed**

- Rewrote `supabase/schema.sql`: tables first, then functions, then triggers, then RLS, then policies. Policies are dropped before they are created, so the script is idempotent. Removed the self-referencing `organisations.organisation_id` column.
- Added tables: `check_runs`, `email_drafts`, `checklist_items`, `buyer_aliases`, `handoff_links`, `deletion_requests`, `security_events`.
- Added columns to `issues`: `rule_code`, `facts`, `values_compared`, `explanation_source`, `waiver_reason`, `waived_by`, `waived_at`, `resolved_at`, `resolved_by`, `check_run_id`.
- Closed the privilege escalation: only an owner can insert, update or delete a profile.
- Rewrote `supabase/seed.sql`: one test owner, one organisation, three empty shipments, and an `auth.identities` row so email sign-in works.
- Added `scripts/db-check.ts` and `npm run db:check`.

**Verified**

- Read-only review of both scripts. `npx tsc --noEmit` passes on `scripts/db-check.ts`.

**Open**

- **Neither script has been run against any database.** The Supabase host in `.env.local` is `mwrcxdayevghidlyfnyf.supabase.co`. It has not been confirmed as a non-production project, so no database action was taken.

## 2026-12-09 — Phase 2: workflow, security and screens

**Changed**

- `src/lib/workflow/state.ts`: shipment state machine with guards, and the rule that a new version returns the shipment to review.
- `src/lib/workflow/issues.ts`: issue lifecycle (open → assigned → in progress → re-checked → resolved or overridden), overdue and blocking helpers.
- `src/lib/auth/permissions.ts`: role matrix. Used by the server, not only the UI.
- `src/lib/db/server.ts`: removed the anonymous-owner fallback. A request without a valid token now gets 401.
- Every server route now checks the role and writes an audit event.
- `src/lib/pipeline.ts`: `runChecks()` no longer deletes issues. It records a `check_run`, matches issues by rule code, keeps owner and due date, reopens a resolved issue if the rule fails again, and resolves an issue whose rule now passes.
- Added R3 (shipper and consignee), R9 (HS code, always unverified) and the words-match-figures part of R5, with `parseAmountWords`.
- Added `src/lib/security/injection.ts` and logging to `security_events`.
- Report route now blocks on a failed gate and returns the reasons. Audit events are scoped to the shipment.
- New routes: document type confirmation and signed link, issue lifecycle, email draft and approval, checklist, status transition, hand-off link, public hand-off view, delete-my-data.
- Replaced the mock workspace with a data-driven one: documents, review, issues, checklist, report, audit. Added a sign-in page and a public hand-off page.
- Moved the palette to semantic tokens in `app/globals.css`.

**Verified**

- `npm run lint`: pass, 1 warning.
- `npx tsc --noEmit`: pass.
- `npm run build`: pass.
- `npx tsx scripts/verify-logic.ts`: **88 checks passed, 0 failed** — rules R1–R9, gates, permissions, state machine, issue lifecycle, injection detection, amount words, explanation text, email template, report.

**Open**

- `npm test` still cannot start: the same Application Control block on rollup's native module. The vitest suite was updated for the new lifecycle but has not been run.

## 2026-12-09 — Phase 1 completed: database on the development project

The human supplied a new development project, `mvzszjxdgfppcwqmauxh.supabase.co`, and the database password. Nothing was run against `dev-fest` or any production project.

**Changed**

- `current_organisation_ids()` now returns `table (organisation_id uuid)`. The first run failed with `column "organisation_id" does not exist`, because a `setof uuid` function has no named column and every policy selects `organisation_id` from it.
- Seed order changed. `scripts/seed-auth.ts` creates the two test users through GoTrue; `supabase/seed.sql` then looks them up by email. A raw `auth.users` insert made the Auth API return `Database error finding users`.
- Added `scripts/apply-sql.ts`, `scripts/db-verify-seed.ts`, `scripts/seed-auth.ts`, `scripts/cleanup-e2e.ts`.
- `scripts/db-check.ts` now uses a real select. A head-only request reported PASS for tables that did not exist.

**Verified**

- `supabase/schema.sql`: ran with no error.
- `supabase/seed.sql` and `supabase/seed-rls.sql`: ran with no error.
- Seed contents: 2 organisations, 1 owner profile, 1 viewer profile, 3 `SYN-` shipments, 1 `OTHER-` shipment, 28 policies, 19/19 public tables with RLS, 1 private bucket.
- `npm run db:check -- --yes`: **38 passed, 0 failed, 0 skipped**.

## 2026-12-09 — Phase 3: end-to-end run against the database

**Verified:** `npm run e2e` — **38 checks passed, 0 failed**.

It covered: sign in; anonymous request refused (401); create shipment; corrupt file rejected; three synthetic documents read (18 values with page and snippet); document types confirmed; critical values confirmed; checks run; the planted package-count mismatch reported as Critical with both values, documents and pages; report blocked with reasons; assign, start, re-check, override with a written reason; email draft and approval; checklist; status to collecting, extracting and under review; gates pass; approval; PDF and CSV report with the label; hand-off link and public view; another organisation refused read (404) and write (403); a viewer refused approval (403); delete data; shipment gone; hand-off link dead.

**Fixes found by the run**

- `pdfjs-dist` was bundled by Next, so the PDF worker was not found. Added it to `serverExternalPackages`.
- `required_documents_present` compared `invoice` with `commercial_invoice`. Both are normalised now.
- `approveShipment()` did not select `waiver_reason`, so every override still blocked approval.
- `documentLabel()` returned the document UUID instead of the type, so issue cards named a UUID.
- The `extracting` guard blocked a pack that was already read, because reading starts at upload.

**Open**

- `npm test` (vitest) still cannot start on this machine.
- The synthetic set was not extended.
- Should-have features are not built.

## 2026-12-10 — Completion pass against the proposal

- Three rules added: `product_description_match`, `incoterm_match`, `transport_mode_match`. 16 rules now run.
- 30-day export window: `shipments.cusdec_registered_at`, `PATCH /api/shipments/[id]`, a card on the Overview tab, and a day count that turns warning at 7 days and critical after the deadline. Seen in the browser: "Export window closes in 22 day(s)."
- Path A claims without a page or snippet are dropped, so every value keeps its evidence.
- The Organization Admin role is removed from the database constraint, the permission matrix and the sidebar. `supabase/role-admin-remove.sql` was applied.
- `scripts/e2e.ts` now overrides every remaining open critical issue before approval, because Path A finds a third critical issue in the synthetic pack.
- Checks: `tsc` 0, `lint` 0 errors, `build` pass, `verify-logic` 88/88, `e2e` 39/39.
- `report.md` rewritten against the proposal.

## 2026-12-10 — AI paths switched on, demo logins corrected

**Why the AI was invisible**

- `GEMINI_API_KEY` was set, but `config/model.json` had an empty model id, so `hasGeminiModel()` was false. Path A and every AI explanation were skipped, and the app fell back to Path B and rule text.
- `gemini-2.5-flash` is no longer open to new keys. The API answered 404 and named `gemini-3.5-flash-lite`. That id is now in `config/model.json` and `GEMINI_MODEL_ID`.
- `getModelConfig()` now reads `GEMINI_MODEL_ID` first, so a deployment can change the model without a rebuild. Before, the JSON was baked in at build time.

**What now runs**

- Path A: Gemini reads each PDF. The demo shipment has 42 Path A claims and 18 Path B claims.
- The Extracted values tab shows a badge on every value: "Read by Gemini AI" or "Read by PDF text layer", with page, confidence and snippet, and a note that a disagreement goes to a person.
- Issue cards show the AI explanation with the line "AI-assisted explanation".
- The clarification email is drafted by Gemini and waits for Approve.
- Checked in the browser: the badges, the AI explanation, and a draft with the subject "Missing Required Document Inquiry".

**Demo logins**

- The Organization Admin demo row is gone. The three rows are Documentation Officer, Exporter Manager (owner) and Researcher.
- Each row now shows its email, and the card shows the shared password.
- `scripts/remove-admin-demo.ts` deleted the old `demo-admin@exportready.local` account. `scripts/seed-users.ts` no longer creates it.

## 2026-12-10 — Logo, one-screen sign-in, speed

**Logo**

- The supplied logo is now `public/logo.webp` (white margin cropped, 900 px wide, 43 KB).
- `scripts/make-logo.mjs` builds it from `assets/logo-source.webp`, plus `public/logo-mark.webp`.
- Used in the sidebar, the mobile header and the sign-in page. On the dark panel it sits on a white tile, because the wordmark is dark.

**Sign-in page fits one screen**

- Compact spacing, smaller headings, 44 px fields and demo rows.
- At 1280 × 900 the document does not scroll: `scrollHeight` equals `innerHeight`.
- The soft background blobs sit in their own `overflow-hidden` box, so they add no scroll space.
- On a short screen the form column scrolls on its own. The page never scrolls.

**Speed**

- `apiFetch` keeps GET answers for 30 s in one store on `globalThis`, and merges equal requests that are in flight. Any write clears the store.
- The shell no longer hides the page until it has an answer. Content renders at once and the session guard still redirects.
- Result: one `/api/overview` request per page instead of two, and no blank wait.
- `supabase/indexes.sql` adds 13 indexes for the read paths: shipments by organisation and date, issues by organisation and status, claims and checks per shipment, and the rest.
- Removed `outputFileTracingRoot` from `next.config.ts`. It made Next write a stray `.next` folder inside a copy of the project folder. `turbopack.root` replaces it.

**Checked:** `tsc` 0, `lint` 0 errors, `build` passes, sign-in page at 1280 × 900 with no scroll, Organization Admin login, dashboard with the new logo.

**Not checked:** a screen shorter than 720 px, and the time saved on a slow network.

## 2026-12-10 — Sign-in redesign, organisation admin, Vercel

- `/login` rebuilt to the supplied design: dark brand panel with a port image, the headline, the three principle rows and the trust line; white form panel with a Welcome back pill, icon labels, a password reveal button, the primary button, the or divider, both links and the demo card.
- New brand tokens in `app/globals.css`: `brand-deep`, `brand-mid`, `brand-glow`, `brand-soft`, `brand-line`. No raw hex in the page.
- Fourth demo login: **Organization Admin** (`demo-admin@exportready.local`).
- New role `admin` in the database constraint (`supabase/role-admin.sql`), in the permission matrix with the same rights as the manager, and in the sidebar role labels.
- Vercel: `outputFileTracingRoot` and `outputFileTracingIncludes` in `next.config.ts`, `engines.node` in `package.json`, `.env.example`, and `docs/deploy-vercel.md`.
- Verified in the browser: the page at 1280 wide, the Organization Admin demo login, the full admin sidebar and the footer label.
- Not verified: a real Vercel deployment, and the page below 1024 px wide.

## 2026-12-10 — Auth, navigation and the ordered fixes

**Auth**

- `/login` with inline validation, friendly errors, forgot-password link and three one-click demo logins.
- `/signup` with name, email, password and confirm, create or join an organisation, and the officer or manager role. Researcher is not offered.
- `/forgot-password`. The demo project has no mail provider, so the page says the message may not arrive.
- `/sign-in` redirects to `/login`, so old links keep working.
- `/api/me` and `/api/onboarding` added. `/api/onboarding` creates the organisation or joins one by exact name.
- Researcher role added to the database check constraint (`supabase/role-researcher.sql`) and to the permission matrix as read-only.
- `scripts/seed-users.ts` creates the three demo users; `npm run db:seed-demo` now runs it first.
- The shell guards every page: no session goes to `/login?next=…`. A 403 goes to `/access-denied`.
- `apiFetch` refreshes the token once on a 401 before it gives up. The shell does the same.

**Navigation**

- Sidebar rebuilt to the requested structure, with WORKSPACE and ADMINISTRATION labels, icons, an active state that covers nested routes, a Critical count on Exception queue, and a footer with name, role, company and Sign out.
- Administration items follow the role: manager sees all, officer sees Audit trail, researcher sees Audit trail and Evaluation.
- Mobile: hamburger drawer, not a scroll row.
- `/` redirects to `/dashboard`; the shipment list moved to `/shipments`.
- Shipment tabs renamed to Overview, Documents, Extracted values, Consistency checks, Issues, Readiness checklist, Report & hand-off, Activity & audit. `#issues` still opens the Issues tab.

**Ordered fixes**

1. Viewed `/checklists`, `/reports`, `/audit`. Found that seeded shipments had no checklist rows, so the page said "0 of 0". Backfilled with `supabase/checklist-backfill.sql`; reports now name the missing documents.
2. Bulk assignment in the Exception queue: row checkboxes, select all, due date, `POST /api/issues/bulk`, one audit event per issue. Verified in the browser.
3. Side-by-side comparison: two signed document pages in iframes with one shared page control and both values above the pages. Verified in the browser.
4. Buyer alias approval: the form on `/buyers` records the approver and the date. Reject is not built, because an alias has no pending state.

**Verified in the browser:** login page, demo login for officer and manager, sidebar and role visibility, sign out, `/checklists`, `/reports`, `/audit`, bulk assignment (1 issue assigned), compare panel (2 iframes, 88 vs 85).

**Not verified:** sign-up with a real new account, forgot-password send, the manager approve button, researcher sidebar.

## 2026-12-09 — Screen inventory pass

**Added**

- App shell with two nav groups: Workspace (Dashboard, Shipments, Exception queue, Checklists, Buyers, Reports) and Administration (Team & permissions, Audit trail, Settings, Evaluation). Notifications sits in the top bar.
- Pages: `/buyers` (names plus alias approval), `/team` (members and role change), `/settings`, `/notifications`, `/evaluation` (reads `eval/out/results.md`).
- APIs: `/api/team` (GET, PATCH role), `/api/aliases` (GET, POST), `/api/evaluation` (GET).
- Shipment workspace: two new tabs, Overview (counts, nine-state stepper, parties, recent activity) and Checks (R1–R9 table, run button, last run).
- Documents tab: inline preview with a signed link, zoom and rotate for images, plus version history.
- Checklist tab: Paperless pack preflight, evidence only.
- Report tab: approval card with the gate state and an approve action.
- Sign-in: forgot-password email.
- Shipment list: buyer and product columns.
- Reports page: an empty checklist now blocks with "Not enough data" instead of showing ready.

**Verified in the browser**

- Dashboard, shipments, exception queue, buyers, team, settings, evaluation, notifications, reports.
- Alias approval wrote a row and showed it in the list.
- Shipment overview, checks table (13 rules), document preview (signed Supabase URL in an iframe), version history.

**Not viewed yet:** checklists page, audit page, the approve action, the preflight block, the forgot-password send.

## 2026-12-09 — Browser check

**Verified in the browser (`next start`, production build):** sign-in works; the shipment list shows the three seeded shipments with role `owner`; the workspace shows the status action, six tabs, the empty state and the upload form.

**Problem found:** under `next dev`, this machine blocks the HMR websocket (`ERR_INVALID_HTTP_RESPONSE`), and React does not hydrate: no `__react` fiber on the form, and a form submit does a native GET. The same pages hydrate and work under `next start`. Use `npm run build && npm start` for a demo on this machine. Do not treat this as an application fault without testing a production build first.
