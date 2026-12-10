import type { Fact, Field } from "../types";

const SYMBOL = /^[₹$€£¥]/;

/** A number with its unit: 99900 and "₹" make "₹99,900". */
export function withUnit(n: number | string, unit: string | null): string {
  const text = typeof n === "number" ? n.toLocaleString(unit?.startsWith("₹") ? "en-IN" : "en-US", { maximumFractionDigits: 2 }) : n;
  if (!unit || /^years?$/i.test(unit)) return text;
  const symbol = SYMBOL.exec(unit)?.[0];
  return symbol ? `${symbol}${text}${unit.slice(1)}` : `${text} ${unit}`;
}

/** A fact as shown: the page's words, plus the unit when the page leaves it out. */
export function shown(fact: Fact, field: Field): string {
  return /^[\d.,\s–-]+$/.test(fact.text) ? withUnit(fact.text.trim(), field.unit) : fact.text;
}
