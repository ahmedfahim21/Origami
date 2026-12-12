// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppData, Fact } from "../types";
import { AppView, type AppHost } from "./index";

const fact = (text: string, num: number | null = null): Fact => ({ text, num, blockIds: ["t1.1"], quote: `Says ${text}`, confirmed: true });
const data: AppData = {
  idea: {
    kind: "decide",
    title: "Find a flat",
    pitch: "",
    item: "flat",
    fields: [
      { key: "rent", label: "Rent", kind: "number", unit: "₹", better: "lower" },
      { key: "size", label: "Size", kind: "number", unit: "sq ft", better: "higher" },
      { key: "area", label: "Area", kind: "text", unit: null, better: null },
    ],
  },
  tabs: [{ id: "t1", url: "https://flats.test/", title: "Flats" }],
  items: [
    { id: "i1", tabId: "t1", name: "Lake View", facts: { rent: fact("₹20,000", 20000), size: fact("600 sq ft", 600), area: fact("HSR") } },
    { id: "i2", tabId: "t1", name: "Park Side", facts: { rent: fact("₹35,000", 35000), size: fact("900 sq ft", 900), area: fact("Indiranagar") } },
    { id: "i3", tabId: "t1", name: "Old Mill", facts: { rent: fact("₹28,000", 28000), size: fact("1,100 sq ft", 1100), area: fact("HSR") } },
    { id: "i4", tabId: "t1", name: "Tower 9", facts: { rent: fact("₹50,000", 50000), size: fact("1,400 sq ft", 1400), area: fact("Koramangala") } },
  ],
};

const openSource = vi.fn<AppHost["openSource"]>();
const save = vi.fn<AppHost["save"]>();
function Page({ program, start = {} }: { program: string; start?: Record<string, unknown> }) {
  const [saved, setSaved] = useState(start);
  return (
    <AppView
      program={program}
      streaming={false}
      host={{
        data,
        saved,
        openSource,
        save: (key, value) => {
          save(key, value);
          setSaved((s) => ({ ...s, [key]: value }));
        },
      }}
    />
  );
}
const show = (lines: string[], start: Record<string, unknown> = {}) => render(<Page program={lines.join("\n")} start={start} />);
const ALL = '["i1", "i2", "i3", "i4"]';
const part = (name: string) => document.querySelector<HTMLElement>(`[data-part=${name}]`)!;

afterEach(() => {
  cleanup();
  openSource.mockReset();
  save.mockReset();
});

describe("Filters", () => {
  const app = ['root = App("Flats", [f, t, r])', `f = Filters("Your limits", ${ALL}, ["rent", "area"])`, `t = CompareTable(${ALL}, ["rent"])`, `r = Ranker(${ALL}, [c])`, 'c = Criterion("rent", 5)'];
  it("narrows every collection in the app at once, and clears", () => {
    show(app);
    expect(within(part("filters")).getByText("4 of 4 fit")).toBeTruthy();
    fireEvent.click(within(part("filters")).getByRole("button", { name: "HSR" }));
    expect(save).toHaveBeenLastCalledWith("Filters", { ranges: {}, picks: { area: ["HSR"] } });
    expect(within(part("filters")).getByText("2 of 4 fit")).toBeTruthy();
    const rows = within(document.querySelector("table")!).getAllByRole("row").slice(1).map((r) => r.querySelector("th")!.textContent);
    expect(rows).toEqual(["Lake View", "Old Mill"]);
    expect(screen.getByText("2 hidden by your filters")).toBeTruthy();
    expect(screen.getByText(/2 of 2 in the running · 2 filtered out/)).toBeTruthy();
    expect([...part("filters").querySelectorAll("li")].map((li) => [li.textContent, li.hasAttribute("data-fits")])).toEqual([
      ["Lake View", true],
      ["Park Side", false],
      ["Old Mill", true],
      ["Tower 9", false],
    ]);
    fireEvent.click(within(part("filters")).getByRole("button", { name: /Clear/ }));
    expect(save).toHaveBeenLastCalledWith("Filters", { ranges: {}, picks: {} });
    expect(within(part("filters")).getByText("4 of 4 fit")).toBeTruthy();
  });
  it("restores a saved range, and the table follows it", () => {
    show(app, { Filters: { ranges: { rent: [25000, 40000] }, picks: {} } });
    expect(within(part("filters")).getByText("₹25,000 – ₹40,000")).toBeTruthy();
    const rows = within(document.querySelector("table")!).getAllByRole("row").slice(1).map((r) => r.querySelector("th")!.textContent);
    expect(rows).toEqual(["Park Side", "Old Mill"]);
  });
});

