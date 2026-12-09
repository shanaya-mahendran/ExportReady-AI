# Synthetic Export Pack Generator

Generates 15 synthetic Ceylon Tea export packs (`PACK-001` to `PACK-015`) in `synthetic/out/`, each with:
- `ground_truth.json` (all 16 fact keys, `pack_id`, `planted_errors`)
- `commercial_invoice.pdf`, `packing_list.pdf`, `bill_of_lading.pdf` (omitting one document for `missing_document`)
- 3 randomized visual layouts per document type
- 5 clean packs and 10 packs with 1–2 planted errors covering all 10 error types
- 4 packs with scan noise (slight rotation, blur, grey background) saved as image-only PDFs
- `synthetic/out/manifest.json`

## Regenerate Everything

```bash
pip install reportlab Faker Pillow
python synthetic/generator.py
```
