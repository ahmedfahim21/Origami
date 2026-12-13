import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DEMO_DATA } from "@/lib/demo";
import { addColumn, columnValue, decisionKey, enterValue, initialWidgetItems, readDecision, removeColumn, requestedColumn } from "@/lib/client/decision";
import { ComparisonColumns, ResultPin } from "./decision";

it("adds a criterion, preserves weights and the pinned ID through reorder, and undoes only the addition", () => {
  const data = structuredClone(DEMO_DATA);
  const prior = { weights: { interest: 2, budget: 5 }, [decisionKey]: { pin: "i1", columns: [] } };
  const before = structuredClone(prior);
  const label = requestedColumn(data, "Add commute time")!;
  expect(label).toBe("commute time");
  const next = { ...prior, [decisionKey]: addColumn(readDecision(prior), label) };
  expect(next).toEqual({ weights: prior.weights, [decisionKey]: { pin: "i1", columns: [{ label, entries: {} }] } });
  expect(prior).toEqual(before);
  data.items.reverse();
  const decision = readDecision(JSON.parse(JSON.stringify(next)));
  expect(initialWidgetItems(data, decision)).toEqual(["i1"]);
  const props = { data, decision, update() { throw new Error("unexpected write"); } };
  expect(renderToStaticMarkup(<ResultPin {...props} />)).toContain('value="i1" selected=""');
  const html = renderToStaticMarkup(<ComparisonColumns {...props} />);
  expect(renderToStaticMarkup(<ComparisonColumns {...props} demo />)).toContain("Demo entries reset when you reload.");
  expect(html.match(/placeholder="Unknown"/g)).toHaveLength(3);
  expect(html.indexOf("NIT Trichy")).toBeLessThan(html.indexOf("BITS Pilani"));
  const updated = enterValue({ ...decision, pin: "i2" }, label, "i1", " 25 min ");
  expect(updated.columns).toEqual([{ label, entries: { i1: "25 min" } }]);
  expect(columnValue(data, data.items[1], updated.columns[0])).toEqual({ text: "25 min", source: null });
  expect(removeColumn(updated, label)).toEqual({ pin: "i2", columns: [] });
  data.items.splice(1, 1);
  expect(initialWidgetItems(data, decision)).toEqual(["i2", "i0"]);
});

it("uses only verified, undisputed source values and keeps zero distinct from missing", () => {
  const data = structuredClone(DEMO_DATA);
  const row = data.items[1];
  const column = { label: "Budget fit", entries: {} };
  row.facts.budget.text = "0/5";
  row.facts.budget.num = 0;
  expect(columnValue(data, row, column)).toEqual({ text: "0/5", source: "budget" });
  row.facts.budget.alternatives = [{ tabId: "t0", text: "3/5", quote: null }];
  expect(columnValue(data, row, column)).toEqual({ text: "Unknown", source: null });
  delete row.facts.budget.alternatives;
  row.facts.budget.confirmed = false;
  expect(columnValue(data, row, column)).toEqual({ text: "Unknown", source: null });
});

it("keeps open-ended tasks on the generation path", () => {
  expect(requestedColumn(DEMO_DATA, "add a column for parking cost")).toBe("parking cost");
  expect(requestedColumn(DEMO_DATA, "add transit time as a column")).toBe("transit time");
  expect(requestedColumn(DEMO_DATA, "show budget fit")).toBe("budget fit");
  for (const request of ["add filters", "add a chart", "add commute time and change the weights", "show a map"]) {
    expect(requestedColumn(DEMO_DATA, request)).toBeUndefined();
  }
  const plan = structuredClone(DEMO_DATA);
  plan.idea.kind = "plan";
  expect(requestedColumn(plan, "add commute time")).toBeUndefined();
  expect(() => addColumn(addColumn(readDecision({}), "Travel time"), "TRAVEL TIME")).toThrow("already visible");
});
