import { createParser, type ElementNode, isElementNode } from "@openuidev/lang-core";

import { numbersIn } from "../facts/verify";
import type { AppData, Field, Item } from "../types";
import { canFilter } from "../ui/filters";
import { appCore } from "./specs";

/**
 * Whether a generated app is whole and refers only to things that exist. Each
 * problem is worded for the model, which gets one chance to fix them.
 */

const parser = createParser(appCore.toJSONSchema());

/** {i1.price} is a value; {i1} is the item's name. */
const TOKEN = /\{(\w+)(?:\.(\w+))?\}/g;

/** Text a person reads that could smuggle in a made-up number. Quiz options are meant to be wrong, so they're left out. */
const PROSE: Record<string, string[]> = {
  Take: ["text"],
  Check: ["text"],
  Stop: ["note"],
  Moment: ["when", "what"],
  Card: ["front", "back"],
  Mcq: ["question", "explanation"],
  Tile: ["note"],
  Tip: ["title", "text"],
  ProsCons: ["pros", "cons"],
  Tab: ["label"],
  Link: ["label"],
  Board: ["columns"],
};

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function rankable(field: Field, items: Item[]): boolean {
  return field.kind === "number" && field.better !== null && items.filter((i) => i.facts[field.key]?.num != null).length >= 2;
}

/** A budget adds money, not kilometres. */
export function isMoney(field: Field): boolean {
  return field.kind === "number" && /[₹$€£¥]|\b(rs|inr|usd|eur|gbp|rupees?|dollars?|euros?)\b/i.test(field.unit ?? "");
}

/** Numbers the facts support. Small ones ("3 days", "top 2") are always fine. */
function supported(n: number, known: number[]): boolean {
  return n < 13 || known.some((k) => Math.abs(k - n) <= Math.abs(k) * 0.005);
}

