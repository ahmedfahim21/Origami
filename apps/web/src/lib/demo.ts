import type { AppData, Fact } from "@origami/core";

/** The app on the landing page: real components, sample values (labelled as such where it's shown). */

const fact = (text: string, num: number, tab: string, quote: string): Fact => ({ text, num, blockIds: [`${tab}.1`], quote, confirmed: true });

export const DEMO_DATA: AppData = {
  idea: {
    kind: "decide",
    title: "Which laptop for college",
    pitch: "Rank three laptops by what matters to you",
    item: "laptop",
    fields: [
      { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" },
      { key: "battery", label: "Battery", kind: "number", unit: "h", better: "higher" },
      { key: "weight", label: "Weight", kind: "number", unit: "kg", better: "lower" },
    ],
  },
  tabs: [
    { id: "t1", url: "https://example.com/aero-14", title: "Aero 14" },
    { id: "t2", url: "https://example.com/zen-13", title: "Zen 13" },
    { id: "t3", url: "https://example.com/forge-16", title: "Forge 16" },
  ],
  items: [
    { id: "i1", tabId: "t1", name: "Aero 14", facts: { price: fact("₹1,04,990", 104990, "t1", "Aero 14 at ₹1,04,990"), battery: fact("14 h", 14, "t1", "up to 14 h of battery"), weight: fact("1.2 kg", 1.2, "t1", "weighs 1.2 kg") } },
    { id: "i2", tabId: "t2", name: "Zen 13", facts: { price: fact("₹84,990", 84990, "t2", "Zen 13 for ₹84,990"), battery: fact("18 h", 18, "t2", "18 h battery life"), weight: fact("1.3 kg", 1.3, "t2", "1.3 kg light") } },
    { id: "i3", tabId: "t3", name: "Forge 16", facts: { price: fact("₹1,39,990", 139990, "t3", "₹1,39,990 launch price"), battery: fact("9 h", 9, "t3", "about 9 h on battery"), weight: fact("2.1 kg", 2.1, "t3", "2.1 kg") } },
  ],
};

export const DEMO_PROGRAM = [
  'root = App("Which laptop for college", [take, rank, chart, table])',
  'take = Take("{i2} lasts longest at {i2.battery} and costs least at {i2.price}, so it wins unless you need the big screen of {i3}.", ["i2", "i3"])',
  'rank = Ranker(["i1", "i2", "i3"], [c1, c2, c3])',
  'c1 = Criterion("price", 5)',
  'c2 = Criterion("battery", 4)',
  'c3 = Criterion("weight", 2)',
  'chart = BarChart("Battery life", ["i1", "i2", "i3"], "battery")',
  'table = CompareTable(["i1", "i2", "i3"], ["price", "battery", "weight"])',
].join("\n");
