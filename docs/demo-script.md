# Three-minute demo

**Before you start**

- On this machine the browser blocks the dev refresh socket, so run `npm run build && npm start` and open http://127.0.0.1:3000.
- Signed in as the test owner, `demo-owner@exportready.local` / `exportready-demo-only`.
- `npm run db:seed-demo` builds `DEMO-2026-001` through the real API: three synthetic documents, 18 values, one open Critical issue. It deletes earlier `DEMO-` shipments first.
- The planted error is a package count: the packing list says 88, the bill of lading says 85. The purchase order and the certificate are also missing, so R7 fails.
- Say once, early: "This is an internal document-readiness check. It is not customs approval."

**Fast path (3 minutes)**

1. **Dashboard**: 4 shipments, 1 open Critical, 1 under review, the mismatch in Needs attention.
2. **Exception queue**: filter Critical, open `DEMO-2026-001`.
3. **Issues**: both values with document and page, owner, due date.
4. **Review**: evidence for a value, page and snippet.
5. **Report**: the gate fails and names the reason.
6. **Audit trail**: every step is recorded.

The steps below are the longer version, starting from an empty shipment.

## 0:00 — The problem (20 s)

"Small exporters send a pack to their Customs House Agent. One wrong carton count means the pack comes back. Today a person checks this by eye, across four documents."

## 0:20 — Create the shipment (20 s)

1. **Create shipment**. Reference `SYN-004`, buyer, product, destination, Incoterm.
2. Point at the status: **Draft**. "The shipment moves through a fixed set of states. It cannot skip one."

## 0:40 — Upload (40 s)

3. Upload the four documents. Show the status change from **Reading** to **Ready**.
4. Confirm the document type on one file. "The type is a suggestion until a person confirms it."
5. Open one file. "This is a signed link that expires. The bucket is private."

## 1:20 — Review (40 s)

6. Open **Review**. Point at one value: "Every value shows its document, page and snippet. This is the evidence."
7. Find the disputed package count. "Two readers disagree. The app does not choose. It asks a person."
8. Enter the correct value and confirm the critical values.

## 2:00 — Issues (40 s)

9. Open **Issues**. Show the critical issue: "41 cartons on the invoice, 45 on the packing list."
10. Point at the two values, each with its document and page. "The code compared these. The AI only wrote the sentence."
11. Assign it, due in three days. Draft the clarification email. "Copy is blocked until an approver approves the draft."

## 2:40 — Report and hand-off (20 s)

12. Open **Report**. Show the gate that fails. "The report is blocked, and it says why."
13. Resolve or override the issue, then download the PDF. Point at the footer: *internal document-readiness check*.
14. Create the hand-off link. "Signed, time-limited, and it warns if a document changed after approval."

## If asked

- **"Does the AI decide?"** No. `src/lib/rules/rules.ts` compares. The model has no tools and only explains.
- **"What if someone hides an instruction in a PDF?"** It is logged as a security event and ignored. There is a test for it.
- **"Can another company see this?"** No. Row-level security, and every server route checks the organisation and the role.
- **"How accurate is it?"** 53.8% recall on 13 planted errors in 15 synthetic packs. That is a small set and not evidence of broad accuracy.
