import type { Field, Item } from "../types";
import { withUnit } from "./format";

/**
 * The app's shared filters: what the user has narrowed the items to. One state
 * for the whole app, so a Filters part narrows every collection in it. Plain
 * functions, so ranking, tables and finders all agree on what passes.
 */
export interface FilterState {
  /** Keep items whose number is inside, by field key. */
  ranges: Record<string, [number, number]>;
  /** Keep items whose value is one of these, by field key. An empty list keeps everything. */
  picks: Record<string, string[]>;
}

export const NO_FILTERS: FilterState = { ranges: {}, picks: {} };

/** Short text values worth choosing between: 2 to 8 different ones, each a few words. Null when the field isn't like that. */
export function choicesOf(field: Field, items: Item[]): string[] | null {
  if (field.kind !== "text") return null;
  const values = items.flatMap((i) => i.facts[field.key]?.text.trim() ?? []);
  const distinct = [...new Set(values)];
  if (values.length < 2 || distinct.length < 2 || distinct.length > 8 || distinct.some((v) => v.length > 32)) return null;
  return distinct.sort((a, b) => a.localeCompare(b));
}

/** The lowest and highest number among the items. Null when there aren't two different ones. */
export function spanOf(field: Field, items: Item[]): [number, number] | null {
  if (field.kind !== "number") return null;
  const nums = items.flatMap((i) => i.facts[field.key]?.num ?? []);
  if (nums.length < 2) return null;
  const [lo, hi] = [Math.min(...nums), Math.max(...nums)];
  return lo < hi ? [lo, hi] : null;
}

/** Whether a field can narrow these items at all. */
export function canFilter(field: Field, items: Item[]): boolean {
  return spanOf(field, items) !== null || choicesOf(field, items) !== null;
}

export function passes(item: Item, state: FilterState): boolean {
  for (const [key, [lo, hi]] of Object.entries(state.ranges)) {
    const num = item.facts[key]?.num;
    if (num == null || num < lo || num > hi) return false;
  }
  for (const [key, allowed] of Object.entries(state.picks)) {
    if (allowed.length && !allowed.includes(item.facts[key]?.text.trim() ?? "")) return false;
  }
  return true;
}

export function isActive(state: FilterState): boolean {
  return Object.keys(state.ranges).length > 0 || Object.values(state.picks).some((p) => p.length > 0);
}

export interface Answer {
  label: string;
  keeps: (item: Item) => boolean;
}

/**
 * The answers to "which <field>?", drawn from the items' own values: a few
 * ranges for a number, the values themselves for short text. Answers that
 * would keep nothing are left out.
 */
export function answersFor(field: Field, items: Item[]): Answer[] {
  const choices = choicesOf(field, items);
  if (choices) return choices.map((c) => ({ label: c, keeps: (i) => i.facts[field.key]?.text.trim() === c }));
  if (field.kind !== "number") return [];
  const nums = [...new Set(items.flatMap((i) => i.facts[field.key]?.num ?? []))].sort((a, b) => a - b);
  if (nums.length < 2) return [];
  const num = (i: Item) => i.facts[field.key]?.num;
  const say = (n: number) => withUnit(n, field.unit);
  if (nums.length <= 3) return nums.map((n) => ({ label: say(n), keeps: (i) => num(i) === n }));
  const low = nums[Math.ceil(nums.length / 3) - 1]!;
  const high = nums[Math.ceil((2 * nums.length) / 3) - 1]!;
  const answers: Answer[] = [
    { label: `Up to ${say(low)}`, keeps: (i) => num(i) != null && num(i)! <= low },
    { label: `${say(low)} to ${say(high)}`, keeps: (i) => num(i) != null && num(i)! > low && num(i)! <= high },
    { label: `Over ${say(high)}`, keeps: (i) => num(i) != null && num(i)! > high },
  ];
  return answers.filter((a) => items.some(a.keeps));
}
