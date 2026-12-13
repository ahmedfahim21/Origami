import { expect, it } from "vitest";
import { DEMO_DATA } from "@/lib/demo";
import { fieldFragment, fieldFromFragment, searchLibrary } from "./library";
import type { ApiAppSummary } from "../rows";

const tool: ApiAppSummary = {
  id: "one", title: "College finder", built: true, idea: DEMO_DATA.idea,
  updatedAt: "now", createdAt: "before", shareId: null, readAt: null,
};

it("ranks titles, field labels and pitches without loading the underlying apps", () => {
  const title = { ...tool, id: "two", title: "Budget fit", idea: { ...tool.idea, pitch: "Your expenses", item: "expense" } };
  const pitch = { ...tool, id: "three", title: "Expense tracker", idea: { ...tool.idea, pitch: "Budget fit", item: "expense", fields: [] } };
  const drafts = { ...title, built: false };
  const apps = [pitch, tool, drafts, title];
  const before = structuredClone(apps);
  const budget = tool.idea.fields.find(f => f.key === "budget");
  expect(searchLibrary(apps, "  BuDgEt   fit  ")).toEqual([
    { app: title, matches: [budget], rank: 0 },
    { app: tool, matches: [budget], rank: 2 },
    { app: pitch, matches: [], rank: 4 },
  ]);
  expect(searchLibrary(apps, "college budget")).toEqual([{ app: tool, matches: [budget], rank: 3 }]);
  expect(searchLibrary(apps, "  ").map(m => m.app)).toEqual([pitch, tool, title]);
  expect(searchLibrary(apps, "college deposit")).toEqual([]);
  expect(apps).toEqual(before);
});

it("resolves only existing field keys and keeps Unicode labels and units searchable", () => {
  const field = { ...tool.idea.fields[0]!, label: "ಬಾಡಿಗೆ", key: "monthlyRent/#?", unit: "₹" };
  const app = { ...tool, idea: { ...tool.idea, fields: [field] } };
  for (const query of ["monthly rent", "monthly_rent", "ಬಾಡಿಗೆ", "₹"]) {
    expect(searchLibrary([app], query)[0]?.matches).toEqual([field]);
  }
  expect(fieldFragment(field.key)).toBe("#field=monthlyRent%2F%23%3F");
  expect(fieldFromFragment(app.idea, fieldFragment(field.key))).toBe(field);
  expect(fieldFromFragment(app.idea, "#field=%xx")).toBeUndefined();
  expect(fieldFromFragment(app.idea, "#field=__proto__")).toBeUndefined();
});
