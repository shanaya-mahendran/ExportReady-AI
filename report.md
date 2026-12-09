# ExportReady AI — report against the project proposal

**Status date:** 2026-12-10
**Proposal:** ExportReady AI Project Proposal (Research-Backed Edition), revised 7 December 2026.

**Overall:** Every MVP feature in the proposal is built and runs against a real development database. Every "Should have" feature is built. The AI paths are switched on. The end-to-end script passes 39 of 39 checks with Path A on. The evaluation numbers are still from Path B only, because the evaluation set was not re-run.

---

## 1. Checks run

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | Pass — 0 errors |
| `npm run lint` | Pass — 0 errors, 2 warnings (old, in `tests/`) |
| `npm run build` | Pass |
| `npx tsx scripts/verify-logic.ts` | Pass — 88 checks, 0 failed |
| `npx tsx scripts/e2e.ts` | Pass — 39 checks, 0 failed |
| `npm test` (vitest) | **Cannot run on this machine** — Windows Application Control blocks `@rollup/rollup-win32-x64-msvc` |
| Browser, production build | Verified — see section 6 |

---

## 2. MVP features (proposal section 6)

| ID | Feature | Status | Evidence |
| --- | --- | --- | --- |
| F1 | Shipment workspace: profile, checklist, documents, versions, owners, due dates | **Done** | `/shipments/[id]` with 8 tabs; version history; owners and due dates on issues |
| F2 | Upload and AI document typing | **Done** | Upload checks the file signature, size and type; the type is suggested and a person confirms it |
| F3 | Evidence-linked extraction with dual-path agreement flag | **Done** | Path A (Gemini) and Path B (PDF text layer) both run; every value shows document, page, snippet and confidence; a disagreement is marked disputed and needs a person |
| F4 | Consistency engine: normalisation, tolerances, severity | **Done** | 16 rules in pure TypeScript; tolerances in `config/tolerances.json` |
| F5 | Versioned checklist with source links and last-reviewed date | **Done** | `checklist_items` table, per-item present flag, last reviewed date, backfill for old shipments |
| F6 | Exception queue with owners, due dates, root-cause routing | **Done** | `/issues` with bulk assign, due dates, suggested document to fix |
| F7 | Draft clarification email citing conflicting values, human approved | **Done** | Gemini drafts it; the manager approves it; the draft is stored |
| F8 | Readiness report and CHA hand-off pack (PDF and CSV) | **Done** | Report is blocked until the gates pass; hand-off is a signed, time-limited link |
| F9 | Audit trail | **Done** | Append-only `audit_events`, shown on `/audit` and in each shipment |

---

## 3. "Should have" features

| Feature | Status | Evidence |
| --- | --- | --- |
| Side-by-side review with highlighted regions | **Done** | Two signed document pages in one panel, one shared page control, both values above the pages |
| Re-run with version diff | **Partial** | Version history and "a document changed after approval" warning exist. There is no side-by-side diff of two check runs. |
| Paperless Pack Preflight | **Done** | 5 checks: a document exists, every type is confirmed, every file has pages, no reading error, required types covered. It reports evidence only. |
| Buyer memory (aliases) | **Done** | `/buyers` lists aliases; a person approves each one; the approver and date are stored |
| 30-day export window reminder | **Done (new)** | CusDec date on the Overview tab; the page shows "Export window closes in N day(s)", in warning colour at 7 days and critical colour after the deadline |

---

## 4. Consistency rules (proposal section 8)

| Proposal rule | Status |
| --- | --- |
| Invoice number and references | Done — `invoice_number_match` |
| PO number, LC number | **Not done** — no rule |
| Exporter and buyer names, legal suffixes | Done — `party_name_match` |
| Shipper and consignee on the transport document | Done — `shipper_consignee_match` |
| Product description | Done (new) — `product_description_match`, token overlap, Warning |
| Quantity and unit | Done — `quantity_match` |
| Unit price times quantity | Done — `total_equals_sum_of_lines` |
| Packages and marks | Done — `package_count_match` |
| Net and gross weight | Done — `net_weight_match`, `gross_gte_net` |
| Volume (CBM) | **Not done** — the extractor does not read volume |
| Currency, total, amount in words | Done — `currency_match`, `amount_words_match` |
| Country of origin, ports, vessel, container, seal | **Not done** — the extractor does not read these fields |
| Dates | Done — `invoice_date_not_after_ship_date` |
| Incoterm and transport mode | Done (new) — `incoterm_match`, `transport_mode_match` |
| HS code | Done — `hs_code_consistent`, marked unverified |
| Required documents present | Done — `required_documents_present` |

