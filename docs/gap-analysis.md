# Gap analysis — 2026-12-09

Audit of the prototype against the specification. Every row was checked by reading the code.
Nothing in this table is marked verified unless a command was run and its output seen.

## Baseline (measured before any change)

| Check | Result | Evidence |
| --- | --- | --- |
| `npm run lint` | Pass, 1 warning | `tests/adk-pipeline.test.ts:86` unused `_event` |
| `npx tsc --noEmit` | **Fail** | `app/layout.tsx(9,50): error TS2304: Cannot find name 'LayoutProps'` |
| `npm test` | **Blocked** | `ERR_DLOPEN_FAILED` — `@rollup/rollup-win32-x64-msvc` blocked by a Windows Application Control policy |
| `npm run build` | **Fail** | `@next/swc-win32-x64-msvc` will not load ("not a valid Win32 application") |
| Git | **No repository** | `fatal: not a git repository`. `report.md` says `git status` was checked; there is no `.git` in this folder. |

The last two are machine-level blocks on native binaries in `node_modules`, not code faults.
They must be resolved before any claim of "build passes" or "tests pass" is possible.

## User stories

| ID | Story | Implemented in code | Verified by | Gap | Estimate |
| --- | --- | --- | --- | --- | --- |
| US-01 | Create shipment workspace | `app/api/shipments/route.ts`, `app/page.tsx` | none | Works, but the list silently falls back to two hard-coded fake shipments when the API fails. No profile fields are stored (buyer, product, quantity, currency, destination, Incoterm, transport mode are accepted then dropped except buyer/consignee name). | 3 h |
| US-02 | Upload with validation | `app/api/shipments/[id]/documents/route.ts` | none | Accepts any `image/*` and any size. No size limit, no corrupt-file check, no page-count check. Processing runs inside the request. | 4 h |
| US-03 | Confirm document type | `inferDocType()` in the upload route | none | Type is guessed from the file name and stored with no user confirmation step. | 2 h |
| US-04 | Version history | `documents.version` column | none | Always inserts `version: 1`. Nothing supersedes the old row. A corrected file gets a new row at v1 and the old one stays active. No invalidation of claims or approvals. | 6 h |
| US-05 | Evidence for every value | `claims` table, `pathB.ts` | `tests/pathB.test.ts` | Stored. The UI never shows it: the review screen is a static mock. | 3 h |
| US-06 | Reader disagreement alert | `mergeClaims()` | `tests/merge.test.ts` | Merge marks `disputed`, but nothing requires a human choice, and `canonicalValue()` returns `null` for a disputed top document, so rules report `na` — which the UI would show as "not enough data". No explicit disagreement screen. | 4 h |
| US-07 | Confirm or correct values | `app/api/claims/[id]/route.ts` | none | Endpoint exists. No role check. No UI wiring. | 2 h |
| US-08 | Run consistency checks | `src/lib/pipeline.ts` `runChecks()` | `tests/rules.test.ts` | Runs. R3 (shipper/consignee) and R9 (HS code) do not exist. R5 "words match figures" does not exist. | 8 h |
| US-09 | Severity, explanation, suggested fix | `src/lib/rules/route.ts`, `src/lib/ai/explain.ts` | `tests/ai-explain.test.ts` | `issues.explanation` stores `JSON.stringify(valuesCompared)`, not an explanation. The two compared values, document, page and snippet are not stored on the issue, so the issue card cannot show them. | 5 h |
| US-10 | Exception queue | `issues.owner`, `issues.due_at` columns | none | No endpoint, no UI, no overdue state. `runChecks()` deletes and re-inserts every issue on each run, which destroys owner, due date and overrides. | 6 h |
| US-11 | Buyer aliases (Should) | none | none | Not started. | 4 h |
| US-12 | Override with accountability | `gates.ts` reads `waiver_reason` | `tests/gates.test.ts` | The column `issues.waiver_reason` **does not exist** in the schema. No endpoint, no approver-only check, no audit event. | 4 h |
| US-13 | Readiness checklist | `gates.ts` `REQUIRED_DOCUMENTS` | `tests/gates.test.ts` | Hard-coded list. No checklist table, no per-item source link or last-reviewed date, no UI. | 5 h |
| US-14 | Clarification email approval | `app/api/issues/[id]/email/route.ts` | `tests/ai-explain.test.ts` | Draft is generated and the issue is set to `awaiting_reply`. No stored draft, no approver, no approval gate, no copy block. Two duplicate routes exist. | 5 h |
| US-15 | Readiness report | `src/lib/report/export.ts`, `app/api/shipments/[id]/report/route.ts` | `tests/report.test.ts` | Generates PDF and CSV. **Does not block on failed gates.** Pulls the last 50 audit events for the whole organisation, so other shipments' events appear in the report. | 3 h |
| US-16 | CHA hand-off pack | none | none | Not started. No bundle, no index, no signed link, no "changed after approval" warning. | 6 h |
| US-21 | Organisation isolation | `supabase/schema.sql` RLS | none | Policies exist but have never run. `profiles_update` has no `with check` and no column restriction, so a `documentation` user can set their own role to `owner`. | 6 h |
| US-22 | Hidden-instruction resistance | `prompts/extract.md` (not read) | none | No test. No logging of instruction-like text. | 3 h |
| US-23 | Audit trail and delete data | `audit_events`, append-only triggers | none | Audit is written in most routes. No delete-my-data control at all. | 5 h |
| US-24/25 | Synthetic packs and evaluation | `synthetic/`, `eval/` | `eval/out/results.md` | 15 packs, 13 planted errors, recall 53.8%. Requirement is 15–20 packs, 8–10 with errors, every rule at least 3 times. Several rules are exercised 0 or 1 times. | 8 h |
| US-17–20 | Side-by-side, version compare, Preflight, 30-day reminder (Should) | none | none | Not started. | 12 h |

