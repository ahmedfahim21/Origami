import { describe, expect, it } from "vitest";

import { numberFits, numbersIn, says, verifyClaim } from "./verify";

const blocks = [
  { id: "t1.1", text: "# MacBook Air 13-inch (M4)" },
  { id: "t1.2", text: "Price | ₹1,29,999 | inclusive of all taxes" },
  { id: "t1.3", text: "Up to 18 hours of battery life, or 15 hours browsing the web" },
  { id: "t1.4", text: "यह लैपटॉप बहुत हल्का है" },
];

describe("numbersIn", () => {
  it("reads Indian and Western grouping", () => {
    expect(numbersIn("₹1,29,999")).toEqual([129999]);
    expect(numbersIn("$1,299.50")).toEqual([1299.5]);
  });
  it("scales lakh, crore and k", () => {
    expect(numbersIn("₹1.5 lakh")).toEqual([150000]);
    expect(numbersIn("2 crore")).toEqual([20000000]);
    expect(numbersIn("45k")).toEqual([45000]);
  });
  it("does not take a unit for a multiplier", () => {
    expect(numbersIn("8 km")).toEqual([8]);
    expect(numbersIn("90 kg, 3 months")).toEqual([90, 3]);
  });
});

describe("says", () => {
  it("accepts the same number written differently", () => expect(says("Price ₹1,29,999", "129999")).toBe(true));
  it("does not accept nearby but different prices", () => expect(says("Price ₹89,990", "₹89,999")).toBe(false));
  it("rejects a changed number", () => expect(says("Price ₹1,29,999", "₹1,19,999")).toBe(false));
  it("accepts a rewording with its numbers intact", () =>
    expect(says("Up to 18 hours of battery life, or 15 hours browsing", "18 hours battery life")).toBe(true));
  it("rejects words the source doesn't use", () => expect(says("A light laptop", "waterproof titanium body")).toBe(false));
  it("checks Indic text", () => {
    expect(says("यह लैपटॉप बहुत हल्का है", "लैपटॉप बहुत हल्का")).toBe(true);
    expect(says("यह लैपटॉप बहुत हल्का है", "बैटरी कमजोर निकली")).toBe(false);
  });
  it("doesn't find a number inside a longer one", () => {
    expect(says("Submitted in 2017", "1")).toBe(false);
    expect(says("12 GB", "2")).toBe(false);
    expect(says("1 cup of rice", "1")).toBe(true);
  });
  it("finds a number stuck to its unit", () => expect(says("7.2mm thickness, 4000mAh", "4000")).toBe(true));
  it("rejects an empty claim", () => expect(says("anything", " ")).toBe(false));
});

describe("numberFits", () => {
  it("does not multiply money, switch currencies or infer unrelated units", () => {
    expect(numberFits(89000, "₹89", "₹")).toBe(false);
    expect(numberFits(89999, "₹89,990", "₹")).toBe(false);
    expect(numberFits(89990, "$89,990", "₹")).toBe(false);
    expect(numberFits(90, "1.5 hours", "minutes")).toBe(true);
    expect(numberFits(90, "1.5 km", "minutes")).toBe(false);
    expect(says("Rent $40", "₹40")).toBe(false);
  });
  it("accepts the number itself, a unit change, or a value in a range", () => {
    expect(numberFits(129999, "₹1,29,999")).toBe(true);
    expect(numberFits(1024, "1 TB")).toBe(true);
    expect(numberFits(90, "1.5 hours")).toBe(true);
    expect(numberFits(16, "15-18 hours")).toBe(true);
  });
  it("rejects a number the text doesn't support", () => expect(numberFits(20, "15 hours")).toBe(false));
  it("doesn't take two unrelated numbers for a range", () => expect(numberFits(162, "Released 2025, February 03")).toBe(false));
});

describe("verifyClaim", () => {
  it("includes all supporting lines once when a value spans multiple blocks", () => {
    expect(verifyClaim({ text: "18 hours", num: 18, blocks: ["t1.1", "t1.1", "t1.2"] },
      [{ id: "t1.1", text: "Battery 18" }, { id: "t1.2", text: "hours" }])).toEqual({
        text: "18 hours", num: 18, blockIds: ["t1.1", "t1.2"], quote: "Battery 18 hours", confirmed: true
      });
  });
  it("confirms a correctly cited fact", () => {
    expect(verifyClaim({ text: "₹1,29,999", num: 129999, blocks: ["t1.2"] }, blocks)).toEqual({
      text: "₹1,29,999",
      num: 129999,
      blockIds: ["t1.2"],
      quote: blocks[1]!.text,
      confirmed: true,
    });
  });
  it("repairs a wrong citation", () => {
    expect(verifyClaim({ text: "18 hours", num: 18, blocks: ["t1.1"] }, blocks)).toEqual({
      text: "18 hours",
      num: 18,
      blockIds: ["t1.3"],
      quote: blocks[2]!.text,
      confirmed: true,
    });
  });
  it("marks an invented value unconfirmed and strips its number", () => {
    expect(verifyClaim({ text: "₹99,900", num: 99900, blocks: ["t1.2"] }, blocks)).toEqual({
      text: "₹99,900",
      num: null,
      blockIds: [],
      quote: null,
      confirmed: false,
    });
  });
  it("keeps the text but drops a number that misreads it", () => {
    const fact = verifyClaim({ text: "18 hours", num: 42, blocks: ["t1.3"] }, blocks);
    expect(fact).toEqual({ text: "18 hours", num: null, blockIds: ["t1.3"], quote: blocks[2]!.text, confirmed: true });
  });
  it("ignores block ids that don't exist", () => {
    expect(verifyClaim({ text: "18 hours", num: 18, blocks: ["t9.9"] }, blocks).blockIds).toEqual(["t1.3"]);
  });
  it("won't go looking for a bare number", () => {
    expect(verifyClaim({ text: "15", num: 15, blocks: ["t1.1"] }, blocks).confirmed).toBe(false);
    expect(verifyClaim({ text: "15", num: 15, blocks: ["t1.3"] }, blocks).confirmed).toBe(true);
  });
});
