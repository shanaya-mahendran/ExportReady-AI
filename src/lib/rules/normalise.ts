export function normaliseRef(input: unknown): string {
  if (input === null || input === undefined) return "";
  return String(input)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

export function parseQuantity(value: unknown, unit?: string | null): { value: number; unit: string | null } | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number"
    ? value
    : Number(String(value).replace(/,/g, "").trim().match(/[-+]?[0-9]+(?:\.[0-9]+)?/)?.[0] ?? "NaN");
  if (!Number.isFinite(num)) return null;
  return { value: num, unit: unit?.trim().toLowerCase() || null };
}

export function parseWeight(value: unknown, unit?: string | null): { kg: number; originalUnit: string | null } | null {
  const parsed = parseQuantity(value, unit);
  if (!parsed) return null;
  const u = (parsed.unit ?? "kg").toLowerCase();
  const lbAliases = new Set(["lb", "lbs", "pound", "pounds"]);
  const mtAliases = new Set(["mt", "tonne", "tonnes"]);
  if (lbAliases.has(u)) return { kg: parsed.value * 0.45359237, originalUnit: parsed.unit };
  if (mtAliases.has(u)) return { kg: parsed.value * 1000, originalUnit: parsed.unit };
  return { kg: parsed.value, originalUnit: parsed.unit };
}

export function parseDate(input: unknown): { iso: string | null; ambiguous: boolean } {
  if (input === null || input === undefined) return { iso: null, ambiguous: false };
  const s = String(input).trim();
  if (!s) return { iso: null, ambiguous: false };

  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;
  let ambiguous = false;

  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    [, year, month, day] = [0, Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else {
    const slash = s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
    if (slash) {
      const a = Number(slash[1]);
      const b = Number(slash[2]);
      year = Number(slash[3]);
      if (a > 12) { day = a; month = b; }
      else if (b > 12) { day = b; month = a; }
      else { day = a; month = b; ambiguous = true; }
    } else {
      const named = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
      if (named) {
        const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
        day = Number(named[1]);
        month = months.findIndex((m) => named[2].toLowerCase().startsWith(m)) + 1;
        year = Number(named[3]);
      }
    }
  }

  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
    return { iso: null, ambiguous: false };
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return { iso: null, ambiguous };
  }
  return { iso: date.toISOString().slice(0, 10), ambiguous };
}

const LEGAL_SUFFIX_RE = /\b(?:pvt\.?\s*ltd\.?|private\s+limited|ltd\.?|llc|inc\.?|gmbh|pty\.?\s*ltd\.?|trading\s+co\.?)\b/gi;

export function normaliseName(input: unknown): string {
  if (input === null || input === undefined) return "";
  return String(input)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LEGAL_SUFFIX_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function nameSimilarity(a: unknown, b: unknown): number {
  const na = normaliseName(a);
  const nb = normaliseName(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === na && na === nb) return 1;
  const tokensA = new Set(na.split(" ").filter(Boolean));
  const tokensB = new Set(nb.split(" ").filter(Boolean));
  let overlap = 0;
  for (const token of tokensA) if (tokensB.has(token)) overlap += 1;
  return (2 * overlap) / (tokensA.size + tokensB.size);
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const SCALE_WORDS: Record<string, number> = { hundred: 100, thousand: 1000, million: 1000000 };

/**
 * Reads an amount written in words, for example
 * "One thousand two hundred and fifty US Dollars only".
 * Returns null when the text is not a number in words.
 */
export function parseAmountWords(input: unknown): number | null {
  if (input === null || input === undefined) return null;
  const tokens = String(input)
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token && token !== "and" && token !== "only" && token !== "cents" && token !== "cent");

  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let sawNumberWord = false;

  for (const token of tokens) {
    if (token in NUMBER_WORDS) {
      current += NUMBER_WORDS[token];
      sawNumberWord = true;
      continue;
    }
    if (token in SCALE_WORDS) {
      const scale = SCALE_WORDS[token];
      sawNumberWord = true;
      if (scale === 100) {
        current = (current || 1) * 100;
      } else {
        total += (current || 1) * scale;
        current = 0;
      }
      continue;
    }
    // A word that is not a number word ends the amount (for example a currency name).
    if (sawNumberWord) break;
  }

  if (!sawNumberWord) return null;
  return total + current;
}

export function parseMoney(value: unknown, unit?: string | null): { currency: string | null; amount: number } | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value)
      ? { currency: unit?.trim().toUpperCase() || null, amount: value }
      : null;
  }
  const s = String(value).trim();
  const match = s.match(/(?:([A-Z]{3})\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)(?:\s*([A-Z]{3}))?/i);
  if (!match) return null;
  const amount = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return null;
  const currency = (match[1] || match[3] || unit || "").trim().toUpperCase() || null;
  return { currency, amount };
}