export function checkApp(program: string, data: AppData): string[] {
  const result = parser.parse(program);
  const problems: string[] = [];
  if (!result.root) return ["There is no root. The first statement must be root = App(...)."];
  if (result.root.typeName !== "App") return [`root must be App, not ${result.root.typeName}.`];
  if (result.meta.incomplete) problems.push("The program stops part-way through.");
  for (const ref of result.meta.unresolved) problems.push(`${ref} is used but never defined. Item ids and field keys must be quoted strings.`);
  for (const name of result.meta.orphaned) problems.push(`${name} is defined but nothing uses it. Add it to its parent or delete it.`);
  for (const err of result.meta.errors) problems.push(`${err.component ?? "A component"}: ${err.message}`);

  const items = new Map(data.items.map((i) => [i.id, i]));
  const fields = new Map(data.idea.fields.map((f) => [f.key, f]));
  const known = data.items.flatMap((i) => [i.name, ...Object.values(i.facts).map((f) => f.text)]).flatMap(numbersIn);

  const needItem = (where: string, id: unknown) => {
    if (typeof id !== "string" || !items.has(id)) problems.push(`${where}: there is no item "${String(id)}".`);
  };
  const needField = (where: string, key: unknown): Field | undefined => {
    const field = typeof key === "string" ? fields.get(key) : undefined;
    if (!field) problems.push(`${where}: there is no field "${String(key)}".`);
    return field;
  };

  const visit = (node: ElementNode) => {
    const p = node.props;
    const where = node.statementId ? `${node.statementId} (${node.typeName})` : node.typeName;
    for (const id of strings(p.items)) needItem(where, id);
    if ("item" in p) needItem(where, p.item);

    for (const key of PROSE[node.typeName] ?? []) {
      for (const text of typeof p[key] === "string" ? [p[key]] : strings(p[key])) {
      for (const [, id, field] of text.matchAll(TOKEN)) {
        if (field === undefined) needItem(where, id);
        else if (!items.get(id!)?.facts[field]) problems.push(`${where}: {${id}.${field}} is not a known value.`);
      }
      // A token already shows its unit: "{i1.battery} hours" reads "18 hours hours".
      for (const [, , key, word] of text.matchAll(/\{(\w+)\.(\w+)\}\s+([A-Za-z]+)/g)) {
        const unit = fields.get(key!)?.unit?.toLowerCase().replace(/[^a-z]/g, "");
        const w = word!.toLowerCase();
        if (unit && unit.length > 1 && (unit.startsWith(w) || w.startsWith(unit))) problems.push(`${where}: the value {…${key}} already shows "${fields.get(key!)!.unit}". Remove the "${word}" after it.`);
      }
      for (const n of numbersIn(text.replace(TOKEN, " "))) {
        if (!supported(n, known)) problems.push(`${where}: the number ${n} is not in the facts. Use a {item.field} token or leave it out.`);
      }
      }
    }

    switch (node.typeName) {
      case "Ranker": {
        if (data.idea.kind !== "decide") {
          problems.push(`${where}: rankings are only for choosing between things. Remove it.`);
          break;
        }
        const ranked = strings(p.items).flatMap((id) => items.get(id) ?? []);
        if (ranked.length < 2) problems.push(`${where}: a ranking needs 2 or more items.`);
        const criteria = (Array.isArray(p.criteria) ? p.criteria : []).filter(isElementNode);
        if (criteria.length === 0) problems.push(`${where}: a ranking needs at least one Criterion.`);
        for (const c of criteria) {
          const field = needField(where, c.props.field);
          if (field && !rankable(field, ranked)) problems.push(`${where}: "${field.key}" can't be ranked; it needs numbers and a better direction. Remove that Criterion.`);
        }
        break;
      }
      case "CompareTable":
      case "Stats":
        for (const key of strings(p.fields)) needField(where, key);
        if (node.typeName === "Stats") needItem(where, p.item);
        break;
      case "Gallery": {
        for (const key of strings(p.fields)) needField(where, key);
        const tiles = (Array.isArray(p.tiles) ? p.tiles : []).filter(isElementNode);
        const pictured = tiles.filter((t) => items.get(String(t.props.item))?.image).length;
        if (tiles.length < 2) problems.push(`${where}: a gallery needs 2 or more tiles.`);
        else if (pictured * 2 < tiles.length) problems.push(`${where}: most of these items have no picture. Use a CompareTable or Tips instead.`);
        break;
      }
      case "Map":
        if (strings(p.items).length === 0) problems.push(`${where}: a map needs places.`);
        break;
      case "BarChart": {
        const field = needField(where, p.field);
        if (field && (field.kind !== "number" || strings(p.items).filter((id) => items.get(id)?.facts[field.key]?.num != null).length < 2)) {
          problems.push(`${where}: "${field.key}" needs numbers for 2 or more of these items. Remove the chart.`);
        }
        break;
      }
      case "List": {
        const field = needField(where, p.field);
        if (field && !items.get(String(p.item))?.facts[field.key]) problems.push(`${where}: ${String(p.item)} has no "${field.key}". Remove the list.`);
        break;
      }
      case "Filters":
      case "Finder": {
        const pool = strings(p.items).flatMap((id) => items.get(id) ?? []);
        if (pool.length < 3) problems.push(`${where}: needs 3 or more items to narrow.`);
        const keys = strings(p.fields);
        if (keys.length === 0) problems.push(`${where}: give 1 to 4 fields to narrow by.`);
        for (const key of keys) {
          const field = needField(where, key);
          if (field && !canFilter(field, pool)) problems.push(`${where}: "${field.key}" can't narrow these items. Use only fields marked [can filter].`);
        }
        break;
      }
      case "Scatter": {
        const [x, y] = [needField(where, p.x), needField(where, p.y)];
        if (x && y) {
          if (x.key === y.key) problems.push(`${where}: x and y must be different fields.`);
          const both = strings(p.items).filter((id) => items.get(id)?.facts[x.key]?.num != null && items.get(id)?.facts[y.key]?.num != null);
          if (x.kind !== "number" || y.kind !== "number" || both.length < 3) problems.push(`${where}: needs two number fields that 3 or more of these items have. Remove the plot.`);
        }
        break;
      }
      case "Graph": {
        const links = (Array.isArray(p.links) ? p.links : []).filter(isElementNode);
        if (links.length < 2) problems.push(`${where}: a graph needs 2 or more Links.`);
        break;
      }
      case "Link":
        needItem(where, p.from);
        needItem(where, p.to);
        if (p.from === p.to) problems.push(`${where}: an item can't link to itself.`);
        break;
      case "Board": {
        const columns = strings(p.columns);
        if (columns.length < 2 || columns.length > 5) problems.push(`${where}: a board needs 2 to 5 columns.`);
        if (strings(p.items).length < 2) problems.push(`${where}: a board needs 2 or more items.`);
        for (const key of strings(p.fields)) needField(where, key);
        break;
      }
      case "Calculator": {
        const field = needField(where, p.field);
        if (field && !isMoney(field)) problems.push(`${where}: "${field.key}" isn't a price. Use a field marked [can be budgeted].`);
        else if (field && !strings(p.items).some((id) => items.get(id)?.facts[field.key]?.num != null)) problems.push(`${where}: none of these items has a number for "${field.key}".`);
        if (typeof p.start !== "number" || p.start < 1) problems.push(`${where}: start must be 1 or more.`);
        break;
      }
      case "Tabs": {
        const tabs = (Array.isArray(p.tabs) ? p.tabs : []).filter(isElementNode);
        if (tabs.length < 2) problems.push(`${where}: tabs need 2 or more Tab.`);
        break;
      }
      case "BudgetLine": {
        const field = needField(where, p.field);
        if (field && !isMoney(field)) problems.push(`${where}: "${field.key}" isn't a price. Remove this line.`);
        else if (field && items.get(String(p.item))?.facts[field.key]?.num == null) problems.push(`${where}: ${String(p.item)} has no number for "${field.key}". Remove this line.`);
        break;
      }
      case "Mcq": {
        const options = strings(p.options);
        const distinct = new Set(options.map((o) => o.trim().toLowerCase())).size === options.length;
        if (options.length < 2 || !distinct) problems.push(`${where}: give 3 or 4 different options.`);
        const i = p.answerIndex;
        if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= options.length) problems.push(`${where}: answerIndex ${String(i)} is not one of the options.`);
        break;
      }
    }
    for (const value of Object.values(p)) walk(value);
  };
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (isElementNode(value)) visit(value);
  };
  visit(result.root);
  if (!Array.isArray(result.root.props.parts) || result.root.props.parts.filter(isElementNode).length === 0) problems.push("The App has no parts.");
  return [...new Set(problems)];
}
