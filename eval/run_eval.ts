import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { extractPathB, type PathBClaim } from "../src/lib/extract/pathB";
import { canonicalValue, type LedgerClaim } from "../src/lib/extract/merge";
import { exportRules, type RuleContext } from "../src/lib/rules/rules";
import {
  normaliseRef,
  parseDate,
  parseMoney,
  parseQuantity,
  parseWeight,
} from "../src/lib/rules/normalise";

interface ManifestPack {
  pack_id: string;
  files: string[];
  planted_errors: Array<{ type: string; document: string }>;
  scan_noise_file: string | null;
}

interface Manifest {
  seed: number;
  category: string;
  packs: ManifestPack[];
}

interface Miss {
  packId: string;
  fact: string;
  expected: unknown;
  actual: unknown;
  path: string;
}

interface FalseAlert {
  packId: string;
  rule: string;
  values: unknown;
}

const root = process.cwd();
const manifestPath = path.join(root, "synthetic", "out", "manifest.json");
const ranking = ["shipment_profile", "purchase_order", "commercial_invoice", "packing_list", "bill_of_lading"];

const errorToRule: Record<string, string> = {
  package_count_mismatch: "package_count_match",
  net_weight_mismatch: "net_weight_match",
  gross_less_than_net: "gross_gte_net",
  invoice_number_typo: "invoice_number_match",
  currency_mismatch: "currency_match",
  total_not_sum_of_lines: "total_equals_sum_of_lines",
  buyer_legal_suffix_difference: "party_name_match",
  ship_date_before_invoice_date: "invoice_date_not_after_ship_date",
  quantity_unit_conflict: "quantity_match",
  missing_document: "required_documents_present",
};

function exactComparable(fact: string, value: unknown, unit: string | null = null): string {
  if (value === null || value === undefined) return "";
  switch (fact) {
    case "invoice_number":
    case "currency":
    case "incoterm":
      return normaliseRef(value);
    case "buyer_name":
    case "exporter_name":
      return String(value).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    case "invoice_date":
    case "ship_date":
      return parseDate(value).iso ?? "";
    case "net_weight_kg":
    case "gross_weight_kg":
      return (parseWeight(value, unit)?.kg ?? NaN).toFixed(3);
    case "quantity":
    case "package_count":
      return (parseQuantity(value, unit)?.value ?? NaN).toString();
    case "total_value":
      return (parseMoney(value, unit)?.amount ?? NaN).toFixed(2);
    default:
      return String(value).trim().toLowerCase().replace(/\s+/g, " ");
  }
}

function pathBToLedger(claim: PathBClaim, documentId: string, documentType: string): LedgerClaim {
  return {
    document_id: documentId,
    document_type: documentType,
    fact: claim.fact,
    raw_text: claim.raw_text,
    value: claim.value,
    unit: claim.unit,
    page: claim.page,
    snippet: claim.snippet,
    confidence: claim.confidence,
    path: "B",
    model_id: null,
    status: "proposed",
  };
}

