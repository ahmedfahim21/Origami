import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { z } from "zod";

import type { claudeJson, ClaudeJsonRequest } from "../claude/client";
import type { ChatRequest } from "../sarvam/client";
import { MODELS } from "../sarvam/models";
import type { AppData, Idea, TabDoc } from "../types";
import { addTab, buildAppData, type FoundItem, nextTabId, refreshTab, withPictures } from "./appData";
import { sourceIssues, taskProfile } from "./context";
import { type Deps, extractItems } from "./pipeline";
import { ideasSchema, parseIdeas, toJsonSchema, toKey } from "./schemas";

const idea: Idea = {
  kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop",
  fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }],
  suggestions: ["Rank by price"],
};
const tab = (id: string, price: string): TabDoc => ({ id, url: `https://${id}.test/`, title: `Tab ${id}`, blocks: [{ id: `${id}.1`, text: `Price ${price}` }] });
const tabs = [tab("t1", "₹99,900"), tab("t2", "₹84,990")];
const fact = (text: string, num: number, block: string) => ({ text, num, blockIds: [block], quote: text, confirmed: true });
const data = buildAppData(idea, tabs, [
  { tabId: "t1", name: "Air", facts: { price: fact("₹99,900", 99900, "t1.1") } },
  { tabId: "t2", name: "Zen", facts: { price: fact("₹84,990", 84990, "t2.1") } },
]);

const calls: ChatRequest[] = [];
/** Replies in order; a stream comes out in two chunks. */
const fakes = (...replies: (string | Error)[]): Deps => {
  const next = (req: ChatRequest) => {
    calls.push(req);
    const r = replies.shift();
    if (r === undefined) throw new Error("no reply left");
    if (r instanceof Error) throw r;
    return r;
  };
  return {
    chatJson: (async (req: ChatRequest, parse: (v: unknown) => unknown) => ({ value: parse(JSON.parse(next(req))), usage: null })) as Deps["chatJson"],
    chatStream: async function* (req: ChatRequest) {
      const text = next(req);
      yield text.slice(0, 10);
      yield text.slice(10);
    },
  };
};

beforeEach(() => { calls.length = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("parseIdeas", () => {
  it("drops repeats, empty ideas and extras, and units on text", () => {
    const f = { key: "colour", label: "Colour", kind: "text", unit: "x", better: "lower" };
    const one = { ...idea, fields: [f, f] };
    const out = parseIdeas({ ideas: [{ ...idea, fields: [] }, one, one, one, one] });
    expect(out).toHaveLength(3);
    expect(out[0]!.fields).toEqual([{ key: "colour", label: "Colour", kind: "text", unit: null, better: null }]);
  });
  it("makes keys safe", () => {
    expect(toKey("Battery life")).toBe("batteryLife");
    expect(toKey("5g")).toBe("f5g");
    expect(toKey("कीमत")).toBe("f");
  });
});

describe("extractItems", () => {
  const reply = (text: string, num: number | null) => JSON.stringify({ items: [{ name: " Air ", facts: [{ field: "price", text, num, blocks: ["t1.1"] }] }] });
  it("prefers verified duplicates and drops empty items", async () => {
    const facts = ["₹12", "₹99,900"].map((text) => ({ field: "price", text, num: 99900, blocks: ["t1.1"] }));
    const items = [{name: "Air", facts}, {name: "", facts}, {name: "Empty", facts: []}];
    expect(await extractItems(tabs[0]!, idea, { deps: fakes(JSON.stringify({items})) })).toEqual([
      { tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], quote: "Price ₹99,900", confirmed: true } } },
    ]);
  });
  it("returns checked facts", async () => {
    expect(await extractItems(tabs[0]!, idea, { deps: fakes(reply("₹99,900", 99900)) })).toEqual([
      { tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], quote: "Price ₹99,900", confirmed: true } } },
    ]);
    expect(calls[0]!.messages[1]!.content).toContain("[t1.1] Price ₹99,900");
  });
  it("marks what the page doesn't say", async () => {
    const [item] = await extractItems(tabs[0]!, idea, { deps: fakes(reply("₹10", 10)) });
    expect(item!.facts.price).toEqual({ text: "₹10", num: null, blockIds: [], quote: null, confirmed: false });
  });
  it("rejects a field that wasn't asked for", async () => {
    const bad = JSON.stringify({ items: [{ name: "A", facts: [{ field: "ram", text: "x", num: null, blocks: [] }] }] });
    await expect(extractItems(tabs[0]!, idea, { deps: fakes(bad) })).rejects.toThrow();
  });
});

describe("buildAppData", () => {
  it("numbers items and leaves page text behind", () => {
    expect(data.items.map((i) => i.id)).toEqual(["i1", "i2"]);
    expect(data.tabs).toEqual([{ id: "t1", url: "https://t1.test/", title: "Tab t1" }, { id: "t2", url: "https://t2.test/", title: "Tab t2" }]);
  });
});