describe("Finder", () => {
  const answers = () => [...part("finder").querySelectorAll("[data-answers] button")].map((b) => b.textContent);
  const app = ['root = App("Flats", [f])', `f = Finder("Not sure?", ${ALL}, ["area", "rent"])`];
  it("asks one question at a time from the items' own values and narrows to a match", () => {
    show(app);
    expect(screen.getByText("Which area?")).toBeTruthy();
    expect(within(part("finder")).getByText("4 left")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "HSR 2" }));
    expect(save).toHaveBeenLastCalledWith("Finder.f", ["HSR"]);
    expect(screen.getByText("Which rent?")).toBeTruthy();
    expect(answers()).toEqual(["₹20,0001", "₹28,0001", "Doesn't matter"]);
    fireEvent.click(screen.getByRole("button", { name: "₹28,000 1" }));
    expect(save).toHaveBeenLastCalledWith("Finder.f", ["HSR", "₹28,000"]);
    expect(screen.getByText("Your match")).toBeTruthy();
    expect([...part("finder").querySelectorAll("[data-match]")].map((m) => m.querySelector("button")!.textContent)).toEqual(["Old Mill"]);
  });
  it("goes back to a question by its answer, and can skip one", () => {
    show(app, { "Finder.f": ["HSR", "₹28,000"] });
    fireEvent.click(within(part("finder").querySelector("ol")!).getByRole("button", { name: "HSR" }));
    expect(save).toHaveBeenLastCalledWith("Finder.f", []);
    fireEvent.click(screen.getByRole("button", { name: "Doesn't matter" }));
    expect(save).toHaveBeenLastCalledWith("Finder.f", [null]);
    expect(screen.getByText("Which rent?")).toBeTruthy();
    expect(answers()).toEqual(["Up to ₹28,0002", "₹28,000 to ₹35,0001", "Over ₹35,0001", "Doesn't matter"]);
  });
});

describe("Scatter", () => {
  it("plots each item and shows a picked point's values, which open their source", () => {
    show(['root = App("Flats", [s])', `s = Scatter("Rent against size", ${ALL}, "size", "rent")`]);
    expect(within(part("scatter")).getByText("Best is bottom right")).toBeTruthy();
    expect(part("scatter").querySelectorAll("[data-point]").length).toBe(4);
    fireEvent.click(screen.getByRole("button", { name: "Old Mill: Size 1,100 sq ft, Rent ₹28,000" }));
    fireEvent.click(within(part("scatter")).getByRole("button", { name: "₹28,000" }));
    expect(openSource).toHaveBeenCalledExactlyOnceWith({ url: "https://flats.test/", quote: "Says ₹28,000", value: "₹28,000" });
  });
  it("dims points the filters leave out", () => {
    show(['root = App("Flats", [s])', `s = Scatter("Rent against size", ${ALL}, "size", "rent")`], { Filters: { ranges: {}, picks: { area: ["HSR"] } } });
    expect([...part("scatter").querySelectorAll("[data-point]")].map((p) => p.classList.contains("opacity-25"))).toEqual([false, true, false, true]);
  });
});

