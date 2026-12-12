import type { Fact, Field } from "../types";

const SYMBOL = /^[₹$€£¥]/;

/** A number with its unit: 99900 and "₹" make "₹99,900". */
export function withUnit(n: number | string, unit: string | null): string {
  const text = typeof n === "number" ? n.toLocaleString(unit?.startsWith("₹") ? "en-IN" : "en-US", { maximumFractionDigits: 2 }) : n;
  if (!unit || /^years?$/i.test(unit)) return text;
  const symbol = SYMBOL.exec(unit)?.[0];
  return symbol ? `${symbol}${text}${unit.slice(1)}` : `${text} ${unit}`;
}

/** Past this, a number's words ("6.3″ Super Retina XDR display") crowd a column; the number says it. */
const WORDY = 16;

/**
 * A fact as shown: the page's words, plus the unit when the page leaves it out.
 * A number that comes wrapped in many words shows as the number and its unit;
 * the page's words are still a hover away.
 */
export function shown(fact: Fact, field: Field): string {
  if (/^[\d.,\s–-]+$/.test(fact.text)) return withUnit(fact.text.trim(), field.unit);
  if (field.kind === "number" && fact.num !== null && fact.text.length > WORDY) return withUnit(fact.num, field.unit);
  return fact.text;
}