describe("buildAppData with repeated names", () => {
  it("adds the site, only to the ones that clash", () => {
    const site = [{ ...tab("t1", "₹1"), url: "https://www.neon.com/pricing" }, { ...tab("t2", "₹2"), url: "https://supabase.com/pricing" }];
    const found = [{ tabId: "t1", name: "Free", facts: {} }, { tabId: "t2", name: "free", facts: {} }, { tabId: "t2", name: "Team", facts: {} }];
    expect(buildAppData(idea, site, found).items.map((i) => i.name)).toEqual(["Free (neon.com)", "free (supabase.com)", "Team"]);
  });
});

describe("buildAppData with the same thing on two pages", () => {
  const two = [tab("t1", "₹1"), tab("t2", "₹2")];
  const ram = (text: string, block: string, confirmed = true) => ({ ...fact(text, Number.parseInt(text), block), confirmed });
  it("makes one item, with facts from both pages", () => {
    const found: FoundItem[] = [
      { tabId: "t1", name: "Google Pixel 10 Pro", facts: { price: ram("₹1", "t1.1"), ram: ram("16 GB", "t1.1", false) } },
      { tabId: "t2", name: "google pixel 10 pro", facts: { ram: ram("16 GB", "t2.1"), weight: ram("207 g", "t2.1") } },
      { tabId: "t2", name: "Apple iPhone 17 Pro", facts: {} },
    ];
    const built = buildAppData(idea, two, found);
    expect(built.items).toEqual([
      { id: "i1", tabId: "t1", name: "Google Pixel 10 Pro", facts: { price: ram("₹1", "t1.1"), ram: ram("16 GB", "t2.1"), weight: ram("207 g", "t2.1") } },
      { id: "i2", tabId: "t2", name: "Apple iPhone 17 Pro", facts: {} },
    ]);
    expect(found[0]!.facts).not.toHaveProperty("weight");
  });
  it("refreshes each value from the page it came from", () => {
    const built = buildAppData(idea, two, [
      { tabId: "t1", name: "Google Pixel 10 Pro", facts: { price: ram("₹1", "t1.1") } },
      { tabId: "t2", name: "Google Pixel 10 Pro", facts: { weight: ram("207 g", "t2.1") } },
    ]);
    const { data: next, missing } = refreshTab(built, "t2", [{ tabId: "t2", name: "Google Pixel 10 Pro", facts: { weight: ram("199 g", "t2.1"), price: ram("₹9", "t2.1") } }]);
    expect(next.items[0]!.facts).toEqual({ price: { ...ram("₹1", "t1.1"), alternatives: [{ tabId: "t2", text: "₹9", quote: ram("₹9","t2.1").quote }] }, weight: { ...ram("199 g", "t2.1"), was: "207 g" } });
    expect(missing).toEqual([]);
  });
});

describe("refreshTab", () => {
  it("never overwrites the only item with a different variant", () => {
    const next = refreshTab(data, "t1", [{ tabId: "t1", name: "Air Pro 256GB", facts: price("₹1", 1) }]);
    expect(next).toEqual({ data, missing: [data.items[0]!.id] });
  });
  const price = (text: string, num: number) => ({ price: fact(text, num, "t1.1") });
  it("updates a changed value, remembers the old one, and touches nothing else", () => {
    const { data: next, missing } = refreshTab(data, "t1", [{ tabId: "t1", name: "air", facts: price("₹89,900", 89900) }]);
    expect(next.items[0]).toEqual({ id: "i1", tabId: "t1", name: "Air", facts: { price: { ...fact("₹89,900", 89900, "t1.1"), was: "₹99,900" } } });
    expect(next.items[1]).toBe(data.items[1]);
    expect(next.idea).toBe(data.idea);
    expect(missing).toEqual([]);
    expect(data.items[0]!.facts.price!.text).toBe("₹99,900");
  });
  it("leaves an unchanged value unmarked and clears an old mark", () => {
    const once = refreshTab(data, "t1", [{ tabId: "t1", name: "Air", facts: price("₹89,900", 89900) }]).data;
    const twice = refreshTab(once, "t1", [{ tabId: "t1", name: "Air", facts: price("₹89,900", 89900) }]).data;
    expect(twice.items[0]!.facts.price).not.toHaveProperty("was");
  });
  it("matches a renamed item when the tab has only one", () => {
    const { data: next, missing } = refreshTab(data, "t1", [{ tabId: "t1", name: "MacBook Air", facts: price("₹1", 1) }]);
    expect(next.items[0]).toMatchObject({ id: "i1", name: "Air", facts: { price: { text: "₹1", was: "₹99,900" } } });
    expect(missing).toEqual([]);
  });
  it("keeps what it had when the page no longer shows it", () => {
    const gone = refreshTab(data, "t1", []);
    expect(gone.data.items).toEqual(data.items);
    expect(gone.missing).toEqual(["i1"]);
    const blank = refreshTab(data, "t1", [{ tabId: "t1", name: "Air", facts: {} }]);
    expect(blank.data.items[0]!.facts.price!.text).toBe("₹99,900");
  });
  it("doesn't replace a confirmed value with one it can't confirm", () => {
    const bad = { price: { text: "₹5", num: null, blockIds: [], quote: null, confirmed: false } };
    expect(refreshTab(data, "t1", [{ tabId: "t1", name: "Air", facts: bad }]).data.items[0]!.facts.price!.text).toBe("₹99,900");
  });
});

