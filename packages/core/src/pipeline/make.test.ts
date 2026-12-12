import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatRequest } from "../sarvam/client";
import { passages } from "./prompts";
import { MODELS } from "../sarvam/models";
import type { TabDoc } from "../types";
import { makeApp, type MakeEvent, pickIdea } from "./make";
import type { Deps } from "./pipeline";
import { describePicture } from "./picture";
import type { ClaudeMessages } from "../claude/client";
import type { Allowed } from "../react/check";
import type { StreamText, Turn } from "../react/write";

const idea = {
  kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop",
  fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }],
  suggestions: ["Rank by price"],
};
const doc = (id: string, price: string): TabDoc => ({ id, url: `https://${id}.test/`, title: `Tab ${id}`, blocks: [{ id: `${id}.1`, text: `Price ${price}` }] });
const docs = [doc("t1", "₹99,900"), doc("t2", "₹84,990")];
const found = (name: string, text: string, num: number, block: string) => JSON.stringify({ items: [{ name, facts: [{ field: "price", text, num, blocks: [block] }] }] });
const PROGRAM = `import { useApp, Fact } from "origami";
export default function App() {
  const { items } = useApp();
  return <ul>{items.map((i) => <li key={i.id}>{i.name} <Fact item={i} field="price" /></li>)}</ul>;
}`;
const allowed: Allowed = { react: { names: new Set(["useState"]), defaultName: "React" }, origami: { names: new Set(["useApp", "Fact"]) } };
/** Stands in for Claude: streams the app in two pieces and records each turn. */
const turns: Turn[] = [];
const writer = (code: string): StreamText => async function* (turn) {
  turns.push(turn);
  yield code.slice(0, 12);
  yield code.slice(12);
};
const write = (code = PROGRAM) => ({ allowed, catalog: "catalog", stream: writer(code) });

const calls: ChatRequest[] = [];
/** Answers each call by what it's for, so parallel reads can finish in any order. */
const fakes = (answers: { ideas: string | Error; t1: string | Error; t2: string | Error }): Deps => {
  const pick = (req: ChatRequest) => {
    calls.push(req);
    const prompt = JSON.stringify(req.messages);
    const r = req.jsonSchema?.name === "ideas" ? answers.ideas : prompt.includes("t1.1") ? answers.t1 : answers.t2;
    if (r instanceof Error) throw r;
    return r;
  };
  return {
    chatJson: (async (req: ChatRequest, parse: (v: unknown) => unknown) => ({ value: parse(JSON.parse(pick(req))), usage: null })) as Deps["chatJson"],
    chatStream: async function* () {
      throw new Error("the app is written by Claude, not Sarvam");
    },
  };
};
const run = async (gen: AsyncGenerator<MakeEvent>) => { const out: MakeEvent[] = []; for await (const e of gen) out.push(e); return out; };
const good = { ideas: JSON.stringify({ ideas: [idea] }), t1: found("Air", "₹99,900", 99900, "t1.1"), t2: found("Zen", "₹84,990", 84990, "t2.1") };

