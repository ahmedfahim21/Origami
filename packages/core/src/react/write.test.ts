import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData } from "../types";
import type { Allowed } from "./check";
import { type StreamText, type Turn, type WriteEvent, draftProfile, writeApp } from "./write";

const allowed: Allowed = { react: { names: new Set(["useState"]), defaultName: "React" }, origami: { names: new Set(["useApp", "Fact"]) } };
const data: AppData = {
  idea: { kind: "decide", title: "Pick a phone", pitch: "", item: "phone", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] },
  tabs: [{ id: "t1", url: "https://shop.example/a", title: "A" }],
  items: [{ id: "i1", tabId: "t1", name: "Phone A", facts: { price: { text: "₹1,29,999", num: 129999, blockIds: ["t1.1"], quote: "₹1,29,999", confirmed: true } } }],
};
const GOOD = `import { useApp, Fact } from "origami";
export default function App() {
  const { items } = useApp();
  return <div>{items.map((i) => <Fact key={i.id} item={i} field="price" />)}</div>;
}`;
const BAD = GOOD.replace('import { useApp, Fact } from "origami";', 'import { useApp, Fact } from "origami";\nimport { Chart } from "left-pad";');

/** Answers each turn with the next reply, recording what it was asked. */
const scripted = (...replies: string[]) => {
  const turns: Turn[] = [];
  const stream: StreamText = async function* (turn) {
    turns.push(turn);
    yield replies[turns.length - 1] ?? "";
  };
  return { turns, stream };
};
const run = async (gen: AsyncGenerator<WriteEvent>) => { const out: WriteEvent[] = []; for await (const e of gen) out.push(e); return out; };

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("writeApp", () => {
  it("repairs dropped decision controls and rejects a second destructive rewrite", async () => {
    const code = GOOD.replace("useApp, Fact", "useApp, Fact, useSaved")
      .replace("const { items }", 'const [weights] = useSaved("weights", {}); const [pin] = useSaved("pin", null); const { items }');
    const options = { allowed: { origami: { names: new Set(["useApp", "Fact", "useSaved"]) } },
      catalog: "", change: { code, request: "add a map" } };
    const repaired = code.replace('"pin"', "'pin'");
    const result = await run(writeApp(data, { ...options, stream: scripted(GOOD, repaired).stream }));
    expect(result[1]).toEqual({ type: "repairing", problems: ["Restore the previous useSaved controls and keys: weights, pin"] });
    expect(result.at(-1)).toEqual({ type: "done", program: repaired, repaired: true });
    const bad = code.replace('"weights"', '"weight"');
    const failure = await run(writeApp(data, { ...options, stream: scripted(GOOD, bad).stream }));
    expect(failure.at(-1)).toEqual({ type: "error", message: "Origami couldn't write a working app: Restore the previous useSaved controls and keys: weights" });
  });

  it("uses the fast writer for grounded study schedules and keeps repairs on the full writer", () => {
    const study: AppData = {
      ...data, idea: { ...data.idea, kind: "plan", title: "Interview prep study schedule tracker" },
      items: Array.from({ length: 25 }, (_, i) => ({ ...structuredClone(data.items[0]!), id: "i" + i })),
    };
    const fast = { model: "claude-haiku-5-5", effort: "low", maxTokens: 16000 };
    const full = { model: "claude-opus-5-5", effort: "medium", maxTokens: 32000 };
    expect(draftProfile(study, false)).toEqual(fast);
    expect(draftProfile(study, true)).toEqual(full);
    study.idea.title = "Daily schedule";
    expect(draftProfile(study, false)).toEqual(full);
    expect(draftProfile(study, false, "study plan")).toEqual(fast);
    study.items[0]!.facts.price!.confirmed = false;
    expect(draftProfile(study, false, "study plan")).toEqual(full);
  });

  it("uses the fast comparison writer only for compact comparisons with verified prices", () => {
    const compact = structuredClone(data);
    compact.items.push({ ...structuredClone(compact.items[0]!), id: "i2", name: "Phone B" });
    const standard = { model: "claude-opus-5-5", effort: "medium", maxTokens: 32000 };
    expect(draftProfile(compact, false)).toEqual({ model: "claude-haiku-5-5", effort: "low", maxTokens: 16000 });
    expect(draftProfile(compact, true)).toEqual(standard);
    expect(draftProfile(data, false)).toEqual(standard);
    expect(draftProfile({ ...compact, items: Array(5).fill(compact.items[0]) }, false)).toEqual(standard);
    expect(draftProfile({ ...compact, idea: { ...compact.idea, kind: "plan" } }, false)).toEqual(standard);
    const price = compact.items[1]!.facts.price!;
    price.text = "$129999";
    expect(draftProfile(compact, false)).toEqual(standard);
    price.text = "₹1,29,999";
    price.alternatives = [{ tabId: "t1", text: "₹99,999", quote: null }];
    expect(draftProfile(compact, false)).toEqual(standard);
    delete price.alternatives;
    compact.items[1]!.facts.price!.confirmed = false;
    expect(draftProfile(compact, false)).toEqual(standard);
  });
  it("repairs a comparison with an unknown metric before it reaches the sandbox", async () => {
    const chart = 'import { CompareBars } from "origami"; export default function App(){ return <CompareBars field="price" />; }';
    const { stream } = scripted(chart.replace("price", "cost"), chart);
    const events = await run(writeApp(data, { allowed: { origami: { names: new Set(["CompareBars"]) } }, catalog: "", stream }));
    expect(events.at(-1)).toEqual({ type: "done", program: chart, repaired: true });
    expect(events[1]).toMatchObject({ type: "repairing", problems: [expect.stringContaining("cost")] });
  });
  it("streams the code and finishes with the checked app", async () => {
    const { turns, stream } = scripted(GOOD);
    const events = await run(writeApp(data, { allowed, catalog: "CATALOG", about: "I game a lot", stream }));
    expect(events).toEqual([{ type: "delta", text: GOOD }, { type: "done", program: GOOD, repaired: false }]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.system).toContain("CATALOG");
    expect(turns[0]!.messages[0]!.content).toContain("Pick a phone");
    expect(turns[0]!.messages[0]!.content).toContain("I game a lot");
  });

  it("tells the writer the look and Emil Kowalski's motion rules", async () => {
    const { turns, stream } = scripted(GOOD);
    await run(writeApp(data, { allowed, catalog: "CATALOG", stream }));
    const system = turns[0]!.system;
    for (const rule of ["never ease-in", "under 300 ms", "Never scale from 0", "active:scale-[0.97]", "transform and opacity", "mint, strawberry, blueberry, lemon, lavender, peach", "no orange"]) {
      expect(system).toContain(rule);
    }
  });

  it("asks once for a fix with the exact problems, then says it repaired", async () => {
    const { turns, stream } = scripted(BAD, GOOD);
    const events = await run(writeApp(data, { allowed, catalog: "CATALOG", stream }));
    const repairing = events.find((e) => e.type === "repairing") as Extract<WriteEvent, { type: "repairing" }>;
    expect(repairing.problems.join(" ")).toContain("left-pad");
    expect(events.at(-1)).toEqual({ type: "done", program: GOOD, repaired: true });
    expect(turns).toHaveLength(2);
    expect(turns[1]!.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(turns[1]!.messages[1]!.content).toBe(BAD);
    expect(turns[1]!.messages[2]!.content).toContain("left-pad");
  });

  it("repairs unknown literal field references but accepts computed fields", async () => {
    const wrong = GOOD.replace('field="price"', 'field={"offerPrice"}');
    const { stream } = scripted(wrong, GOOD);
    expect(await run(writeApp(data, { allowed, catalog: "", stream }))).toEqual([
      { type: "delta", text: wrong },
      { type: "repairing", problems: ["Unknown Fact fields offerPrice. Available keys are price."] },
      { type: "delta", text: GOOD },
      { type: "done", program: GOOD, repaired: true },
    ]);
    const computed = GOOD.replace('field="price"', 'field={Object.keys(i.facts)[0]}');
    expect((await run(writeApp(data, { allowed, catalog: "", stream: scripted(computed).stream }))).at(-1))
      .toEqual({ type: "done", program: computed, repaired: false });
  });

  it("fails loudly when the fix still doesn't pass", async () => {
    const { stream } = scripted(BAD, BAD);
    const events = await run(writeApp(data, { allowed, catalog: "CATALOG", stream }));
    expect(events.at(-1)).toMatchObject({ type: "error" });
    expect((events.at(-1) as { message: string }).message).toContain("left-pad");
  });

  it("changes an existing app from a request, sending the current code", async () => {
    const { turns, stream } = scripted(GOOD);
    await run(writeApp(data, { allowed, catalog: "CATALOG", change: { code: BAD, request: "add a battery column" }, stream }));
    expect(turns[0]!.messages[0]!.content).toContain("add a battery column");
    expect(turns[0]!.messages[0]!.content).toContain("left-pad");
  });

  it("reports a stream that breaks part-way", async () => {
    const stream: StreamText = async function* () {
      yield "import";
      throw new Error("overloaded");
    };
    const events = await run(writeApp(data, { allowed, catalog: "CATALOG", stream }));
    expect(events[0]).toEqual({ type: "delta", text: "import" });
    expect(events.at(-1)).toMatchObject({ type: "error" });
  });
});

it("repairs liquid controls on an interview study schedule before returning code", async () => {
  const study: AppData = { ...data, idea: { ...data.idea, kind: "plan", title: "Study plan" } };
  const { turns, stream } = scripted(GOOD.replace("const { items }", "const LiquidSlider = 1; const { items }"), GOOD);
  const events = await run(writeApp(study, { allowed, catalog: "", stream }));
  expect(turns[0]!.messages[0]!.content).toContain("WeekStrip");
  expect(turns[1]!.messages[2]!.content).toContain("Pace is time");
  expect(events.at(-1)).toEqual({ type: "done", program: GOOD, repaired: true });
});

describe("progressive study schedules", () => {
  const plan: AppData = { ...data, idea: { ...data.idea, title: "Interview prep", kind: "plan" } };
  const options = { allowed: { origami: { names: new Set(["StudyPlan", "AppVisual", "useSaved"]) } }, catalog: "study", goal: "two days of practice" };
  const first = ["i1", "Compare options", 35];
  const second = ["i1", "Recall the tradeoffs", 20];
  const row = (n: number, task: unknown) => JSON.stringify([n, 2, task]);

  it("offers a layout before model text and a usable day before the next chunk is requested", async () => {
    let advanced = false;
    const stream: StreamText = async function* () {
      yield row(1, first).slice(0, 8);
      yield row(1, first).slice(8) + "\n" + row(2, second).slice(0, 3);
      advanced = true;
      yield row(2, second).slice(3);
    };
    const events = writeApp(plan, { ...options, stream });
    expect((await events.next()).value).toEqual({ type: "study", total: 2 });
    expect((await events.next()).value).toEqual({ type: "study", total: 2, day: [first] });
    expect(advanced).toBe(false);
    expect((await events.next()).value).toEqual({ type: "study", total: 2, day: [second] });
    const result = (await events.next()).value;
    expect(result).toEqual({ type: "done", program: expect.stringContaining(JSON.stringify([[first], [second]])), repaired: false });
    expect(result && result.type === "done" && result.program).toContain('useSaved("study"');
  });

  it.each([row(2, ["i2", "Unknown source", 40]), row(2, ["i1", "Study", -5]), row(1, first), "broken", ""])(
    "continues at the missing day without replacing earlier work (%s)", async broken => {
      const { turns, stream } = scripted(row(1, first) + "\n" + broken, row(2, second));
      const events = await run(writeApp(plan, { ...options, stream }));
      expect(events).toEqual([
        { type: "study", total: 2 }, { type: "study", total: 2, day: [first] },
        { type: "repairing", problems: ["Resume at day 2"] }, { type: "study", total: 2, day: [second] },
        { type: "done", program: expect.stringContaining(JSON.stringify([[first], [second]])), repaired: true },
      ]);
      expect(turns[1]!.messages[0]!.content).toContain("Continue at day 2");
    });

  it("never accepts an incomplete or wrong-length plan as done, and honors cancellation", async () => {
    const wrong = scripted(row(1, first), row(1, first));
    const failed = await run(writeApp(plan, { ...options, goal: "30-day interview prep", stream: wrong.stream }));
    expect(failed).toEqual([{ type: "study", total: 30 }, { type: "repairing", problems: ["Resume at day 1"] },
      { type: "error", message: "Couldn’t finish day 1. Retry with the same sources." }]);
    const ctl = new AbortController();
    const stream: StreamText = async function* () { yield row(1, first) + "\n"; ctl.abort(); yield row(2, second); };
    expect(await run(writeApp(plan, { ...options, signal: ctl.signal, stream }))).toEqual([
      { type: "study", total: 2 }, { type: "study", total: 2, day: [first] },
    ]);
  });
});
