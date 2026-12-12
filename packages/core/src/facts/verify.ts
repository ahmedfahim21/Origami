import type { Block, Fact } from "../types";

/**
 * Check that a page really says what the model claims it says. Anything that
 * fails is kept but marked unconfirmed: shown muted, never ranked or totalled.
 */

/** Multipliers people write after a number, Indian and Western. */
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, m: 1e6, mn: 1e6, million: 1e6, cr: 1e7, crore: 1e7, crores: 1e7, bn: 1e9, billion: 1e9 };

/** Unit changes a model may make when turning text into the field's unit. */
const units = [
  { pattern: /(?:\d|\s)(?:hours?|hrs?|h)\b/i, family: "time", factor: 60 },
  { pattern: /(?:\d|\s)(?:minutes?|mins?)\b/i, family: "time", factor: 1 },
  { pattern: /(?:\d|\s)(?:seconds?|secs?)\b/i, family: "time", factor: 1 / 60 },
  { pattern: /(?:\d|\s)(?:days?)\b/i, family: "time", factor: 1440 },
  { pattern: /(?:\d|\s)tb\b/i, family: "storage", factor: 1024 },
  { pattern: /(?:\d|\s)gb\b/i, family: "storage", factor: 1 },
  { pattern: /(?:\d|\s)mb\b/i, family: "storage", factor: 1 / 1024 },
  { pattern: /(?:\d|\s)(?:kg|kilograms?)\b/i, family: "mass", factor: 1000 },
  { pattern: /(?:\d|\s)(?:g|grams?)\b/i, family: "mass", factor: 1 },
  { pattern: /(?:\d|\s)km\b/i, family: "length", factor: 100000 },
  { pattern: /(?:\d|\s)cm\b/i, family: "length", factor: 1 },
  { pattern: /(?:\d|\s)mm\b/i, family: "length", factor: 0.1 },
  { pattern: /(?:\d|\s)(?:inches|inch|in)\b/i, family: "length", factor: 2.54 },
];
function currency(s: string) {
  if (/₹|\b(?:rs|inr)\b/i.test(s)) return "INR";
  if (/\$|\busd\b/i.test(s)) return "USD";
  if (/€|\beur\b/i.test(s)) return "EUR";
  if (/£|\bgbp\b/i.test(s)) return "GBP";
}

export function normalise(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every number in the text, scaled where a multiplier follows: "₹1.29 lakh" → 129000. */
export function numbersIn(s: string): number[] {
  return [...normalise(s).matchAll(/(\d+(?:\.\d+)?)(?:\s*(k|thousand|lakhs?|lac|mn?|million|cr|crores?|bn|billion)\b)?/g)].map(
    ([, digits, scale]) => Number(digits) * (scale ? (SCALE[scale] ?? 1) : 1),
  );
}

/** Whether `phrase` appears in `source` as whole words, so "1" isn't found inside "2017". */
function contains(source: string, phrase: string): boolean {
  const word = /[\p{L}\p{M}\p{N}]/u;
  for (let at = source.indexOf(phrase); at !== -1; at = source.indexOf(phrase, at + 1)) {
    const before = source[at - 1];
    const after = source[at + phrase.length];
    if (!(before && word.test(before) && word.test(phrase[0]!)) && !(after && word.test(after) && word.test(phrase.at(-1)!))) return true;
  }
  return false;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.005;

/** Words worth matching on: letters in any script, so Hindi pages are checked too. */
const words = (s: string) => normalise(s).match(/[\p{L}\p{M}]{3,}/gu) ?? [];

/** Whether `source` says `text`: verbatim, or reworded with every number intact. */
export function says(source: string, text: string): boolean {
  const claim = normalise(text);
  if (!claim) return false;
  const from = normalise(source);
  if (contains(from, claim)) return true;
  if (currency(text) && currency(source) !== currency(text)) return false;
  const available = numbersIn(source);
  const numbers = numbersIn(text);
  if (!numbers.every((n) => available.some((a) => Math.abs(a - n) <= Number.EPSILON * Math.max(1, n)))) return false;
  const wanted = words(text);
  if (wanted.length === 0) return numbers.length > 0;
  const have = new Set(words(source));
  return wanted.filter((w) => have.has(w)).length / wanted.length >= 0.75;
}

/** Whether `num` is a fair reading of `text`: one of its numbers, a unit conversion of one, or inside a stated range. */
export function numberFits(num: number, text: string, unit?: string | null): boolean {
  const found = numbersIn(text);
  const target = unit ? units.find(u => u.pattern.test(" " + unit)) : undefined;
  const source = units.find(u => u.pattern.test(text));
  if (currency(text) || (unit && currency(unit))) {
    if (unit && currency(text) && currency(unit) !== currency(text)) return false;
    return found.some(n => Math.abs(n - num) < 1e-6);
  }
  if (source && target && source.family !== target.family) return false;
  if (found.length === 1 && source && target) return close(num, found[0]! * source.factor / target.factor);
  if (found.some(n => Math.abs(num - n) < 1e-6)) return true;
  if (!unit && source && units.some(u => u.family === source.family && found.some(n => close(num, n * source.factor / u.factor)))) return true;
  return [...normalise(text).matchAll(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)/g)].some(([, low, high]) => num >= Number(low) && num <= Number(high));
}

export interface Claim {
  text: string;
  num: number | null;
  blocks: string[];
}

/** A claim checked against the tab's blocks. A wrong citation is repaired when another block says it. */
export function verifyClaim(claim: Claim, blocks: Block[], unit?: string | null): Fact {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const cited = [...new Set(claim.blocks)].map((id) => byId.get(id)).filter((b): b is Block => b !== undefined);
  let source: Block[] | null = cited.length > 0 && says(cited.map((b) => b.text).join(" "), claim.text) ? cited : null;
  // A bare number turns up by chance all over a page, so it has to be where it was cited.
  if (!source && words(claim.text).length > 0) {
    const other = blocks.find((b) => says(b.text, claim.text));
    if (other) source = [other];
  }
  const confirmed = source !== null;
  return {
    text: claim.text,
    num: confirmed && claim.num !== null && numberFits(claim.num, claim.text, unit) ? claim.num : null,
    blockIds: source ? source.map((b) => b.id) : [],
    quote: source ? source.map((block) => block.text).join(" ").slice(0, 5000) : null,
    confirmed,
  };
}
