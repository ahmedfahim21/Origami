import { describe, expect, it } from "vitest";

import type { AppData, Fact } from "../types";
import { composeMessages, describeData } from "./prompts";

const fact = (text: string, num: number | null = null): Fact => ({ text, num, blockIds: ["t1.1"], quote: text, confirmed: true });
const data = (kind: AppData["idea"]["kind"]): AppData => ({
  idea: {
    kind,
    title: "Flats",
    pitch: "Pick a flat",
    item: "flat",
    fields: [
      { key: "rent", label: "Rent", kind: "number", unit: "₹", better: "lower" },
      { key: "area", label: "Area", kind: "text", unit: null, better: null },
      { key: "about", label: "About", kind: "text", unit: null, better: null },
    ],
  },
  tabs: [{ id: "t1", url: "https://a.test/", title: "A" }],
  items: [
    { id: "i1", tabId: "t1", name: "Lake View", facts: { rent: fact("₹20,000", 20000), area: fact("HSR"), about: fact("A bright flat with a long balcony facing the lake") } },
    { id: "i2", tabId: "t1", name: "Old Mill", facts: { rent: fact("₹28,000", 28000), area: fact("Indiranagar"), about: fact("Converted mill with tall ceilings and exposed brick") } },
  ],
});

describe("describeData", () => {
  it("marks which fields can rank, budget and filter, so the model picks parts the facts can fill", () => {
    const fields = describeData(data("decide")).split("\n\nITEMS")[0]!.split("\n").slice(1);
    expect(fields.map((l) => l.match(/\[[^\]]+\]/g) ?? [])).toEqual([["[can be ranked]", "[can be budgeted]", "[can filter]"], ["[can filter]"], []]);
  });
});

describe("composeMessages", () => {
  it("shows examples of the exploring parts suited to each kind of app", () => {
    const sys = (kind: AppData["idea"]["kind"]) => composeMessages(data(kind))[0]!.content;
    expect(sys("decide")).toContain('Filters("Your limits"');
    expect(sys("decide")).toContain('Scatter("Rent against size"');
    expect(sys("plan")).toContain('Board("Where each one stands"');
    expect(sys("learn")).toContain('Graph("How they connect"');
    expect(sys("decide")).toContain("not a standard dashboard");
  });
});