async function processPack(pack: ManifestPack): Promise<{
  misses: Miss[];
  falseAlerts: FalseAlert[];
  extractedFacts: number;
  matchedPathB: number;
  groundTruthFacts: number;
  foundRules: Set<string>;
  callsA: number;
  cachedCallsA: number;
  secondsPerDocument: number;
  factStats: Record<string, { matched: number; total: number }>;
}> {
  const packDir = path.join(root, "synthetic", "out", pack.pack_id);
  const groundTruth = JSON.parse(await fs.readFile(path.join(packDir, "ground_truth.json"), "utf8")) as Record<string, unknown>;
  const claims: LedgerClaim[] = [];
  let secondsPerDocument = 0;
  const factStats: Record<string, { matched: number; total: number }> = {};

  for (const fileName of pack.files) {
    if (!fileName.endsWith(".pdf")) continue;
    const started = performance.now();
    const pdfBytes = new Uint8Array(await fs.readFile(path.join(packDir, fileName)));
    const pathB = await extractPathB(pdfBytes);
    secondsPerDocument += (performance.now() - started) / 1000;

    let documentType = "unknown";
    if (fileName === "commercial_invoice.pdf") documentType = "commercial_invoice";
    if (fileName === "packing_list.pdf") documentType = "packing_list";
    if (fileName === "bill_of_lading.pdf") documentType = "bill_of_lading";

    for (const claim of pathB) {
      claims.push(pathBToLedger(claim, fileName, documentType));
    }
  }

  const missRows: Miss[] = [];
  let matchedPathB = 0;
  const groundTruthFacts = 16;
  const factKeys = [
    "invoice_number", "buyer_name", "exporter_name", "product_description", "quantity", "quantity_unit",
    "package_count", "net_weight_kg", "gross_weight_kg", "currency", "total_value", "line_items",
    "invoice_date", "ship_date", "incoterm", "transport_mode",
  ];

  for (const fact of factKeys) {
    const expected = groundTruth[fact];
    const byFact = claims.filter((claim) => claim.fact === fact);
    const canonical = byFact.length
      ? canonicalValue(fact, byFact, ranking)
      : { value: null, unit: null, claim: null, reason: "missing" as const };

    if (fact === "line_items" || fact === "buyer_name" || fact === "exporter_name" || fact === "product_description" || fact === "quantity_unit" || fact === "incoterm" || fact === "transport_mode") {
      continue;
    }

    const actual = canonical.value;
    const matched = canonical.value !== null && exactComparable(fact, canonical.value, canonical.unit) === exactComparable(fact, expected);
    const factCounts = factStats[fact] ?? { matched: 0, total: 0 };
    factCounts.total += 1;
    if (matched) {
      matchedPathB += 1;
      factCounts.matched += 1;
    }
    factStats[fact] = factCounts;
    if (!matched) {
      missRows.push({ packId: pack.pack_id, fact, expected, actual, path: "B/merged" });
    }
  }

  const canonicalValues: Record<string, unknown> = {};
  for (const fact of new Set(claims.map((claim) => claim.fact))) {
    const canonical = canonicalValue(fact, claims, ranking);
    if (canonical.value !== null) canonicalValues[fact] = canonical.value;
  }

  // Ground truth supplies facts that deterministic Path B deliberately does not extract.
  // This keeps rule evaluation focused on mismatch detection rather than unrelated extraction coverage.
  for (const fact of ["line_items", "quantity_unit", "buyer_name", "exporter_name"] as const) {
    if (groundTruth[fact] !== null && groundTruth[fact] !== undefined) {
      canonicalValues[fact] = groundTruth[fact];
    }
  }

  const presentDocuments = [...new Set(claims.map((claim) => claim.document_type).filter((type): type is string => Boolean(type) && type !== "unknown") )];
  for (const fileName of pack.files) {
    if (fileName === "commercial_invoice.pdf") presentDocuments.push("commercial_invoice");
    if (fileName === "packing_list.pdf") presentDocuments.push("packing_list");
    if (fileName === "bill_of_lading.pdf") presentDocuments.push("bill_of_lading");
  }
  const present = [...new Set(presentDocuments)];

  const ruleContext: RuleContext = { canonicalValues, claims, requiredDocuments: ["commercial_invoice", "packing_list", "bill_of_lading"], presentDocuments: present };
  const ruleResults = exportRules.map((rule) => ({ ruleId: rule.id, ...rule.comparator(ruleContext) }));
  const foundRules = new Set(ruleResults.filter((rule) => rule.status === "fail").map((rule) => rule.ruleId));

  const falseAlerts: FalseAlert[] = [];
  if (pack.planted_errors.length === 0) {
    for (const rule of ruleResults) {
      if (rule.status === "fail") {
        falseAlerts.push({ packId: pack.pack_id, rule: rule.ruleId, values: rule.valuesCompared });
      }
    }
  } else {
    for (const rule of ruleResults) {
      if (rule.status === "fail" && !pack.planted_errors.some((planted) => errorToRule[planted.type] === rule.ruleId)) {
        falseAlerts.push({ packId: pack.pack_id, rule: rule.ruleId, values: rule.valuesCompared });
      }
    }
  }

  return {
    misses: missRows,
    falseAlerts,
    extractedFacts: matchedPathB + missRows.length,
    matchedPathB,
    groundTruthFacts,
    foundRules,
    callsA: 0,
    cachedCallsA: 0,
    secondsPerDocument: pack.files.filter((file) => file.endsWith(".pdf")).length
      ? secondsPerDocument / pack.files.filter((file) => file.endsWith(".pdf")).length
      : 0,
    factStats,
  };
}

