interface Observation {
  id: string;
  facts: Record<string, { confirmed: boolean; num: number | null; text: string; alternatives?: unknown[]; disputed?: boolean }>;
}

// Keep unlike units, ambiguous quotes and unverified values out of the visual scale.
export function comparisonScale(rows: Observation[], key: string) {
  if (/\b(id|pin|pincode|postcode|zip|phone|year|latitude|longitude|serial|model|sku)\b/i.test(key.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " "))) return null;
  const values = new Map<string, number>();
  let unit: string | undefined;
  let maximum = 0;
  for (const row of rows) {
    const fact = row.facts[key];
    if (!fact?.confirmed || fact.disputed || fact.alternatives?.length || fact.num == null || !Number.isFinite(fact.num)) continue;
    const match = fact.text.trim().match(/^([₹$£€]|INR|USD|EUR|GBP|Rs\.?)?\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|\/\d+|[a-zA-Z]+)?$/);
    if (!match || fact.num !== Number(match[2]!.replaceAll(",", ""))) return null;
    const current = (match[1] ?? "") + (match[3] ?? "");
    if (unit !== undefined && current !== unit) return null;
    unit = current;
    maximum = Math.max(maximum, fact.num);
    values.set(row.id, fact.num);
  }
  const bound = unit === "%" ? 100 : unit?.startsWith("/") ? Number(unit.slice(1)) : undefined;
  if (values.size < 2 || maximum <= 0 || (bound !== undefined && (!Number.isFinite(bound) || bound < maximum))) return null;
  return { values, maximum: bound ?? maximum };
}
