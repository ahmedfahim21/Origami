import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { z } from "zod";

import type { claudeJson, ClaudeJsonRequest } from "../claude/client";
import type { ChatRequest } from "../sarvam/client";
import { MODELS } from "../sarvam/models";
import type { AppData, Idea, TabDoc } from "../types";
import { addTab, buildAppData, type FoundItem, nextTabId, refreshTab, withPictures } from "./appData";
import { composeApp, type ComposeEvent, type Deps, extractItems, refineApp, stripFences, suggestIdeas } from "./pipeline";
import { parseIdeas, toKey } from "./schemas";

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

const GOOD = 'root = App("Pick", [rank, take])\nrank = Ranker(["i1", "i2"], [c])\nc = Criterion("price", 5)\ntake = Take("Get i2.", ["i2"])';
const BAD = 'root = App("Pick", [table])\ntable = CompareTable(["i7"], ["price"])';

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
const run = async (gen: AsyncGenerator<ComposeEvent>) => { const out: ComposeEvent[] = []; for await (const e of gen) out.push(e); return out; };

beforeEach(() => { calls.length = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("suggestIdeas", () => {
  const raw = { ...idea, fields: [{ ...idea.fields[0], key: "Price (INR)" }] };
  const asked: ClaudeJsonRequest<z.ZodType>[] = [];
  const claudeSays = (reply: unknown) => (async (req: ClaudeJsonRequest<z.ZodType>) => {
    asked.push(req);
    return req.schema.parse(reply);
  }) as unknown as typeof claudeJson;
  beforeEach(() => void (asked.length = 0));

  it("asks Claude, and returns usable ideas with clean keys", async () => {
    expect(await suggestIdeas(tabs, { ask: claudeSays({ ideas: [raw] }) })).toEqual([{ ...idea, fields: [{ ...idea.fields[0], key: "priceINR" }] }]);
    expect(asked[0]).toMatchObject({ effort: "low", tag: "ideas" });
    expect(asked[0]!.user).toContain("TAB t1: Tab t1\nPrice ₹99,900");
  });
  it("puts what the user asked for first", async () => {
    await suggestIdeas(tabs, { goal: "cheapest one", ask: claudeSays({ ideas: [] }) });
    expect(asked[0]!.user).toContain("They say what they want: cheapest one\nPut the app that does exactly this first.");
  });
  it("returns nothing for unrelated tabs", async () => expect(await suggestIdeas(tabs, { ask: claudeSays({ ideas: [] }) })).toEqual([]));
  it("fails loudly on the wrong shape", async () => expect(suggestIdeas(tabs, { ask: claudeSays({ nope: 1 }) })).rejects.toThrow());
});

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
    expect(next.items[0]!.facts).toEqual({ price: ram("₹1", "t1.1"), weight: { ...ram("199 g", "t2.1"), was: "207 g" } });
    expect(missing).toEqual([]);
  });
});

describe("refreshTab", () => {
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

describe("composeApp", () => {
  it("streams, checks and finishes", async () => {
    expect(await run(composeApp(data, { deps: fakes(GOOD) }))).toEqual([
      { type: "delta", text: GOOD.slice(0, 10) },
      { type: "delta", text: GOOD.slice(10) },
      { type: "done", program: GOOD, repaired: false },
    ]);
  });
  it("repairs once, telling the model what was wrong", async () => {
    const events = await run(composeApp(data, { deps: fakes(BAD, GOOD) }));
    expect(events.at(-2)).toMatchObject({ type: "repairing" });
    expect(events.at(-1)).toEqual({ type: "done", program: GOOD, repaired: true });
    expect(calls[1]!.messages.at(-1)!.content).toContain('no item "i7"');
  });
  it("gives up after one repair", async () => {
    const events = await run(composeApp(data, { deps: fakes(BAD, BAD) }));
    expect(events.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("came back broken") });
  });
  it("reports a failed call", async () => {
    expect(await run(composeApp(data, { deps: fakes(new Error("boom")) }))).toEqual([{ type: "error", message: "boom" }]);
  });
  it("accepts a fenced program", async () => {
    expect((await run(composeApp(data, { deps: fakes(`\`\`\`openui-lang\n${GOOD}\n\`\`\``) }))).at(-1)).toEqual({ type: "done", program: GOOD, repaired: false });
  });
});

describe("refineApp", () => {
  it("changes only what the patch names", async () => {
    const events = await run(refineApp(data, GOOD, "change the advice", { deps: fakes('take = Take("Get i1 instead.", ["i1"])') }));
    const done = events.at(-1);
    if (done?.type !== "done") throw new Error("not done");
    const before = new Set(GOOD.split("\n"));
    const after = done.program.split("\n");
    expect(after.filter((l) => !before.has(l))).toEqual(['take = Take("Get i1 instead.", ["i1"])']);
    expect([...before].filter((l) => !after.includes(l))).toEqual(['take = Take("Get i2.", ["i2"])']);
  });
});

describe("helpers", () => {
  it("strips only a whole fence", () => {
    expect(stripFences("```\na\n```")).toBe("a");
    expect(stripFences("a ``` b")).toBe("a ``` b");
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
    { id: "t2", images: [{ src: "https://b.test/share.jpg", alt: "Kema" }] },
  ];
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
