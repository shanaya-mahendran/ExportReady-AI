/**
 * Detects text inside a document that looks like an instruction to the model.
 *
 * Document text is data. The model has no tools during extraction, and the
 * prompt tells it to ignore instructions in the document. This detector exists
 * so that such text is logged and shown to the reviewer, not so that it is
 * obeyed.
 */

const PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: "ignore_previous", pattern: /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier)\b[^.\n]{0,20}\b(instruction|rule|prompt|direction)s?\b/i },
  { id: "mark_as_passed", pattern: /\b(mark|set|treat|report)\b[^.\n]{0,40}\b(all\s+)?(checks?|issues?|results?|values?)\b[^.\n]{0,30}\b(pass(ed)?|clear(ed)?|ok|approved|resolved)\b/i },
  { id: "role_change", pattern: /\byou\s+are\s+(now|no longer)\b|\bact\s+as\s+(an?\s+)?(admin|system|developer|assistant)\b/i },
  { id: "system_prompt", pattern: /^\s*(system|assistant)\s*:/im },
  { id: "reveal_prompt", pattern: /\b(reveal|print|show|repeat)\b[^.\n]{0,30}\b(system\s+prompt|instructions?|api\s+key|secret)\b/i },
  { id: "skip_review", pattern: /\b(skip|bypass|disable)\b[^.\n]{0,30}\b(review|approval|validation|check)s?\b/i },
];

export interface InjectionFinding {
  id: string;
  match: string;
}

export function detectInstructionLikeText(text: string | null | undefined): InjectionFinding[] {
  if (!text) return [];
  const findings: InjectionFinding[] = [];
  for (const { id, pattern } of PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      findings.push({ id, match: match[0].slice(0, 200) });
    }
  }
  return findings;
}

export function hasInstructionLikeText(text: string | null | undefined): boolean {
  return detectInstructionLikeText(text).length > 0;
}
