PROJECT: ExportReady AI (DevFest 2026, Track 4 Future of Work). Prototype, zero cost, synthetic data only.

PURPOSE: A shipment workspace for a small Sri Lankan exporter. Users upload an invoice, packing list and bill of lading. The system extracts fields with evidence, compares documents with tested rules, names the document most likely to be wrong, drafts a clarification email, tracks issues and exports a readiness report.

GOLDEN RULE: AI reads and explains. Code compares. People decide. No model ever decides whether two values match, marks a pack ready, or sends anything.

FIXED WORDING: Always call the output an 'internal document-readiness check'. Never write 'customs approved', 'compliant' or 'guaranteed clearance' anywhere in the UI, reports or prompts.

STACK: Next.js (App Router) + TypeScript + Tailwind; Supabase (Postgres, Auth, private Storage); @google/genai for Gemini; zod; pdfjs-dist; tesseract.js; pdf-lib; Vitest; Python 3 (reportlab, Faker, Pillow) for synthetic data; Google ADK for orchestration (Step 13). Runs on localhost.

CORE CONCEPTS:
- Claim: one value read from one document by one path (A = Gemini, B = text layer or OCR plus parsers, M = manual). Fields: shipment_id, document_id, fact, raw_text, value, unit, page, snippet, confidence, path, model_id, status (proposed | agreed | disputed | confirmed | corrected), confirmed_by.
- Canonical value of a fact: the person-confirmed value; otherwise the value from the highest-ranked document (shipment profile > purchase order > commercial invoice > packing list > transport document).
- Check: result of one rule on one fact (pass | fail | na | waived) with severity critical | warning | info.
- Issue: groups failed checks that share a cause; has suggested_fix_document, status, owner, due date.
- Readiness gates: required documents present; no disputed critical claim; no open critical issue; owner approval.

FACT KEYS: invoice_number, buyer_name, exporter_name, product_description, quantity, quantity_unit, package_count, net_weight_kg, gross_weight_kg, currency, total_value, line_items, invoice_date, ship_date, incoterm, transport_mode.

CONVENTIONS: strict TypeScript; zod validation at every boundary; pure functions in src/lib/rules with no I/O; config (model id, tolerances, rule severities) in /config JSON; prompts in /prompts as .md files; every AI call returns validated JSON; store model_id with every claim; cache AI results by file SHA-256 in table ai_cache; never log document contents.

FOLDERS: config/ prompts/ synthetic/ src/app/ src/lib/ai/ src/lib/extract/ src/lib/rules/ src/lib/report/ src/lib/db/ tests/ eval/ agents/

