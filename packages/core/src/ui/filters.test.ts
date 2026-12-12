import { describe, expect, it } from "vitest";

import type { Fact, Field, Item } from "../types";
import { retime } from "./arrange";
import { answersFor, canFilter, choicesOf, isActive, NO_FILTERS, passes, spanOf } from "./filters";

const fact = (text: string, num: number | null = null): Fact => ({ text, num, blockIds: ["t1.1"], quote: text, confirmed: true });
const rent: Field = { key: "rent", label: "Rent", kind: "number", unit: "₹", better: "lower" };
const area: Field = { key: "area", label: "Area", kind: "text", unit: null, better: null };
const blurb: Field = { key: "blurb", label: "About", kind: "text", unit: null, better: null };
const flat = (id: string, r: number | null, a: string, b = "A long description of the flat that runs on and on"): Item => ({
  id,
  tabId: "t1",
  name: id,
  facts: { ...(r === null ? {} : { rent: fact(`₹${r}`, r) }), area: fact(a), blurb: fact(`${b} ${id}`) },
});
const flats = [flat("i1", 20000, "HSR"), flat("i2", 35000, "Indiranagar"), flat("i3", 28000, "HSR"), flat("i4", 50000, "Koramangala"), flat("i5", null, "Indiranagar"), flat("i6", 42000, " HSR ")];

describe("filters", () => {
  it("offers short repeated text as choices, trimmed and sorted, and nothing for long text", () => {
    expect(choicesOf(area, flats)).toEqual(["HSR", "Indiranagar", "Koramangala"]);
    expect(choicesOf(blurb, flats)).toBeNull();
    expect(choicesOf(rent, flats)).toBeNull();
  });
  it("spans the numbers that are there, and needs two different ones", () => {
    expect(spanOf(rent, flats)).toEqual([20000, 50000]);
    expect(spanOf(rent, [flats[0]!, flats[4]!])).toBeNull();
    expect(spanOf(area, flats)).toBeNull();
    expect([canFilter(rent, flats), canFilter(area, flats), canFilter(blurb, flats)]).toEqual([true, true, false]);
  });
  it("keeps items inside every range and pick, and drops items missing a filtered number", () => {
    const state = { ranges: { rent: [25000, 45000] as [number, number] }, picks: { area: ["HSR"] } };
    expect(flats.filter((f) => passes(f, state)).map((f) => f.id)).toEqual(["i3", "i6"]);
    expect(flats.filter((f) => passes(f, { ranges: {}, picks: { area: [] } })).length).toBe(6);
    expect([isActive(NO_FILTERS), isActive({ ranges: {}, picks: { area: [] } }), isActive(state)]).toEqual([false, false, true]);
  });
  it("answers a number question with three ranges that split the items, and drops empty ones", () => {
    const answers = answersFor(rent, flats);
    expect(answers.map((a) => a.label)).toEqual(["Up to ₹28,000", "₹28,000 to ₹42,000", "Over ₹42,000"]);
    expect(answers.map((a) => flats.filter(a.keeps).map((f) => f.id))).toEqual([["i1", "i3"], ["i2", "i6"], ["i4"]]);
    expect(answersFor(rent, flats.slice(0, 3)).map((a) => a.label)).toEqual(["₹20,000", "₹28,000", "₹35,000"]);
    expect(answersFor(area, flats).map((a) => [a.label, flats.filter(a.keeps).length])).toEqual([["HSR", 3], ["Indiranagar", 2], ["Koramangala", 1]]);
    expect(answersFor(blurb, flats)).toEqual([]);
  });
});

describe("retime", () => {
  const program = [
    { day: "d1", stops: ["a", "b", "c"] },
    { day: "d2", stops: ["d"] },
  ];
  const time: Record<string, string> = { a: "8:30", b: "10:30", c: "13:00", d: "9:00" };
  it("gives each stop the time of the slot it's in", () => {
    const moved = [
      { day: "d1", stops: ["b", "a"] },
      { day: "d2", stops: ["d", "c"] },
    ];
    expect(Object.fromEntries(retime(program, moved, (k) => time[k]!))).toEqual({ b: "8:30", a: "10:30", d: "9:00", c: "" });
  });
  it("leaves times alone when nothing moved", () => {
    expect(Object.fromEntries(retime(program, program, (k) => time[k]!))).toEqual(time);
  });
});
