import { describe, expect, it } from "vitest";

import type { Fact, Field, Item } from "../types";
import { arrange, moveStop, nudge } from "./arrange";
import { shown, withUnit } from "./format";
import { rank } from "./rank";

const fact = (text: string, num: number | null): Fact => ({ text, num, blockIds: ["t1.1"], quote: text, confirmed: true });
const price: Field = { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" };
const battery: Field = { key: "battery", label: "Battery", kind: "number", unit: "hours", better: "higher" };
const item = (id: string, p: number | null, b: number | null): Item => ({
  id,
  tabId: "t1",
  name: id,
  facts: { ...(p !== null && { price: fact(`₹${p}`, p) }), ...(b !== null && { battery: fact(`${b} h`, b) }) },
});
const laptops = [item("dear", 100, 20), item("cheap", 50, 10), item("middle", 75, 12)];
const order = (r: ReturnType<typeof rank>) => r.map((x) => x.item.id);
const by = (p: number, b: number) => rank(laptops, [{ field: price, weight: p, limit: null }, { field: battery, weight: b, limit: null }]);

describe("rank", () => {
  it("puts the cheapest first when only price matters", () => expect(order(by(5, 0))).toEqual(["cheap", "middle", "dear"]));
  it("puts the longest-lasting first when only battery matters", () => expect(order(by(0, 5))).toEqual(["dear", "middle", "cheap"]));
  it("scores from 0 to 1", () => expect(by(5, 0).map((r) => r.score)).toEqual([1, 0.5, 0]));
  it("keeps the given order when nothing matters", () => expect(order(by(0, 0))).toEqual(["dear", "cheap", "middle"]));
  it("counts a missing value as average and says so", () => {
    const [, second] = rank([item("a", 50, null), item("b", null, null), item("c", 100, null)], [{ field: price, weight: 3, limit: null }]);
    expect(second).toMatchObject({ item: { id: "b" }, score: 0.5, missing: [price] });
  });
  it("puts what fails a dealbreaker last", () => {
    const r = rank(laptops, [{ field: price, weight: 5, limit: 60 }, { field: battery, weight: 5, limit: null }]);
    expect(r.map((x) => [x.item.id, x.ruledOut.length])).toEqual([["cheap", 0], ["dear", 1], ["middle", 1]]);
  });
  it("rules out below the limit when higher is better", () =>
    expect(rank(laptops, [{ field: battery, weight: 1, limit: 12 }]).filter((r) => r.ruledOut.length).map((r) => r.item.id)).toEqual(["cheap"]));
  it("doesn't rule out what it doesn't know", () => expect(rank([item("a", null, null)], [{ field: price, weight: 1, limit: 1 }])[0]!.ruledOut).toEqual([]));
});

describe("itinerary order", () => {
  const program = [{ day: "d1", stops: ["a", "b"] }, { day: "d2", stops: ["c"] }];
  it("starts as the program has it", () => expect(arrange(program, null)).toEqual(program));
  it("moves a stop to another day", () => expect(moveStop(program, "a", "d2", "c")).toEqual([{ day: "d1", stops: ["b"] }, { day: "d2", stops: ["a", "c"] }]));
  it("moves a stop to the end of a day", () => expect(moveStop(program, "a", "d1", null)).toEqual([{ day: "d1", stops: ["b", "a"] }, { day: "d2", stops: ["c"] }]));
  it("does nothing when dropped on itself", () => expect(moveStop(program, "a", "d1", "a")).toEqual(program));
  it.each([
    ["b", -1, ["b", "a"], ["c"]],
    ["a", 1, ["b", "a"], ["c"]],
    ["b", 1, ["a"], ["b", "c"]],
    ["c", -1, ["a", "b", "c"], []],
  ] as const)("nudges %s by %i", (stop, n, d1, d2) => expect(nudge(program, stop, n)).toEqual([{ day: "d1", stops: d1 }, { day: "d2", stops: d2 }]));
  it("can't nudge past the ends", () => {
    expect(nudge(program, "a", -1)).toBeNull();
    expect(nudge(program, "c", 1)).toBeNull();
  });
  it("keeps the user's order, drops what's gone and adds what's new", () => {
    const saved = [{ day: "d1", stops: ["b", "gone"] }, { day: "d2", stops: ["c", "a"] }];
    expect(arrange([{ day: "d1", stops: ["a", "b", "new"] }, { day: "d2", stops: ["c"] }], saved)).toEqual([{ day: "d1", stops: ["b", "new"] }, { day: "d2", stops: ["c", "a"] }]);
  });
  it("brings back the stops of a day that's gone", () =>
    expect(arrange([{ day: "d1", stops: ["a", "c"] }], [{ day: "d1", stops: ["a"] }, { day: "d2", stops: ["c"] }])).toEqual([{ day: "d1", stops: ["a", "c"] }]));
});

describe("withUnit", () => {
  it.each([
    [129999, "₹", "₹1,29,999"],
    [19, "$/month", "$19/month"],
    [350, "km", "350 km"],
    [1958, "year", "1,958"],
    [3, null, "3"],
  ])("%s %s", (n, unit, out) => expect(withUnit(n, unit)).toBe(out));
});

describe("shown", () => {
  it.each([
    ["350", "km", "350 km"],
    ["18 hours", "hours", "18 hours"],
    ["1958", "year", "1958"],
    ["about 200 staff", "staff", "about 200 staff"],
  ])("%s", (text, unit, out) => expect(shown(fact(text, 1), { ...battery, unit })).toBe(out));
  it("shows a number wrapped in many words as the number", () => {
    expect(shown({ ...fact("Li-Ion 3998 mAh - Nano SIM model", 3998) }, { ...battery, unit: "mAh" })).toBe("3,998 mAh");
    expect(shown({ ...fact("6.3″ Super Retina XDR display", 6.3) }, { ...battery, unit: "inches" })).toBe("6.3 inches");
  });
  it("keeps a text field's words however long", () => {
    expect(shown(fact("Titanium frame with Ceramic Shield", 0), { ...battery, kind: "text", unit: null })).toBe("Titanium frame with Ceramic Shield");
  });
});
