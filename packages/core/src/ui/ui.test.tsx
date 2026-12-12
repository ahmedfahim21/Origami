// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppData, Fact } from "../types";
import { AppView, type AppHost } from "./index";
import { findPlace } from "./show";

const fact = (text: string, num: number | null, confirmed = true): Fact => ({ text, num, blockIds: confirmed ? ["t1.1"] : [], quote: confirmed ? `Price ${text}` : null, confirmed });
const data: AppData = {
  idea: {
    kind: "decide",
    title: "Which laptop",
    pitch: "Pick one",
    item: "laptop",
    fields: [
      { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" },
      { key: "battery", label: "Battery", kind: "number", unit: "hours", better: "higher" },
      { key: "colour", label: "Colour", kind: "text", unit: null, better: null },
    ],
  },
  tabs: [{ id: "t1", url: "https://www.shop.test/air", title: "Air" }, { id: "t2", url: "https://zen.test/", title: "Zen" }],
  items: [
    { id: "i1", tabId: "t1", name: "Air", facts: { price: fact("₹99,900", 99900), battery: fact("18 hours", 18), colour: fact("Silver", null) } },
    { id: "i2", tabId: "t2", name: "Zen", facts: { price: { ...fact("₹84,990", 84990), was: "₹89,990" }, battery: fact("9 hours", 9), colour: fact("Blue", null, false) } },
  ],
};

const openSource = vi.fn<AppHost["openSource"]>();
const save = vi.fn<AppHost["save"]>();
function Page({ program, streaming = false, start = {} }: { program: string; streaming?: boolean; start?: Record<string, unknown> }) {
  const [saved, setSaved] = useState(start);
  return (
    <AppView
      program={program}
      streaming={streaming}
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
const show = (lines: string[], opts: { streaming?: boolean; start?: Record<string, unknown> } = {}) => render(<Page program={lines.join("\n")} {...opts} />);
const names = () => screen.getAllByRole("listitem").map((li) => within(li).getAllByRole("button")[0]!.textContent);

afterEach(() => {
  cleanup();
  openSource.mockReset();
  save.mockReset();
});

describe("Take", () => {
  it("fills in values and names, and labels it as opinion", () => {
    show(['root = App("Pick", [t])', 't = Take("Get {i2} at {i2.price}.", ["i2"])']);
    expect(screen.getByRole("heading", { name: "Pick" })).toBeTruthy();
    expect(screen.getByText(/an AI opinion, not a fact from the pages/)).toBeTruthy();
    expect(document.querySelector("[data-part=take]")!.textContent).toContain("Get Zen at ₹84,990 was ₹89,990.");
  });
  it("opens the source of a value", () => {
    show(['root = App("Pick", [t])', 't = Take("{i1.price}", ["i1"])']);
    fireEvent.click(screen.getByRole("button", { name: "₹99,900" }));
    expect(openSource).toHaveBeenCalledExactlyOnceWith({ url: "https://www.shop.test/air", quote: "Price ₹99,900", value: "₹99,900" });
  });
  it("opens the page of an item", () => {
    show(['root = App("Pick", [t])', 't = Take("{i1}", ["i1"])']);
    fireEvent.click(screen.getByRole("button", { name: "Air" }));
    expect(openSource).toHaveBeenCalledExactlyOnceWith({ url: "https://www.shop.test/air", quote: null, value: null });
  });
  it("marks a value it couldn't confirm", () => {
    show(['root = App("Pick", [t])', 't = Take("{i2.colour}", ["i2"])']);
    expect(screen.getByRole("button", { name: "Blue (unconfirmed)" })).toBeTruthy();
  });
  it("hides a half-streamed token", () => {
    show(['root = App("Pick", [t])', 't = Take("Costs {i1.pr'], { streaming: true });
    expect(document.body.textContent).not.toContain("{");
  });
});

describe("Ranker", () => {
  const lines = ['root = App("Pick", [r])', 'r = Ranker(["i1", "i2"], [c1, c2])', 'c1 = Criterion("price", 5)', 'c2 = Criterion("battery", 1)'];
  it("ranks by the model's weights to start", () => {
    show(lines);
    expect(names()).toEqual(["Zen", "Air"]);
  });
  it("re-ranks when a slider moves, and saves only that", () => {
    show(lines);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Price" }), { key: "Home" });
    expect(names()).toEqual(["Air", "Zen"]);
    expect(save).toHaveBeenCalledExactlyOnceWith("Ranker.r", { weights: { price: 0 }, limits: {} });
  });
  it("rules out what breaks a limit", () => {
    show(lines);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Rule out Battery below" }), { target: { value: "12" } });
    expect(names()).toEqual(["Air", "Zen"]);
    expect(screen.getByText("Ruled out on battery")).toBeTruthy();
  });
  it("comes back as the user left it", () => {
    show(lines, { start: { "Ranker.r": { weights: { price: 0, battery: 5 }, limits: {} } } });
    expect(names()).toEqual(["Air", "Zen"]);
  });
});

describe("CompareTable", () => {
  const rows = () => screen.getAllByRole("rowheader").map((c) => c.textContent);
  it("sorts up, then down, then back", () => {
    show(['root = App("Pick", [t])', 't = CompareTable(["i1", "i2"], ["price", "battery"])']);
    const price = screen.getByRole("button", { name: "Price (₹)" });
    expect(rows()).toEqual(["Air", "Zen"]);
    fireEvent.click(price);
    expect(rows()).toEqual(["Zen", "Air"]);
    fireEvent.click(price);
    expect(rows()).toEqual(["Air", "Zen"]);
    fireEvent.click(price);
    expect(rows()).toEqual(["Air", "Zen"]);
  });
  it("marks the best of each column", () => {
    show(['root = App("Pick", [t])', 't = CompareTable(["i1", "i2"], ["price", "battery", "colour"])']);
    expect([...document.querySelectorAll("[data-best]")].map((c) => c.textContent)).toEqual(["18 hours", "₹84,990 was ₹89,990"]);
  });
});

describe("Itinerary", () => {
  const lines = ['root = App("Trip", [p])', "p = Itinerary([d1, d2])", 'd1 = Day("One", [s1, s2])', 'd2 = Day("Two", [s3])', 's1 = Stop("9am", "i1", "go")', 's2 = Stop("2pm", "i2", "")', 's3 = Stop("9am", "i2", "")'];
  it("moves a stop, and saves where", () => {
    show(lines);
    fireEvent.click(screen.getAllByRole("button", { name: "Move later" })[0]!);
    expect(save).toHaveBeenCalledExactlyOnceWith("Itinerary.p", [{ day: "d1", stops: ["s2", "s1"] }, { day: "d2", stops: ["s3"] }]);
  });
  it("can't move past either end", () => {
    show(lines);
    expect((screen.getAllByRole("button", { name: "Move earlier" })[0] as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getAllByRole("button", { name: "Move later" })[2] as HTMLButtonElement).disabled).toBe(true);
  });
  it("drags a stop to another day", () => {
    show(lines);
    const dataTransfer = { effectAllowed: "" };
    fireEvent.dragStart(document.querySelectorAll("[data-stop]")[0]!, { dataTransfer });
    fireEvent.drop(document.querySelectorAll("[data-day]")[1]!, { dataTransfer });
    expect(save).toHaveBeenCalledExactlyOnceWith("Itinerary.p", [{ day: "d1", stops: ["s2"] }, { day: "d2", stops: ["s3", "s1"] }]);
  });
});

describe("Checklist", () => {
  it("ticks and unticks", () => {
    show(['root = App("Trip", [l])', 'l = Checklist("Pack", [c1, c2])', 'c1 = Check("Water", "i1")', 'c2 = Check("Hat", "i1")']);
    const box = screen.getByRole("checkbox", { name: "Water" });
    fireEvent.click(box);
    expect(save).toHaveBeenLastCalledWith("Checklist.l", ["c1"]);
    expect(screen.getByText("1 of 2")).toBeTruthy();
    fireEvent.click(box);
    expect(save).toHaveBeenLastCalledWith("Checklist.l", []);
  });
});

describe("Budget", () => {
  it("adds up as quantities change", () => {
    show(['root = App("Trip", [b])', 'b = Budget("Cost", [l1, l2])', 'l1 = BudgetLine("i1", "price", 1)', 'l2 = BudgetLine("i2", "price", 0)']);
    const total = () => document.querySelector("[data-total]")!.textContent;
    expect(total()).toBe("Total₹99,900");
    fireEvent.click(screen.getByRole("button", { name: "More Zen" }));
    expect(total()).toBe("Total₹1,84,890");
    expect(save).toHaveBeenLastCalledWith("Budget.b", { l2: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Fewer Zen" }));
    expect((screen.getByRole("button", { name: "Fewer Zen" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Quiz", () => {
  it("marks answers and keeps score", () => {
    show(['root = App("Learn", [z])', "z = Quiz([q1, q2])", 'q1 = Mcq("Cheapest?", ["Air", "Zen"], 1, "It costs {i2.price}.", "i2")', 'q2 = Mcq("Lasts?", ["Air now", "Zen now"], 0, "18 hours.", "i1")']);
    fireEvent.click(screen.getByRole("button", { name: "Zen" }));
    expect(screen.getByRole("status").textContent).toBe("1 right of 1 answered");
    expect(document.body.textContent).toContain("It costs ₹84,990");
    fireEvent.click(screen.getByRole("button", { name: "Zen now" }));
    expect(screen.getByRole("status").textContent).toBe("1 right of 2 answered");
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("Flashcards", () => {
  it("flips and moves on", () => {
    show(['root = App("Learn", [f])', "f = Flashcards([c1, c2])", 'c1 = Card("Q one", "A one", "i1")', 'c2 = Card("Q two", "A two", "i2")']);
    expect(screen.queryByText("A one")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
    expect(screen.getByText("A one")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next card" }));
    expect(screen.getByText("Q two")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next card" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Timeline and Section", () => {
  it("shows events in order", () => {
    show(['root = App("Learn", [s])', 's = Section("History", [t])', 't = Timeline("Events", [m1, m2])', 'm1 = Moment("1905", "First", "i1")', 'm2 = Moment("{i2.price}", "Second", "i2")']);
    expect(screen.getByRole("heading", { name: "History" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["1905First Air", "₹84,990 was ₹89,990Second Zen"]);
  });
});

describe("new parts", () => {
  it("Gallery shows each item's picture, values and note, with a placeholder when there's no picture", () => {
    const pictured = { ...data, items: [{ ...data.items[0]!, image: "https://www.shop.test/air.jpg" }, data.items[1]!] };
    render(<AppView program={['root = App("Look", [g])', 'g = Gallery("The two", ["price"], [a, b])', 'a = Tile("i1", "Light.")', 'b = Tile("i2", "")'].join("\n")} streaming={false} host={{ data: pictured, saved: {}, save, openSource }} />);
    const tiles = document.querySelectorAll("[data-tile]");
    expect(tiles).toHaveLength(2);
    expect(tiles[0]!.querySelector("img")!.getAttribute("src")).toBe("https://www.shop.test/air.jpg");
    expect(tiles[0]!.textContent).toBe("AirPrice₹99,900Light.");
    expect(tiles[1]!.querySelector("img[src^='https://zen']")).toBeNull();
    expect(tiles[1]!.textContent).toBe("ZenPrice₹84,990 was ₹89,990");
  });

  it("BarChart puts the best first", () => {
    show(['root = App("x", [c])', 'c = BarChart("Price", ["i1", "i2"], "price")']);
    expect([...document.querySelectorAll("[data-bar]")].map((b) => b.textContent)).toEqual(["Zen₹84,990 was ₹89,990", "Air₹99,900"]);
    expect(screen.getByText("Lower is better")).toBeTruthy();
  });

  it("Stats shows the big figures, linked to their source", () => {
    show(['root = App("x", [s])', 's = Stats("i1", ["price", "battery"])']);
    fireEvent.click(screen.getByRole("button", { name: "18 hours" }));
    expect(openSource).toHaveBeenCalledWith({ url: "https://www.shop.test/air", quote: "Price 18 hours", value: "18 hours" });
  });

  it("ProsCons fills in tokens on both sides", () => {
    show(['root = App("x", [p])', 'p = ProsCons("i2", ["Costs {i2.price}"], ["Only {i2.battery}"])']);
    const part = document.querySelector("[data-part=proscons]")!;
    expect(part.textContent).toBe("ZenGoodCosts ₹84,990 was ₹89,990Not so goodOnly 9 hours");
  });

  it("List splits a list fact into entries, copies them, and links its source", async () => {
    const recipe: AppData = {
      ...data,
      idea: { ...data.idea, fields: [...data.idea.fields, { key: "steps", label: "Steps", kind: "text", unit: null, better: null }] },
      items: [{ ...data.items[0]!, facts: { ...data.items[0]!.facts, steps: fact("1. Boil water; 2) Add oats; Stir", null) } }, data.items[1]!],
    };
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<AppView program={['root = App("x", [l])', 'l = List("Porridge", "i1", "steps", true)'].join("\n")} streaming={false} host={{ data: recipe, saved: {}, save, openSource }} />);
    const part = document.querySelector("[data-part=list]")!;
    expect([...part.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["1Boil water", "2Add oats", "3Stir"]);
    fireEvent.click(screen.getByRole("button", { name: "Copy Porridge" }));
    expect(writeText).toHaveBeenCalledWith("Porridge\n\n1. Boil water\n2. Add oats\n3. Stir");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("Tips opens the first tip, and one at a time", () => {
    show(['root = App("x", [t])', 't = Tips("Before you buy", [a, b])', 'a = Tip("Check the price", "{i1} is {i1.price}.", "i1")', 'b = Tip("Battery", "Zen lasts {i2.battery}.", "i2")']);
    expect(screen.getByText("₹99,900")).toBeTruthy();
    expect(screen.queryByText("9 hours")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Battery/ }));
    expect(screen.getByRole("button", { name: "9 hours" })).toBeTruthy();
  });

  it("Tabs show one tab at a time and remember the choice", () => {
    show(['root = App("x", [tabs])', "tabs = Tabs([a, b])", 'a = Tab("Air", [s1])', 's1 = Stats("i1", ["price"])', 'b = Tab("Zen", [s2])', 's2 = Stats("i2", ["price"])']);
    expect(screen.getByRole("tab", { name: "Air" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toContain("₹99,900");
    fireEvent.click(screen.getByRole("tab", { name: "Zen" }));
    expect(screen.getByRole("tabpanel").textContent).toContain("₹84,990");
    expect(save).toHaveBeenCalledWith("Tabs.tabs", 1);
  });

  it("App header names the pages it was made from", () => {
    show(['root = App("Pick a laptop", [t])', 't = Take("Hi.", [])']);
    expect(screen.getByText(/Made from 2 pages/)).toBeTruthy();
    fireEvent.click(screen.getByTitle("zen.test"));
    expect(openSource).toHaveBeenCalledWith({ url: "https://zen.test/", quote: null, value: null });
  });
});

describe("findPlace", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("waits and asks again when the place service is busy, then reads the coordinates", async () => {
    vi.useFakeTimers();
    const replies = [new Response("busy", { status: 503 }), new Response(JSON.stringify({ features: [{ geometry: { coordinates: [135.52, 34.69] } }] }))];
    const fetchMock = vi.fn(async () => replies.shift()!);
    vi.stubGlobal("fetch", fetchMock);
    const got = findPlace("Osaka Castle, Osaka, Japan", new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await got).toEqual({ lon: 135.52, lat: 34.69 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith("https://photon.komoot.io/api/?limit=1&q=Osaka%20Castle%2C%20Osaka%2C%20Japan", expect.anything());
    vi.useRealTimers();
  });
  it("says so when it still can't, and gives null for a place it doesn't know", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad", { status: 400 })));
    await expect(findPlace("x", new AbortController().signal)).rejects.toThrow("Couldn't look up places on the map (400).");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ features: [] }))));
    expect(await findPlace("nowhere", new AbortController().signal)).toBeNull();
  });
});
