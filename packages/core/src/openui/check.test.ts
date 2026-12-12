import { describe, expect, it } from "vitest";

import type { AppData, Fact } from "../types";
import { checkApp } from "./check";

const fact = (text: string, num: number | null): Fact => ({ text, num, blockIds: ["t1.1"], quote: text, confirmed: true });
const data: AppData = {
  idea: {
    kind: "decide", title: "Laptops", pitch: "", item: "laptop",
    fields: [
      { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" },
      { key: "weight", label: "Weight", kind: "number", unit: "kg", better: "lower" },
      { key: "colour", label: "Colour", kind: "text", unit: null, better: null },
    ],
  },
  tabs: [{ id: "t1", url: "https://a.test/", title: "A" }],
  items: [
    { id: "i1", tabId: "t1", name: "Air 13", facts: { price: fact("₹99,900", 99900), colour: fact("Blue", null) } },
    { id: "i2", tabId: "t1", name: "Zen 14", facts: { price: fact("₹84,990", 84990) } },
    { id: "i3", tabId: "t1", name: "Mystery", facts: {} },
  ],
};
const check = (...lines: string[]) => checkApp(lines.join("\n"), data);

describe("checkApp", () => {
  it("passes a whole app", () => {
    expect(
      check(
        'root = App("Pick one", [take, rank, table])',
        'take = Take("{i2} is cheaper at {i2.price}, against ₹99,900.", ["i1", "i2"])',
        'rank = Ranker(["i1", "i2"], [c1])',
        'c1 = Criterion("price", 5)',
        'table = CompareTable(["i1", "i2"], ["price", "colour"])',
      ),
    ).toEqual([]);
  });
  it.each([
    ["no root", ['take = Take("x", [])'], "no root"],
    ["an app with nothing in it", ['root = App("x", [])'], "no parts"],
    ["an undefined reference", ['root = App("x", [a, b])', 'a = Take("ok", [])'], "b is used but never defined"],
    ["a part nothing uses", ['root = App("x", [a])', 'a = Take("ok", [])', 'b = Take("lost", [])'], "b is defined but nothing uses it"],
    ["an unknown component", ['root = App("x", [a])', 'a = PieChart("y")'], "PieChart"],
    ["an item that doesn't exist", ['root = App("x", [a])', 'a = CompareTable(["i9"], ["price"])'], 'no item "i9"'],
    ["a field that doesn't exist", ['root = App("x", [a])', 'a = CompareTable(["i1"], ["height"])'], 'no field "height"'],
    ["a token with no value", ['root = App("x", [a])', 'a = Take("{i2.colour}", [])'], "{i2.colour} is not a known value"],
    ["a name token for no item", ['root = App("x", [a])', 'a = Take("{i9} wins", [])'], 'no item "i9"'],
    ["a made-up number", ['root = App("x", [a])', 'a = Take("Only ₹74,999!", [])'], "number 74999 is not in the facts"],
    ["ranking by text", ['root = App("x", [a])', 'a = Ranker(["i1", "i2"], [c])', 'c = Criterion("colour", 3)'], '"colour" can\'t be ranked'],
    ["ranking one item", ['root = App("x", [a])', 'a = Ranker(["i1"], [c])', 'c = Criterion("price", 3)'], "2 or more items"],
    ["a cost with no price", ['root = App("x", [a])', 'a = Budget("b", [l])', 'l = BudgetLine("i3", "price", 1)'], 'i3 has no number for "price"'],
    ["adding up something that isn't money", ['root = App("x", [a])', 'a = Budget("b", [l])', 'l = BudgetLine("i1", "weight", 1)'], '"weight" isn\'t a price'],
    ["an answer that isn't an option", ['root = App("x", [a])', 'a = Quiz([q])', 'q = Mcq("?", ["a", "b"], 2, "e", "i1")'], "answerIndex 2"],
    ["repeated options", ['root = App("x", [a])', 'a = Quiz([q])', 'q = Mcq("?", ["a", "A"], 0, "e", "i1")'], "different options"],
  ])("catches %s", (_, lines, problem) => {
    expect(check(...lines).join("\n")).toContain(problem);
  });
  it("only ranks things to choose between", () => {
    const lines = ['root = App("x", [a])', 'a = Ranker(["i1", "i2"], [c])', 'c = Criterion("price", 3)'].join("\n");
    expect(checkApp(lines, data)).toEqual([]);
    expect(checkApp(lines, { ...data, idea: { ...data.idea, kind: "learn" } }).join()).toContain("only for choosing between things");
  });
  it("lets small numbers through", () => expect(check('root = App("x", [a])', 'a = Take("The top 2 of 3.", [])')).toEqual([]));

  it("passes the new parts when the facts can fill them", () => {
    const pictured: AppData = { ...data, items: data.items.map((i) => (i.id === "i3" ? i : { ...i, image: `https://a.test/${i.id}.jpg` })) };
    expect(
      checkApp(
        [
          'root = App("Pick", [g, chart, stats, pc, tabs])',
          'g = Gallery("Look", ["price"], [x1, x2])',
          'x1 = Tile("i1", "Thin and light.")',
          'x2 = Tile("i2", "")',
          'chart = BarChart("Price", ["i1", "i2"], "price")',
          'stats = Stats("i1", ["price", "colour"])',
          'pc = ProsCons("i2", ["Cheaper at {i2.price}"], ["Heavy"])',
          "tabs = Tabs([a, b])",
          'a = Tab("Air", [l])',
          'l = List("Colours", "i1", "colour", false)',
          'b = Tab("Zen", [m])',
          'm = Map("Shops", ["i1", "i2"], "Mumbai, India")',
        ].join("\n"),
        pictured,
      ),
    ).toEqual([]);
  });

  it("refuses new parts the facts can't fill", () => {
    expect(
      check(
        'root = App("Pick", [g, chart, l, pc, tabs])',
        'g = Gallery("Look", ["price"], [x1, x2])',
        'x1 = Tile("i1", "")',
        'x2 = Tile("i2", "")',
        'chart = BarChart("Colour", ["i1", "i2"], "colour")',
        'l = List("Colours", "i2", "colour", false)',
        'pc = ProsCons("i1", ["Lasts 31 hours"], [])',
        "tabs = Tabs([a])",
        'a = Tab("Only", [t])',
        't = Take("Fine.", ["i1"])',
      ),
    ).toEqual([
      "g (Gallery): most of these items have no picture. Use a CompareTable or Tips instead.",
      'chart (BarChart): "colour" needs numbers for 2 or more of these items. Remove the chart.',
      'l (List): i2 has no "colour". Remove the list.',
      "pc (ProsCons): the number 31 is not in the facts. Use a {item.field} token or leave it out.",
      "tabs (Tabs): tabs need 2 or more Tab.",
    ]);
  });
});


describe("checkApp: exploring parts", () => {
  const all = '["i1", "i2", "i3"]';
  it("passes filters, a finder, a board, a graph and a calculator that the facts can fill", () => {
    expect(
      check(
        'root = App("Pick", [f, d, b, g, c])',
        `f = Filters("Limits", ${all}, ["price"])`,
        `d = Finder("Help me pick", ${all}, ["price"])`,
        `b = Board("Progress", ${all}, ["Maybe", "Yes"], ["price"])`,
        'g = Graph("Related", [k1, k2])',
        'k1 = Link("i1", "i2", "made by the same firm as")',
        'k2 = Link("i3", "i1", "replaced")',
        `c = Calculator("For the team", ${all}, "price", "person", 5)`,
      ),
    ).toEqual([]);
  });
  it.each([
    ["a filter on a field that can't narrow", [`f = Filters("x", ${all}, ["colour"])`], 'f (Filters): "colour" can\'t narrow these items. Use only fields marked [can filter].'],
    ["a finder over too few items", ['f = Finder("x", ["i1", "i2"], ["price"])'], "f (Finder): needs 3 or more items to narrow."],
    ["a filter with no fields", [`f = Filters("x", ${all}, [])`], "f (Filters): give 1 to 4 fields to narrow by."],
    ["a plot without enough numbers", [`f = Scatter("x", ${all}, "price", "weight")`], "f (Scatter): needs two number fields that 3 or more of these items have. Remove the plot."],
    ["a plot of a field against itself", [`f = Scatter("x", ${all}, "price", "price")`], "f (Scatter): x and y must be different fields."],
    ["a board with one column", [`f = Board("x", ${all}, ["All"], [])`], "f (Board): a board needs 2 to 5 columns."],
    ["a graph with one link", ['f = Graph("x", [k])', 'k = Link("i1", "i2", "beat")'], "f (Graph): a graph needs 2 or more Links."],
    ["an item linked to itself", ['f = Graph("x", [k, j])', 'k = Link("i1", "i1", "is")', 'j = Link("i1", "i2", "is")'], "k (Link): an item can't link to itself."],
    ["a link to an item that doesn't exist", ['f = Graph("x", [k, j])', 'k = Link("i1", "i9", "is")', 'j = Link("i1", "i2", "is")'], 'k (Link): there is no item "i9".'],
    ["a made-up number in a link", ['f = Graph("x", [k, j])', 'k = Link("i1", "i2", "4,500 more sold than")', 'j = Link("i1", "i3", "is")'], "k (Link): the number 4500 is not in the facts. Use a {item.field} token or leave it out."],
    ["a calculator over something that isn't a price", [`f = Calculator("x", ${all}, "weight", "unit", 2)`], 'f (Calculator): "weight" isn\'t a price. Use a field marked [can be budgeted].'],
    ["a calculator starting at zero", [`f = Calculator("x", ${all}, "price", "unit", 0)`], "f (Calculator): start must be 1 or more."],
  ])("rejects %s", (_, lines, problem) => {
    expect(check('root = App("x", [f])', ...lines)).toContain(problem);
  });
  it("rejects a unit written after a token that already shows it, and allows other words", () => {
    const hours = { ...data, idea: { ...data.idea, fields: [...data.idea.fields, { key: "battery", label: "Battery", kind: "number" as const, unit: "hours", better: "higher" as const }] } };
    hours.items = [{ ...data.items[0]!, facts: { ...data.items[0]!.facts, battery: fact("18 hours", 18) } }, ...data.items.slice(1)];
    expect(checkApp(['root = App("x", [t])', 't = Take("{i1} runs {i1.battery} hours.", ["i1"])'].join("\n"), hours)).toContain('t (Take): the value {…battery} already shows "hours". Remove the "hours" after it.');
    expect(checkApp(['root = App("x", [t])', 't = Take("{i1} runs {i1.battery} on one charge.", ["i1"])'].join("\n"), hours)).toEqual([]);
  });
});