beforeEach(() => { calls.length = 0; turns.length = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("pickIdea", () => {
  it("asks the fast model for one app and returns the first usable idea", async () => {
    const got = await pickIdea(docs, { deps: fakes(good), goal: "cheapest" });
    expect(got).toEqual({ ...idea, fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe(MODELS.glmFlash);
    expect(calls[0]!.messages[0]!.content).toContain("the 1 small app that would help most");
    expect(calls[0]!.messages[1]!.content).toContain("They say what they want: cheapest");
  });

  it("returns null when nothing fits", async () => {
    expect(await pickIdea(docs, { deps: fakes({ ...good, ideas: JSON.stringify({ ideas: [] }) }) })).toBeNull();
  });
});

describe("makeApp", () => {
  it("says the idea, each source as it's read, the data, then the app", async () => {
    const events = await run(makeApp(docs, { deps: fakes(good), ...write() }));
    expect(events.map((e) => e.type)).toEqual(["idea", "found", "found", "data", "delta", "delta", "done"]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.system).toContain("catalog");
    expect(turns[0]!.messages[0]!.content).toContain("Which laptop");
    expect(events.filter((e) => e.type === "found").map((e) => (e as { tabId: string }).tabId).sort()).toEqual(["t1", "t2"]);
    const data = events.find((e) => e.type === "data") as Extract<MakeEvent, { type: "data" }>;
    expect(data.data.idea.title).toBe("Which laptop");
    expect(data.data.items.map((i) => [i.id, i.name, i.tabId, i.facts.price!.num, i.facts.price!.confirmed])).toEqual([
      ["i1", "Air", "t1", 99900, true],
      ["i2", "Zen", "t2", 84990, true],
    ]);
    expect(events.at(-1)).toEqual({ type: "done", program: PROGRAM, repaired: false });
  });

  it("keeps source order when the first extraction finishes last", async () => {
    const base = fakes({ ...good, ideas: JSON.stringify({ ideas: [idea], question: "", choices: [] }) });
    const deps: Deps = { ...base, chatJson: async (req, parse, options) => {
      if (JSON.stringify(req.messages).includes("t1.1")) await new Promise((resolve) => setTimeout(resolve, 15));
      return base.chatJson(req, parse, options);
    } };
    const events = await run(makeApp(docs, { interactive: true, question: "Which price?", goal: "Both", deps, ...write() }));
    expect(events.filter((e) => e.type === "found").map((e) => e.tabId)).toEqual(["t2", "t1"]);
    expect(events.find((e) => e.type === "data")?.data.items.map((i) => [i.id, i.name])).toEqual([["i1", "Air"], ["i2", "Zen"]]);
    expect(calls[0]!.messages[1]!.content).toContain("Which price?");
  });

  it("keeps going when one source fails, and says which", async () => {
    const one = PROGRAM.replace("<ul>", '<ul className="grid">');
    const events = await run(makeApp(docs, { ...write(), deps: fakes({ ...good, t2: new Error("boom") }), ...write(one) }));
    const t2 = events.find((e) => e.type === "found" && e.tabId === "t2");
    expect(t2).toMatchObject({ type: "found", tabId: "t2", count: 0 });
    expect((t2 as { error?: string }).error).toBeTruthy();
    const data = events.find((e) => e.type === "data") as Extract<MakeEvent, { type: "data" }>;
    expect(data.data.items.map((i) => i.name)).toEqual(["Air"]);
    expect(events.at(-1)).toEqual({ type: "done", program: one, repaired: false });
  });

  it("stops with a clear error when there's no idea, without reading anything", async () => {
    const events = await run(makeApp(docs, { ...write(), deps: fakes({ ...good, ideas: JSON.stringify({ ideas: [] }) }) }));
    expect(events).toEqual([{ type: "error", message: expect.stringContaining("couldn't see an app") }]);
    expect(calls).toHaveLength(1);
  });

  it("stops with a clear error when no source had anything", async () => {
    const none = JSON.stringify({ items: [] });
    const events = await run(makeApp(docs, { ...write(), deps: fakes({ ...good, t1: none, t2: none }) }));
    expect(events.at(-1)).toEqual({ type: "error", message: 'Nothing to build "Which laptop" from: no laptop was found in what you picked.' });
    expect(events.some((e) => e.type === "data")).toBe(false);
  });

  it("turns a failed idea call into an error event", async () => {
    const events = await run(makeApp(docs, { ...write(), deps: fakes({ ...good, ideas: new Error("down") }) }));
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("error");
  });

  it("says nothing once the caller has stopped", async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await run(makeApp(docs, { ...write(), deps: fakes({ ...good, ideas: new Error("aborted") }), signal: stop.signal }))).toEqual([]);
  });
});

describe("describePicture", () => {
  const claudeSays = (reply: Record<string, unknown>) => {
    const sent: Record<string, unknown>[] = [];
    const messages = {
      parse: async (body: Record<string, unknown>) => {
        sent.push(body);
        return { model: "claude-haiku-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, ...reply };
      },
    } as unknown as ClaudeMessages;
    return { messages, sent };
  };

  it("sends the picture to Haiku and returns its lines, trimmed, without blanks", async () => {
    const { messages, sent } = claudeSays({ parsed_output: { lines: [" Revenue 2026: $4.2M ", "", "Q3 up 12%"] } });
    expect(await describePicture("iVBORw0K", "Numbers", messages)).toEqual(["Revenue 2026: $4.2M", "Q3 up 12%"]);
    expect(sent[0]!.model).toBe("claude-haiku-5-5");
    expect(sent[0]).not.toHaveProperty("fallbacks");
    const content = (sent[0]!.messages as { content: { type: string; source?: { data: string } }[] }[])[0]!.content;
    expect(content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0K" } });
    expect(content[1]).toEqual({ type: "text", text: "From Numbers." });
  });

  it("fails loudly on a refusal or a missing answer", async () => {
    await expect(describePicture("x", "A", claudeSays({ stop_reason: "refusal", parsed_output: null }).messages)).rejects.toThrow("declined");
    await expect(describePicture("x", "A", claudeSays({ parsed_output: null }).messages)).rejects.toThrow("Couldn't read");
  });
});

describe("interactive plans", () => {
  const plan = { ...idea, kind: "plan", title: "Interview preparation", item: "study day", pitch: "Practice coding" };
  const ideas = JSON.stringify({ ideas: [plan], question: "", choices: [] });
  const selection = [{ ...docs[0]!, blocks: [{ id: "t1.1", text: "Review graph traversal" }] }];

  it("builds the requested schedule from a topic even without pre-existing study days", async () => {
    const t1 = JSON.stringify({ items: [{ name: "Graph traversal", facts: [
      { field: "planningInput", text: "graph traversal", blocks: ["t1.1"], num: null },
      { field: "price", text: "₹500", blocks: ["t1.1"], num: 500 },
    ] }] });
    const goal = "14 days, 45 minutes per day";
    const events = await run(makeApp(selection, { goal, interactive: true, deps: fakes({ ...good, ideas, t1 }), ...write(PROGRAM.replace("price", "planningInput")) }));
    expect(events[0]).toEqual({ type: "idea", idea: { ...plan, item: "planning input", fields: [
      { key: "planningInput", label: "From selection", kind: "text", unit: null, better: null }, ...plan.fields,
    ] } });
    expect(events[1]).toMatchObject({ type: "found", tabId: "t1", count: 1, names: ["Graph traversal"] });
    expect(events.find((event) => event.type === "data")?.data.items).toEqual([
      { id: "i1", tabId: "t1", image: null, name: "Graph traversal", facts: { planningInput: {
        text: "graph traversal", num: null, quote: "Review graph traversal", blockIds: ["t1.1"], confirmed: true,
      } } },
    ]);
    expect(turns[0]!.messages[0]!.content).toContain(goal);
    expect(events.at(-1)?.type).toBe("done");
  });

  it("asks for missing topics, but propagates actual provider failures", async () => {
    const options = (t1: string | Error) => ({ interactive: true, deps: fakes({ ...good, ideas, t1 }), ...write() });
    const empty = await run(makeApp(selection, options('{"items":[]}')));
    expect(empty.at(-1)).toEqual({ type: "clarify", question: "Which topics or goals should the plan cover? Select the relevant text or add a source.", choices: [] });
    const failed = await run(makeApp(selection, options(new Error("model unavailable"))));
    expect(failed.at(-1)?.type).toBe("error");
    expect(turns).toHaveLength(0);
  });
});

it("retains the relevant middle row, original block IDs and column context", () => {
  const blocks = Array.from({length: 180}, (_, i) => ({ id: "t1." + i, text: "Ordinary unrelated sentence on the site " + i }));
  blocks[91]!.text = "Area | deposit | commute";
  blocks[92]!.text = "Bellandur | ₹35,000 | 15 minutes";
  const sample = passages({ ...docs[0]!, blocks }, "Bellandur deposit", 900, true);
  expect(sample).toContain("[t1.91] Area | deposit | commute\n[t1.92] Bellandur | ₹35,000 | 15 minutes");
  expect(sample.length).toBeLessThanOrEqual(900);
});

it("streams verified values while a second source is still pending", async () => {
  const events = await run(makeApp(docs, { ...write(), deps: fakes(good) }));
  const first = events.find(e => e.type === "found");
  expect(first).toEqual({ type: "found", tabId: "t1", count: 1, names: ["Air"], rows: [{
    name: "Air", tabId: "t1", facts: { price: { text: "₹99,900", num: 99900, confirmed: true, blockIds: ["t1.1"], quote: "Price ₹99,900" } },
  }] });
});
