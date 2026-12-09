# ExportReady AI — status report

**Status date:** 2026-12-09
**Overall:** The system runs end to end against a real development database. The end-to-end script passed 38 of 38 checks, including role enforcement, organisation isolation, the gated report, the hand-off pack and delete-my-data. Path A (Gemini) is still not configured, the vitest suite cannot start on this machine, and the synthetic set was not extended.

## 1. What changed in this session

The prototype's workspace was a static mock with hard-coded claims and issues, and any anonymous request acted as the demo owner. Both are gone.

| Area | Before | Now |
| --- | --- | --- |
| Workspace screen | Static mock | Data-driven: documents, review, issues, checklist, report, audit |
| Authentication | Anonymous requests acted as the demo owner | No token, no access (401) — verified |
| Role checks | Only approve | Every route, server-side — verified |
| Shipment status | Set to `draft`, never changed | Nine-state machine with guards — verified |
| Issue re-run | Deleted and re-inserted every issue | Keeps owner, due date and override; reopens and auto-resolves |
| Override | Column did not exist | Approver only, written reason, audited — verified |
| Report | Generated even when gates failed | Blocked, with the reasons listed — verified (409) |
| Hand-off pack | Not built | Signed, time-limited link, public view — verified |
| Delete my data | Not built | Manager only, files and outputs removed, audit event survives — verified |
| Rules | R1, R2, R4, R5 (sum), R6, R7, R8 (dates) | Added R3, R9 and R5 words-match-figures |
| Schema | Would not run | Ran cleanly; 19/19 tables with RLS; 28 policies |

Note: on this machine `npm run dev` serves the pages, but the browser blocks the refresh websocket and React does not attach. The production build works. Use `npm run build && npm start` for the demo.

## 2. Checks

| Check | Result |
| --- | --- |
| `npm run lint` | **Pass** — 0 errors, 1 warning (`tests/adk-pipeline.test.ts:86`, untouched file) |
| `npx tsc --noEmit` | **Pass** |
| `npm run build` | **Pass** — 21 routes |
| `npm run verify:logic` | **Pass** — 88 checks, 0 failed |
| `npm run db:check -- --yes` | **Pass** — 38 passed, 0 failed, 0 skipped |
| `npm run e2e` | **Pass** — 38 checks, 0 failed |
| `npm test` (vitest) | **Could not run** — the Windows Application Control policy blocks `@rollup/rollup-win32-x64-msvc` (`ERR_DLOPEN_FAILED`). It survived a clean `npm ci`. |
| Browser, production build | **Verified** — sign-in, shipment list with the 3 seeded shipments, workspace with six tabs and the upload form. Not run against the dev server: see the note above. |

## 3. Database

Development project `mvzszjxdgfppcwqmauxh.supabase.co`. Nothing was run against `dev-fest` or any production project.

- `supabase/schema.sql` ran with no error.
- `supabase/seed.sql` and `supabase/seed-rls.sql` ran with no error.
- Seed: 2 organisations, 1 owner, 1 viewer, 3 `SYN-` shipments, 1 `OTHER-` shipment.
- Every public table has row-level security; an anonymous read returns no rows.
- The `documents` bucket exists and is private.

## 4. User stories

| ID | Story | Status |
| --- | --- | --- |
| US-01 | Create shipment workspace | **Verified** |
| US-02 | Upload with validation | **Verified** — corrupt file rejected, size and type checked |
| US-03 | Confirm document type | **Verified** |
| US-04 | Version history | Implemented; version, `replaces_id`, supersede and invalidation. **Not yet run** end to end |
| US-05 | Evidence for every value | **Verified** — 18/18 values with page and snippet |
| US-06 | Reader disagreement alert | Implemented (disputed requires a human choice). **Cannot be produced with Path A off** |
| US-07 | Confirm or correct values | **Verified** — 12 critical values confirmed |
| US-08 | Run consistency checks | **Verified** — planted package-count mismatch found |
| US-09 | Severity, explanation, suggested fix | **Verified** — both values, documents and pages shown |
| US-10 | Exception queue | **Verified** — assign, start, re-check, override |
| US-11 | Buyer aliases (Should) | **Not done** — table exists, no endpoint or screen |
| US-12 | Override with accountability | **Verified** — owner only, reason required, audited |
| US-13 | Readiness checklist | **Verified** |
| US-14 | Clarification email approval | **Verified** — draft then approval by the owner |
| US-15 | Readiness report | **Verified** — blocked with reasons, then PDF and CSV with the label |
| US-16 | CHA hand-off pack | **Verified** — link, public view, expiry, dead after deletion |
| US-17–20 | Side-by-side, version compare, Preflight, 30-day reminder (Should) | **Not done** |
| US-21 | Organisation isolation | **Verified** — cross-organisation read 404, write 403 |
| US-22 | Hidden-instruction resistance | Detector **verified** by logic checks; no end-to-end document with an injected instruction was run |
| US-23 | Audit trail and delete data | **Verified** |
| US-24/25 | Synthetic packs and evaluation | Existing set only: 15 packs, 13 planted errors |

## 5. What the end-to-end run found

Five real defects, all fixed:

1. `pdfjs-dist` was bundled by Next, so the PDF worker was missing and every upload failed to read.
2. `required_documents_present` compared `invoice` with `commercial_invoice`, so the rule always failed.
3. `approveShipment()` did not select `waiver_reason`, so an override never unblocked approval.
4. `documentLabel()` returned a document UUID, so an issue card named a UUID instead of a document type.
5. The `extracting` guard required an unread document, but reading starts at upload.

## 6. Evaluation

No new evaluation was run. The existing numbers stand:

- Field extraction accuracy: 86.7% (117/135), Path B only. Path A not enabled.
- Planted mismatch recall: 53.8% (7/13).
- False alerts: 0.

**Limitations:** 15 synthetic packs, 13 planted errors, one product category, no Path A, no human reviewer study. Several rules are exercised 0 or 1 times. This is not evidence of broad accuracy.

## 7. Dropped under the cut line

- Buyer aliases (US-11)
- Side-by-side review with synchronised highlights (US-17)
- Version comparison UI (US-18)
- Paperless Pack Preflight (US-19)
- 30-day export window reminder (US-20) — the column exists, the reminder does not
- Extending the synthetic set so every rule is exercised three times
- Dockerfile and Cloud Run deploy commands
- A live prompt-injection document in the end-to-end run

## 8. Next steps for the human

1. View the app at http://127.0.0.1:3000 and sign in as `demo-owner@exportready.local`.
2. Run `npm test` on a machine where rollup's native module is allowed, or in CI. The suite was updated but has not run.
3. Confirm the app is what you want, then `git init` and commit on a `finish/verify` branch. There is no `.git` in this folder.
4. Extend the synthetic set so every rule is exercised at least three times, then run `npm run eval`.
5. Before any real use: a data-protection review under the Personal Data Protection Act, No. 9 of 2022, and a CHA who confirms the checklist.

## 9. Safety confirmation

- No secret was printed. Only the Supabase and database hosts were shown.
- The database password and keys were written to `.env.local` only, which is gitignored.
- Nothing was run against `dev-fest` or any production project.
- No push, deploy or third-party data deletion was performed. The only deletions were the synthetic e2e shipments this session created.
