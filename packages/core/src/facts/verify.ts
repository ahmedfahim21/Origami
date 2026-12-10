import type { Block, Fact } from "../types";

/**
 * Check that a page really says what the model claims it says. Anything that
 * fails is kept but marked unconfirmed: shown muted, never ranked or totalled.
 */

/** Multipliers people write after a number, Indian and Western. */
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, m: 1e6, mn: 1e6, million: 1e6, cr: 1e7, crore: 1e7, crores: 1e7, bn: 1e9, billion: 1e9 };

/** Unit changes a model may make when turning text into the field's unit. */
const CONVERSIONS = [1, 1000, 1024, 60, 24, 12, 100, 2.54, 10];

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

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 0.005;

/** Words worth matching on: letters in any script, so Hindi pages are checked too. */
const words = (s: string) => normalise(s).match(/[\p{L}\p{M}]{3,}/gu) ?? [];

/** Whether `source` says `text`: verbatim, or reworded with every number intact. */
export function says(source: string, text: string): boolean {
  const claim = normalise(text);
  if (!claim) return false;
  const from = normalise(source);
  if (from.includes(claim)) return true;
  const available = numbersIn(source);
  const numbers = numbersIn(text);
  if (!numbers.every((n) => available.some((a) => close(a, n)))) return false;
  const wanted = words(text);
  if (wanted.length === 0) return numbers.length > 0;
  const have = new Set(words(source));
  return wanted.filter((w) => have.has(w)).length / wanted.length >= 0.75;
}

/** Whether `num` is a fair reading of `text`: one of its numbers, a unit conversion of one, or inside its range. */
export function numberFits(num: number, text: string): boolean {
  const found = numbersIn(text);
  if (found.some((n) => CONVERSIONS.some((c) => close(num, n * c) || close(num, n / c)))) return true;
  return found.length >= 2 && num >= Math.min(...found) && num <= Math.max(...found);
}

export interface Claim {
  text: string;
  num: number | null;
  blocks: string[];
}

/** A claim checked against the tab's blocks. A wrong citation is repaired when another block says it. */
export function verifyClaim(claim: Claim, blocks: Block[]): Fact {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const cited = claim.blocks.map((id) => byId.get(id)).filter((b): b is Block => b !== undefined);
  let source: Block[] | null = cited.length > 0 && says(cited.map((b) => b.text).join(" "), claim.text) ? cited : null;
  if (!source) {
    const other = blocks.find((b) => says(b.text, claim.text));
    if (other) source = [other];
  }
  const confirmed = source !== null;
  return {
    text: claim.text,
    num: confirmed && claim.num !== null && numberFits(claim.num, claim.text) ? claim.num : null,
    blockIds: source ? source.map((b) => b.id) : [],
    confirmed,
  };
}