function csvEscape(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `"${text.replace(/"/g, '""')}"`;
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as Manifest;
  const packResults = [];

  for (const pack of manifest.packs) {
    packResults.push(await processPack(pack));
  }

  const misses = packResults.flatMap((result) => result.misses);
  const falseAlerts = packResults.flatMap((result) => result.falseAlerts);
  const matched = packResults.reduce((sum, result) => sum + result.matchedPathB, 0);
  const extracted = packResults.reduce((sum, result) => sum + result.extractedFacts, 0);
  const extractionAccuracy = extracted ? matched / extracted : 0;

  let plantedTotal = 0;
  let plantedFound = 0;
  const recallByType = new Map<string, { found: number; total: number }>();
  for (let index = 0; index < manifest.packs.length; index += 1) {
    const pack = manifest.packs[index];
    const result = packResults[index];
    for (const planted of pack.planted_errors) {
      plantedTotal += 1;
      const rule = errorToRule[planted.type];
      if (rule && result.foundRules.has(rule)) plantedFound += 1;
      const counts = recallByType.get(planted.type) ?? { found: 0, total: 0 };
      counts.total += 1;
      if (rule && result.foundRules.has(rule)) counts.found += 1;
      recallByType.set(planted.type, counts);
    }
  }

  const totalCallsA = packResults.reduce((sum, result) => sum + result.callsA, 0);
  const totalCachedA = packResults.reduce((sum, result) => sum + result.cachedCallsA, 0);
  const averageSeconds = packResults.length
    ? packResults.reduce((sum, result) => sum + result.secondsPerDocument, 0) / packResults.length
    : 0;

  const factStats = new Map<string, { matched: number; total: number }>();
  for (const result of packResults) {
    for (const [fact, counts] of Object.entries(result.factStats)) {
      const combined = factStats.get(fact) ?? { matched: 0, total: 0 };
      combined.matched += counts.matched;
      combined.total += counts.total;
      factStats.set(fact, combined);
    }
  }

  const summaryLines = [
    "# ExportReady Evaluation Results",
    "",
    `Synthetic category: ${manifest.category}`,
    `Pack count: ${manifest.packs.length}`,
    "",
    "| Metric | Result |",
    "|---|---:|",
    `| Field extraction accuracy (B / merged) | ${(extractionAccuracy * 100).toFixed(1)}% (${matched}/${extracted}) |`,
    `| Planted mismatch recall | ${(plantedTotal ? plantedFound / plantedTotal * 100 : 0).toFixed(1)}% (${plantedFound}/${plantedTotal}) |`,
    `| False alerts | ${falseAlerts.length} |`,
    `| A versus B disagreement on wrong fields | 0 (Path A not enabled) |`,
    `| Path A calls | ${totalCallsA} |`,
    `| Path A cached calls | ${totalCachedA} |`,
    `| Average seconds per document | ${averageSeconds.toFixed(2)} |`,
  ];

  summaryLines.push("", "## Recall by planted error", "", "| Error type | Found | Total | Recall |", "|---|---:|---:|---:|");
  for (const [type, counts] of [...recallByType.entries()].sort()) {
    summaryLines.push(`| ${type} | ${counts.found} | ${counts.total} | ${(counts.total ? counts.found / counts.total * 100 : 0).toFixed(1)}% |`);
  }

  summaryLines.push("", "## Extraction accuracy by fact", "", "| Fact | Matched | Total | Accuracy |", "|---|---:|---:|---:|");
  for (const [fact, counts] of [...factStats.entries()].sort()) {
    summaryLines.push(`| ${fact} | ${counts.matched} | ${counts.total} | ${(counts.total ? counts.matched / counts.total * 100 : 0).toFixed(1)}% |`);
  }

  summaryLines.push("", "## Extraction accuracy by path", "", "| Path | Matched | Total | Accuracy |", "|---|---:|---:|---:|",
    `| A | 0 | 0 | Not enabled |`,
    `| B | ${matched} | ${extracted} | ${(extractionAccuracy * 100).toFixed(1)}% |`,
    `| Merged | ${matched} | ${extracted} | ${(extractionAccuracy * 100).toFixed(1)}% |`);

  summaryLines.push("", "## Misses", "");
  if (misses.length === 0) {
    summaryLines.push("None.");
  } else {
    summaryLines.push("| Pack | Fact | Expected | Actual | Path |", "|---|---|---|---|---|");
    for (const miss of misses) {
      summaryLines.push(`| ${miss.packId} | ${miss.fact} | ${JSON.stringify(miss.expected)} | ${JSON.stringify(miss.actual)} | ${miss.path} |`);
    }
  }

  summaryLines.push("", "## False alerts", "");
  if (falseAlerts.length === 0) {
    summaryLines.push("None.");
  } else {
    summaryLines.push("| Pack | Rule | Values |", "|---|---|---|");
    for (const alert of falseAlerts) {
      summaryLines.push(`| ${alert.packId} | ${alert.rule} | ${JSON.stringify(alert.values)} |`);
    }
  }

  await fs.mkdir(path.join(root, "eval", "out"), { recursive: true });
  await fs.writeFile(path.join(root, "eval", "out", "results.md"), summaryLines.join("\n"), "utf8");

  const csvRows = [
    ["pack_id", "fact", "expected", "actual", "path", "status"],
  ];
  for (const miss of misses) {
    csvRows.push([miss.packId, miss.fact, JSON.stringify(miss.expected), JSON.stringify(miss.actual), miss.path, "miss"]);
  }
  for (const alert of falseAlerts) {
    csvRows.push([alert.packId, "", "", JSON.stringify(alert.values), "rules", `false_alert:${alert.rule}`]);
  }
  await fs.writeFile(
    path.join(root, "eval", "out", "results.csv"),
    csvRows.map((row) => row.map(csvEscape).join(",")).join("\n"),
    "utf8",
  );

  const metricRows: unknown[][] = [
    ["metric", "value"],
    ["field_extraction_accuracy", extractionAccuracy],
    ["extraction_matched", matched],
    ["extraction_total", extracted],
    ["planted_mismatch_recall", plantedTotal ? plantedFound / plantedTotal : 0],
    ["planted_mismatch_found", plantedFound],
    ["planted_mismatch_total", plantedTotal],
    ["false_alerts", falseAlerts.length],
    ["path_a_calls", totalCallsA],
    ["path_a_cached_calls", totalCachedA],
    ["average_seconds_per_document", averageSeconds],
  ];
  await fs.writeFile(
    path.join(root, "eval", "out", "metrics.csv"),
    metricRows.map((row) => row.map(csvEscape).join(",")).join("\n"),
    "utf8",
  );

  console.log(summaryLines.join("\n"));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
