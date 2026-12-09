# ExportReady Evaluation Results

Synthetic category: Ceylon Tea
Pack count: 15

| Metric | Result |
|---|---:|
| Field extraction accuracy (B / merged) | 86.7% (117/135) |
| Planted mismatch recall | 53.8% (7/13) |
| False alerts | 0 |
| A versus B disagreement on wrong fields | 0 (Path A not enabled) |
| Path A calls | 0 |
| Path A cached calls | 0 |
| Average seconds per document | 1.17 |

## Recall by planted error

| Error type | Found | Total | Recall |
|---|---:|---:|---:|
| buyer_legal_suffix_difference | 0 | 2 | 0.0% |
| currency_mismatch | 0 | 2 | 0.0% |
| gross_less_than_net | 1 | 1 | 100.0% |
| invoice_number_typo | 1 | 1 | 100.0% |
| missing_document | 1 | 1 | 100.0% |
| net_weight_mismatch | 1 | 1 | 100.0% |
| package_count_mismatch | 2 | 2 | 100.0% |
| quantity_unit_conflict | 0 | 1 | 0.0% |
| ship_date_before_invoice_date | 0 | 1 | 0.0% |
| total_not_sum_of_lines | 1 | 1 | 100.0% |

## Extraction accuracy by fact

| Fact | Matched | Total | Accuracy |
|---|---:|---:|---:|
| currency | 10 | 15 | 66.7% |
| gross_weight_kg | 14 | 15 | 93.3% |
| invoice_date | 14 | 15 | 93.3% |
| invoice_number | 15 | 15 | 100.0% |
| net_weight_kg | 15 | 15 | 100.0% |
| package_count | 13 | 15 | 86.7% |
| quantity | 11 | 15 | 73.3% |
| ship_date | 15 | 15 | 100.0% |
| total_value | 10 | 15 | 66.7% |

## Extraction accuracy by path

| Path | Matched | Total | Accuracy |
|---|---:|---:|---:|
| A | 0 | 0 | Not enabled |
| B | 117 | 135 | 86.7% |
| Merged | 117 | 135 | 86.7% |

## Misses

| Pack | Fact | Expected | Actual | Path |
|---|---|---|---|---|
| PACK-002 | quantity | 968 | null | B/merged |
| PACK-002 | currency | "EUR" | null | B/merged |
| PACK-002 | total_value | 6115.88 | null | B/merged |
| PACK-006 | package_count | 83 | 86 | B/merged |
| PACK-006 | currency | "EUR" | "GBP" | B/merged |
| PACK-007 | quantity | 2035 | null | B/merged |
| PACK-007 | currency | "GBP" | null | B/merged |
| PACK-007 | total_value | 11729.76 | null | B/merged |
| PACK-007 | invoice_date | "2026-11-13" | "2026-11-21" | B/merged |
| PACK-008 | gross_weight_kg | 3029 | 2843 | B/merged |
| PACK-010 | quantity | 1961 | null | B/merged |
| PACK-010 | currency | "USD" | null | B/merged |
| PACK-010 | total_value | 16368.29 | null | B/merged |
| PACK-011 | package_count | 85 | 88 | B/merged |
| PACK-011 | total_value | 12885.23 | 13135.23 | B/merged |
| PACK-014 | quantity | 2038 | null | B/merged |
| PACK-014 | currency | "GBP" | null | B/merged |
| PACK-014 | total_value | 16413.5 | null | B/merged |

## False alerts

None.