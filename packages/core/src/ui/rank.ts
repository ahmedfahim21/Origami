import type { Field, Item } from "../types";

export interface Weighed {
  field: Field;
  /** 0 (ignore) to 5. */
  weight: number;
  /** A dealbreaker: the most it may be when lower is better, the least when higher is. */
  limit: number | null;
}

export interface Ranked {
  item: Item;
  /** 0 to 1. */
  score: number;
  /** Fields its page doesn't give, which count as average. */
  missing: Field[];
  /** Dealbreakers it fails. */
  ruledOut: Field[];
}

/** How good each value is against the others, 0 (worst) to 1 (best). */
function scale(field: Field, items: Item[]): (item: Item) => number | null {
  const nums = items.flatMap((i) => i.facts[field.key]?.num ?? []);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return (item) => {
    const n = item.facts[field.key]?.num;
    if (n == null) return null;
    if (max === min) return 0.5;
    const up = (n - min) / (max - min);
    return field.better === "lower" ? 1 - up : up;
  };
}

/** Best first. Items that fail a dealbreaker go last. */
export function rank(items: Item[], criteria: Weighed[]): Ranked[] {
  const scales = criteria.map((c) => scale(c.field, items));
  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  return items
    .map((item): Ranked => {
      const missing: Field[] = [];
      const ruledOut: Field[] = [];
      let points = 0;
      criteria.forEach(({ field, weight, limit }, n) => {
        const value = scales[n]!(item);
        if (value === null) missing.push(field);
        points += weight * (value ?? 0.5);
        const num = item.facts[field.key]?.num;
        if (limit !== null && num != null && (field.better === "lower" ? num > limit : num < limit)) ruledOut.push(field);
      });
      return { item, score: total ? points / total : 0, missing, ruledOut };
    })
    .sort((a, b) => Number(a.ruledOut.length > 0) - Number(b.ruledOut.length > 0) || b.score - a.score);
}
