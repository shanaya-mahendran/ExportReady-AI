# src/lib/rules

Pure, model-free normalisation and readiness rule helpers.

- `normalise.ts` converts references, quantities, weights, dates, names, and money.
- `rules.ts` implements the export readiness checks and accepts canonical values plus independent claims.
- Rule configuration is in `config/tolerances.json`.
- `route.ts` groups failed checks, identifies the likely disputed document, and creates discrepancy records without model calls.

Run the rule and routing suites with `npm test`.

