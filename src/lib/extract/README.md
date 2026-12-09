# src/lib/extract

Contains independent document readers.

- `pathB.ts` uses PDF text layers and OCR fallback for deterministic extraction.
- It emits proposed claims only and never calls a language model.

Run against a PDF:

```bash
npm run extract:pathb -- <pdf-path>
```