## Cross-cutting defects found

1. **No authentication.** `getServerContext()` falls back to "the first profile with role owner" when the request has no `Authorization` header. Any anonymous caller acts as the demo owner. This defeats row-level security and every role rule. Critical.
2. **The workspace is a mock.** `app/shipments/[id]/page.tsx` renders four hard-coded claims and two hard-coded issues. No button calls an API. The "review", "issues" and "report" tabs are static markup.
3. **No state machine.** `shipments.status` is set to `draft` on create and never changes. No guards, no transitions, no audit of transitions.
4. **Role checks are missing** on claim confirm/correct, issue update, email draft, upload and report download. Only approve checks the role.
5. **Report is not gated.** `GET /api/shipments/[id]/report` builds the PDF even when `evaluateGates()` fails.
6. **`runChecks()` is destructive.** It deletes all checks and issues, then re-inserts. No history, so no check-run diff, and no way to keep an owner, due date or override.
7. **Schema does not run.** See below.
8. **Design tokens not used.** Components use raw Tailwind palette classes (`bg-slate-900`, `text-red-800`) and arbitrary values (`text-[15px]`), not the semantic tokens the brief requires.

## Schema review (`supabase/schema.sql`, read only)

| # | Problem | Effect |
| --- | --- | --- |
| 1 | `public.current_organisation_ids()` is created **before** `public.profiles` exists | A `language sql` body is parsed at creation. The script fails at that statement. The fix described in `report.md` is **not present** in the file. |
| 2 | `create policy` with no `drop policy if exists` | Second run fails with "policy already exists". The script is not idempotent. |
| 3 | Same for the four `storage.objects` policies | Second run fails. |
| 4 | `organisations.organisation_id` references `organisations.id` | Self-reference workaround. Every org row must point at itself. |
| 5 | `issues` has no `waiver_reason`, `rule_code`, `values_compared`, `resolved_at`, `resolved_by` | Overrides cannot be stored. `gates.ts` and `export.ts` read a column that does not exist. |
| 6 | No `checklist_items`, `buyer_aliases`, `email_drafts`, `check_runs`, `handoff_links`, `deletion_requests` tables | US-11, US-13, US-14, US-16, US-23 cannot be built. |
| 7 | `documents` has no `replaces_id` | Version history has no parent link. |
| 8 | `profiles_update` has no `with check` and no role restriction | Privilege escalation: any member can make themselves `owner`. |
| 9 | `organisations_update` allows any member to rename the organisation | Minor. |

## What is genuinely done

- The consistency engine is pure TypeScript with positive and negative tests for R1, R2, R4, R5 (sum only), R6, R7, R8 (dates only).
- Path B extraction works on the synthetic PDFs and is measured.
- PDF and CSV export produce valid files with the required label and disclaimer.
- Audit events are append-only at the database level.
- The AI explanation path has a post-check that rejects banned phrases and numbers not in the record.

## Order of work

1. Fix the two baseline failures that are code faults (`LayoutProps`), and record the two that are machine blocks.
2. Rewrite `supabase/schema.sql` so it runs, is idempotent, and has every table the spec needs.
3. Remove the anonymous-owner fallback and add server-side role checks.
4. Add the state machine, issue lifecycle and permissions as pure modules with tests.
5. Replace the mock workspace with a data-driven one.
6. Gate the report, add the hand-off pack and delete-my-data.
7. Add R3, R9 and the words-match-figures part of R5.
8. Security tests: role, prompt injection, plain-text rendering.
9. Docs: README, demo script, build log, report.
