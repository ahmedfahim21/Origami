import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatMessage, ChatRequest } from "../sarvam/client";
import { MODELS } from "../sarvam/models";
import type { Idea, TabDoc } from "../types";
import { buildAppData, composeApp, type ComposeEvent, type Deps, estimateTokens, extractItems, refineApp, stripFences, suggestIdeas } from "./pipeline";
import { parseIdeas, toKey } from "./schemas";

const idea: Idea = {
  kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop",
  fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }],
};
const tab = (id: string, price: string): TabDoc => ({ id, url: `https://${id}.test/`, title: `Tab ${id}`, blocks: [{ id: `${id}.1`, text: `Price ${price}` }] });
const tabs = [tab("t1", "₹99,900"), tab("t2", "₹84,990")];
const fact = (text: string, num: number, block: string) => ({ text, num, blockIds: [block], confirmed: true });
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
  it("returns usable ideas with clean keys", async () => {
    expect(await suggestIdeas(tabs, { deps: fakes(JSON.stringify({ ideas: [raw] })) })).toEqual([{ ...idea, fields: [{ ...idea.fields[0], key: "priceINR" }] }]);
    expect(calls[0]!.model).toBe(MODELS.conversations);
    expect(calls[0]!.messages[1]!.content).toContain("TAB t1: Tab t1\nPrice ₹99,900");
  });
  it("returns nothing for unrelated tabs", async () => expect(await suggestIdeas(tabs, { deps: fakes('{"ideas":[]}') })).toEqual([]));
  it("fails loudly on the wrong shape", async () => expect(suggestIdeas(tabs, { deps: fakes('{"nope":1}') })).rejects.toThrow());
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
      { tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], confirmed: true } } },
    ]);
    expect(calls[0]!.messages[1]!.content).toContain("[t1.1] Price ₹99,900");
  });
  it("marks what the page doesn't say", async () => {
    const [item] = await extractItems(tabs[0]!, idea, { deps: fakes(reply("₹10", 10)) });
    expect(item!.facts.price).toEqual({ text: "₹10", num: null, blockIds: [], confirmed: false });
  });
  it("rejects a field that wasn't asked for", async () => {
    const bad = JSON.stringify({ items: [{ name: "A", facts: [{ field: "ram", text: "x", num: null, blocks: [] }] }] });
    await expect(extractItems(tabs[0]!, idea, { deps: fakes(bad) })).rejects.toThrow();
  });
  it("sends a long page to the model that can hold it", async () => {
    const long = { ...tabs[0]!, blocks: [{ id: "t1.1", text: "क".repeat(30_000) }] };
    await extractItems(long, idea, { deps: fakes('{"items":[]}') });
    expect(calls[0]!.model).toBe(MODELS.deepseekFlash);
  });
});

describe("buildAppData", () => {
  it("numbers items and leaves page text behind", () => {
    expect(data.items.map((i) => i.id)).toEqual(["i1", "i2"]);
    expect(data.tabs).toEqual([{ id: "t1", url: "https://t1.test/", title: "Tab t1" }, { id: "t2", url: "https://t2.test/", title: "Tab t2" }]);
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
  it("counts Indian scripts as heavier", () => {
    const m = (content: string): ChatMessage[] => [{ role: "user", content }];
    expect(estimateTokens(m("a".repeat(35)))).toBe(10);
    expect(estimateTokens(m("क".repeat(35)))).toBe(35);
  });
});