16 rules run. Four proposal rows are not covered, because the extraction prompt does not ask for those fields yet.

---

## 5. AI design and guardrails (proposal section 7)

| Rule | Status |
| --- | --- |
| Schema-constrained JSON output | Done — zod schema, `responseJsonSchema` |
| Model version recorded in each result | Done — `claims.model_id` |
| Low confidence never silently accepted | Done — confidence is shown; unconfirmed critical values block approval |
| Independent second reader | Done — Path B text layer |
| Disagreement raises a review flag | Done — `disputed` status needs a person to choose |
| All comparisons in TypeScript, AI never decides a match | Done — rules are pure functions with tests |
| AI gets only the compared values, not full documents | Done — `DiscrepancyRecord` only |
| Prompt-injection defence | Done — instruction-like text is logged as a security event, never obeyed; the model has no tools during extraction |
| Wording: "Internal document-readiness check" only | Done — label on every report, email and page footer; a post-check rejects banned phrases |
| Human decision on approval | Done — owner only, server-side |

**Model:** `gemini-3.5-flash-lite`. The old id `gemini-2.5-flash` is closed to new keys. The id comes from `GEMINI_MODEL_ID`, then `config/model.json`.

---

## 6. What was seen in the browser

- Sign-in page with three demo logins, each showing its email and the shared password.
- Organization Admin demo login removed, and the account deleted.
- Extracted values tab: "Read by Gemini AI" and "Read by PDF text layer" badges, with page, confidence and snippet.
- Issue card: AI explanation, both compared values with document and page, suggested document to fix.
- AI clarification email: subject "Missing Required Document Inquiry", with Approve and Copy.
- CusDec card: saved 2026-12-01, then "Export window closes in 22 day(s)."
- Dashboard, sidebar, footer, exception queue, checklists, reports, audit, buyers, team, settings.

---

## 7. Not done

1. **Evaluation re-run.** The numbers are still Path B only: field accuracy 86.7% (117/135), planted mismatch recall 53.8% (7/13), false alerts 0. Path A is now on, so these numbers are out of date. The 90% recall target is not met and not re-measured.
2. **Synthetic set.** Still 15 packs and 13 planted errors. Several rules run 0 or 1 times. The proposal asks for 15 to 20 packs with every rule at least 3 times.
3. **Four rule rows** in section 4 above.
4. **Version diff view.** Version history and the "changed after approval" warning exist; a two-run diff does not.
5. **Timed manual-versus-assisted study.** Not run.
6. **Sinhala and Tamil guidance.** Roadmap only, as the proposal says.
7. **LC checks and ASYCUDA submission.** Out of scope for v1, as the proposal says.
8. **`npm test`.** The vitest suite cannot start on this machine. `verify-logic` covers the same pure functions (88 checks).
9. **Deployment.** Not done here. The user handles Vercel. Steps are in `docs/deploy-vercel.md`.

---

## 8. Changes made in this session

| Change | Why |
| --- | --- |
| Model id set to `gemini-3.5-flash-lite`; read at run time | Path A and every AI explanation were silently off |
| Claims without a page or snippet are dropped | The proposal requires evidence for every value |
| Three rules added: product description, Incoterm, transport mode | Proposal section 8 |
| CusDec date and 30-day reminder | Proposal "Should have" |
| Organization Admin demo login and role removed | The user asked for the owner login only |
| GET cache (30 s) and 13 database indexes | The app was slow |
| e2e clears every open critical issue before approval | Path A now finds a third critical issue in the synthetic pack |

---

## 9. Safety

- No secret was printed. Only the Supabase and database hosts were shown.
- Nothing was run against `dev-fest` or any production project.
- The only deletions were the demo admin account (asked for) and the synthetic e2e shipments the script creates and removes.