describe("addTab", () => {
  const tab3 = { id: "t3", url: "https://www.zen.test/pro", title: "Zen Pro" };
  it("adds the page and its items with the next ids, leaving the rest alone", () => {
    const found: FoundItem[] = [{ tabId: "x", name: "Zen Pro", facts: { price: fact("₹1,20,000", 120000, "t3.1") } }, { tabId: "x", name: "Air", facts: {} }];
    const { data: after, added } = addTab(data, tab3, found);
    expect(added).toEqual(["i3", "i4"]);
    expect(after.tabs).toEqual([...data.tabs, tab3]);
    expect(after.items.slice(0, 2)).toEqual(data.items);
    expect(after.items.slice(2)).toEqual([
      { id: "i3", tabId: "t3", name: "Zen Pro", facts: { price: fact("₹1,20,000", 120000, "t3.1") } },
      { id: "i4", tabId: "t3", name: "Air (zen.test)", facts: {} },
    ]);
    expect(after.idea).toBe(data.idea);
  });
  it("refuses a page that's already in", () => {
    expect(() => addTab(data, { ...tab3, url: data.tabs[0]!.url }, [])).toThrow("already in the app");
  });
  it("gives the next tab id", () => expect(nextTabId(data)).toBe("t3"));
});

describe("withPictures", () => {
  const withItems = (items: { tabId: string; name: string; image?: string | null }[]): AppData => ({
    idea: { kind: "plan", title: "T", pitch: "P", item: "place", fields: [] },
    tabs: [{ id: "t1", url: "https://a.test/", title: "A" }, { id: "t2", url: "https://b.test/", title: "B" }],
    items: items.map((i, n) => ({ id: `i${n + 1}`, facts: {}, ...i })),
  });
  const pages = [
    { id: "t1", images: [{ src: "https://a.test/share.jpg", alt: "Guide" }, { src: "https://a.test/castle.jpg", alt: "Osaka Castle Park at dusk" }] },
    { id: "t2", images: [{ src: "https://b.test/share.jpg", alt: "Kema", share: true }] },
  ];
  it("takes the strongest match and never substitutes the first unrelated inline photo", () => {
    const before = withItems([{ tabId: "t1", name: "Pink City Jaipur" }]);
    const pictures = [{ src: "https://a.test/city.jpg", alt: "Pink City" }, { src: "https://a.test/jaipur.jpg", alt: "Pink City Jaipur" }];
    expect(withPictures(before, [{ id: "t1", images: pictures }]).items).toEqual([{ ...before.items[0], image: pictures[1]!.src }]);
    expect(withPictures(before, pages).items).toEqual([{ ...before.items[0], image: null }]);
  });
  it("gives each item the picture its own page names it in, or its page's share image when the page is only about it", () => {
    const before = withItems([{ tabId: "t1", name: "Osaka Castle Park" }, { tabId: "t1", name: "Expo Park" }, { tabId: "t2", name: "Kema Sakuranomiya" }]);
    const out = withPictures(before, pages);
    expect(out.items.map((i) => i.image)).toEqual(["https://a.test/castle.jpg", null, "https://b.test/share.jpg"]);
    expect(out.items.map(({ image: _, ...rest }) => rest)).toEqual(before.items);
    expect({ ...out, items: before.items }).toEqual(before);
  });
  it("keeps a picture an item already has, and never borrows one from another page", () => {
    const out = withPictures(withItems([{ tabId: "t1", name: "Kema", image: "https://x.test/k.jpg" }, { tabId: "t2", name: "Osaka Castle Park" }]), pages);
    expect(out.items.map((i) => i.image)).toEqual(["https://x.test/k.jpg", "https://b.test/share.jpg"]);
  });
  it("leaves items from pages it wasn't given untouched", () => {
    const before = withItems([{ tabId: "t1", name: "Osaka Castle Park" }, { tabId: "t2", name: "Kema" }]);
    const out = withPictures(before, [pages[1]!]);
    expect(out.items[0]).toBe(before.items[0]);
    expect(out.items[1]!.image).toBe("https://b.test/share.jpg");
  });
});