describe("Graph", () => {
  const app = ['root = App("Flats", [g])', 'g = Graph("Who manages what", [k1, k2])', 'k1 = Link("i1", "i3", "same landlord as")', 'k2 = Link("i2", "i4", "next door to")'];
  it("highlights what the picked one connects to and lists how", () => {
    show(app);
    const near = () => [...part("graph").querySelectorAll("[data-near]")].map((n) => n.getAttribute("aria-label"));
    expect(near()).toEqual(["Old Mill"]);
    expect(part("graph").textContent).toContain("same landlord as Old Mill");
    fireEvent.click(screen.getByRole("button", { name: "Tower 9", pressed: false }));
    expect(near()).toEqual(["Park Side"]);
    expect(part("graph").textContent).toContain("Park Side next door to");
  });
});

describe("Board", () => {
  it("moves a card to the next column and remembers it", () => {
    show(['root = App("Flats", [b])', `b = Board("Viewing", ${ALL}, ["Maybe", "Visit", "Booked"], ["rent"])`]);
    const column = (name: string) => [...screen.getByRole("region", { name }).querySelectorAll("[data-card]")].map((c) => c.querySelector("button")!.textContent);
    expect(column("Maybe")).toEqual(["Lake View", "Park Side", "Old Mill", "Tower 9"]);
    fireEvent.click(screen.getByRole("button", { name: "Move Old Mill to Visit" }));
    expect(save).toHaveBeenLastCalledWith("Board.b", { i3: 1 });
    expect(column("Maybe")).toEqual(["Lake View", "Park Side", "Tower 9"]);
    expect(column("Visit")).toEqual(["Old Mill"]);
    expect((screen.getByRole("button", { name: "Move Lake View back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Put everything back/ }));
    expect(save).toHaveBeenLastCalledWith("Board.b", {});
  });
});

describe("Calculator", () => {
  it("multiplies each price by the quantity, cheapest first, and marks what's over budget", () => {
    show(['root = App("Flats", [c])', `c = Calculator("A year's rent", ${ALL}, "rent", "month", 12)`]);
    const totals = () => [...part("calculator").querySelectorAll("[data-total]")].map((t) => t.textContent);
    expect(totals()).toEqual(["₹2,40,000", "₹3,36,000", "₹4,20,000", "₹6,00,000"]);
    fireEvent.change(screen.getByPlaceholderText("No limit"), { target: { value: "400000" } });
    expect(save).toHaveBeenLastCalledWith("Calculator.c", { qty: 12, budget: 400000 });
    expect(within(part("calculator")).getByText("2 of 4 within budget")).toBeTruthy();
    expect([...part("calculator").querySelectorAll("li")].map((li) => li.hasAttribute("data-over"))).toEqual([false, false, true, true]);
    expect(within(part("calculator")).getByText("over by ₹20,000")).toBeTruthy();
  });
  it("restores the saved quantity", () => {
    show(['root = App("Flats", [c])', `c = Calculator("Rent", ${ALL}, "rent", "month", 12)`], { "Calculator.c": { qty: 6, budget: null } });
    expect([...part("calculator").querySelectorAll("[data-total]")].map((t) => t.textContent)[0]).toBe("₹1,20,000");
  });
});

describe("Itinerary", () => {
  it("gives a moved stop the time of the slot it lands in", () => {
    show(['root = App("Day", [p])', "p = Itinerary([d])", 'd = Day("Saturday", [s1, s2])', 's1 = Stop("9:00", "i1", "")', 's2 = Stop("11:00", "i2", "")']);
    const times = () => [...document.querySelectorAll("[data-stop]")].map((s) => [s.querySelector("button")!.textContent, s.querySelector("[data-time]")?.textContent]);
    expect(times()).toEqual([
      ["Lake View", "9:00"],
      ["Park Side", "11:00"],
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: "Move earlier" })[1]!);
    expect(times()).toEqual([
      ["Park Side", "9:00"],
      ["Lake View", "11:00"],
    ]);
    expect(document.querySelector("[data-time][title]")!.getAttribute("title")).toBe("Was 11:00 before you moved it");
  });
});
