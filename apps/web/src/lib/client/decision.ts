import type { AppData, Item } from "@origami/core";
import { z } from "zod/v4";

export const decisionKey = "origami:decision";
const schema = z.object({
  pin: z.string().nullable(),
  columns: z.array(z.object({ label: z.string(), entries: z.record(z.string(), z.string()) })),
});
export type Decision = z.infer<typeof schema>;
type Column = Decision["columns"][number];

export function readDecision(state: Record<string, unknown>): Decision {
  const raw = state[decisionKey];
  if (raw === undefined) return { pin: null, columns: [] };
  return schema.parse(raw);
}

export function initialWidgetItems(data: AppData, decision: Decision) {
  const pin = data.idea.kind === "decide" && data.items.find(item => item.id === decision.pin);
  return pin ? [pin.id] : data.items.map(item => item.id);
}

const normalize = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[-_\s]+/g, " ").trim();

export function fieldFor(data: AppData, label: string) {
  return data.idea.fields.find(f => [f.label, f.key].some(name => normalize(name) === normalize(label)));
}

// Only single, unambiguous comparison additions bypass generation. Leave layout,
// calculation and multi-part requests to the editor.
export function requestedColumn(data: AppData, request: string) {
  if (data.idea.kind !== "decide") return;
  const match = /^(?:please )?(?:add|include|show)\s+(?:an? )?(?:(?:comparison )?(column|field|criterion|metric) (?:for |called )?)?([\p{L}\p{N}][\p{L}\p{N} -]{0,46}?)(?: (?:as (?:a )?)?(column|field|criterion|metric))?[.!?]?$/iu.exec(request.trim());
  if (!match) return;
  const label = match[2]!.trim().replace(/\s+/g, " ");
  if (/\b(and|or|then|with|using|sort|filter|rank|chart|calculate|toggle|slider)\b/i.test(label)) return;
  if (match[1] || match[3] || fieldFor(data, label) ||
    /^(?:(?:daily|monthly|annual|total|travel|commute|walking|driving|delivery|waiting|flight|transit|charging|battery|screen|rental|maintenance|shipping|tuition|journey|return|one-way) )?(?:time|duration|distance|cost|price|rent|fees?|tax|weight|rating|warranty|range|mileage|capacity|salary|commute|battery life|availability|deposit|deadline|location)$/i.test(label)) return label;
}

export function addColumn(decision: Decision, label: string): Decision {
  if (decision.columns.some(column => normalize(column.label) === normalize(label))) throw new Error("That column is already visible.");
  return { ...decision, columns: [...decision.columns, { label, entries: {} }] };
}

export function removeColumn(decision: Decision, label: string): Decision {
  return { ...decision, columns: decision.columns.filter(column => column.label !== label) };
}

export function enterValue(decision: Decision, label: string, id: string, text: string): Decision {
  return { ...decision, columns: decision.columns.map(column => {
    if (column.label !== label) return column;
    const entries = { ...column.entries };
    if (text.trim()) entries[id] = text.trim();
    else delete entries[id];
    return { ...column, entries };
  }) };
}

export function columnValue(data: AppData, row: Item, column: Column) {
  const field = fieldFor(data, column.label);
  const fact = field && row.facts[field.key];
  if (field && fact?.confirmed && !fact.alternatives?.length) return { source: field.key, text: fact.text };
  const entry = Object.hasOwn(column.entries, row.id) ? column.entries[row.id] : undefined;
  return { source: null, text: entry || "Unknown" };
}