it("requires a surface on the wire and preserves only usable OpenUI instructions", () => {
  const schema = JSON.stringify(toJsonSchema(ideasSchema));
  expect(schema).toMatch(/"required":\[[^\]]*"suggestions","surface"\]/);
  const surface = 'root = Workspace("compare", "price")';
  for (const value of [surface, 'Workspace("compare", "price")', 'root=Workspace("compare","price")']) {
    expect(parseIdeas({ ideas: [{ ...idea, surface: value }] })).toEqual([{ ...idea, surface }]);
  }
  expect(parseIdeas({ ideas: [{ ...idea, surface: surface + "\ncall = Run()" }] })).toEqual([idea]);
  expect(parseIdeas({ ideas: [{ ...idea, surface: 'root = Workspace("compare", "unknown")' }] })).toEqual([idea]);
});

describe("source review", () => {
  it("keeps two prices with evidence, then clears the conflict when the second agrees", () => {
    const a = { tabId: "t1", name: "iPhone 16", facts: { price: fact("₹59,900", 59900, "t1.1") } };
    const b = { tabId: "t2", name: "iPhone 16", facts: { price: fact("₹54,900", 54900, "t2.1") } };
    const built = buildAppData(idea, tabs, [a,b]);
    const expected = { ...a.facts.price, alternatives: [{ tabId: "t2", text: "₹54,900", quote: "₹54,900" }] };
    expect(built.items).toEqual([{ ...a, id: "i1", facts: { price: expected } }]);
    expect(sourceIssues(built)).toEqual(["iPhone 16 · Price differs across sources (₹59,900 / ₹54,900)"]);
    const resolved = refreshTab(built, "t2", [{ ...b, facts: { price: fact("₹59,900",59900,"t2.1") } }]);
    expect(resolved).toEqual({ data: { ...built, items: [{ ...a, id: "i1" }] }, missing: [] });
    expect(built.items[0]!.facts.price).toEqual(expected);
    expect(sourceIssues(resolved.data)).toEqual([]);
  });

  it("surfaces duplicate names, unsupported fields and stale prices independently", () => {
    const copy = structuredClone(data);
    copy.items[1] = { ...copy.items[1]!, name: "Air (t2.test)", facts: {} };
    expect(sourceIssues(copy, "2026-12-12T00:00:00Z", Date.parse("2026-12-13T00:01:00Z"))).toEqual([
      "Possible duplicate · Air (t2.test)", "1 value needs verification", "Prices were checked over a day ago. Recheck before deciding.",
    ]);
    expect(sourceIssues(data)).toEqual([]);
  });

  it("keeps packing tasks out of study and itinerary generation", () => {
    const packing = { ...data, idea: { ...idea, kind: "plan" as const, title: "Jaipur weekend packing checklist", pitch: "Trip prep" } };
    for (const goal of ["", "Make a packing list for my trip", "Jaipur packing checklist QA"]) {
      expect(taskProfile(packing, goal)).toEqual({
        name: "Action list", widget: "Checklist", guidance: expect.stringContaining("one checkable row per supplied task"),
      });
    }
  });

  const scenarios: [Idea["kind"], string, string, string[]][] = [
    ["learn","Recall","Focus",["Kannada from Notes","SQL flashcards","Chemistry quiz","Geography terms","Piano chords"]],
    ["decide","Shortlist","Snapshot",["iPhone vs Samsung","IIT NIT BITS","Bengaluru flats","Jio vs Airtel","Credit card fees"]],
    ["plan","Itinerary","Checklist",["Trip to Mysuru","Travel to Jaipur","Kerala itinerary","Pune route","Goa vacation"]],
    ["plan","Study schedule","Focus",["Coding interview prep","Study graphs","JEE revision","NEET exam","Guitar practice"]],
    ["plan","Ledger","Snapshot",["Group expenses","Split costs","Reimburse receipts","GST invoices","Unpaid bills"]],
    ["plan","Action list","Checklist",["Sprint backlog","Grocery list","Release tasks","Meeting follow-ups","Moving house","Meal prep"]],
  ];
  for (const [kind, name, widget, titles] of scenarios) {
    it.each(titles)("selects task controls and widget advice for %s", title => {
      const profile = taskProfile({ ...data, idea: { ...idea, item: "item", title, kind } });
      expect({ name: profile.name, widget: profile.widget }).toEqual({ name, widget });
      expect(profile.guidance.length).toBeGreaterThan(40);
      if (name === "Itinerary") expect(profile.guidance).toContain("Do not invent coordinates");
    });
  }
});
