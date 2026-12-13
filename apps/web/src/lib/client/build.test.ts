import type { AppData, Idea, MakeEvent, TabDoc } from "@origami/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { syncApp } from "./sync";
import { makeApp } from "./build";

const idea = { kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop", fields: [], suggestions: ["Rank by price"] } as unknown as Idea;
const data = { idea, tabs: [], items: [] } as unknown as AppData;
const doc = (id: string): TabDoc => ({ id, url: `https://${id}.test/`, title: id, blocks: [{ id: `${id}.1`, text: "x" }] });
const stream = (events: MakeEvent[]) =>
  new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""), { headers: { "content-type": "application/x-ndjson" } });
const fetcher = vi.fn<typeof fetch>();
const on = () => ({ idea: vi.fn(), found: vi.fn(), data: vi.fn(), program: vi.fn() });

beforeEach(() => vi.stubGlobal("fetch", fetcher));
afterEach(() => {
  fetcher.mockReset();
  vi.unstubAllGlobals();
});

describe("makeApp (client)", () => {
  it("posts to /api/make, reports each step, and returns every page, described pictures included, in order", async () => {
    fetcher.mockResolvedValue(
      stream([
        { type: "pictures", docs: [doc("t3")] },
        { type: "idea", idea },
        { type: "found", tabId: "t3", count: 1 },
        { type: "found", tabId: "t1", count: 0, error: "No laptop found" },
        { type: "data", data },
        { type: "delta", text: "root = " },
        { type: "delta", text: "App()" },
        { type: "done", program: "root = App()", repaired: false },
      ]),
    );
    const handlers = on();
    const body = { docs: [doc("t10"), doc("t1")], pictures: [{ tabId: "t3", app: "Photos", png: "AAAA" }], goal: "cheapest" };
    const got = await makeApp(body, handlers, new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("/api/make");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(body);
    expect(handlers.idea).toHaveBeenCalledWith(idea);
    expect(handlers.found.mock.calls).toEqual([
      ["t3", 1, undefined, undefined],
      ["t1", 0, "No laptop found", undefined],
    ]);
    expect(handlers.data).toHaveBeenCalledWith(data);
    expect(handlers.program.mock.calls).toEqual([["root = "], ["root = App()"]]);
    expect(got).toEqual({ idea, data, program: "root = App()", docs: [doc("t1"), doc("t3"), doc("t10")] });
    // The caller's body isn't changed by the pictures that came back.
    expect(body.docs.map((d) => d.id)).toEqual(["t10", "t1"]);
  });

  it("doesn't show a repair half-written", async () => {
    fetcher.mockResolvedValue(
      stream([
        { type: "idea", idea },
        { type: "data", data },
        { type: "delta", text: "broken" },
        { type: "repairing", problems: ["x"] },
        { type: "done", program: "fixed", repaired: true },
      ]),
    );
    const handlers = on();
    expect((await makeApp({ docs: [doc("t1")], pictures: [] }, handlers, new AbortController().signal)).program).toBe("fixed");
    expect(handlers.program.mock.calls).toEqual([["broken"]]);
  });

  it("fails with the server's message, and when the stream ends early", async () => {
    fetcher.mockResolvedValueOnce(stream([{ type: "error", message: "Nothing to build" }]));
    await expect(makeApp({ docs: [doc("t1")], pictures: [] }, on(), new AbortController().signal)).rejects.toThrow("Nothing to build");
    fetcher.mockResolvedValueOnce(stream([{ type: "idea", idea }]));
    await expect(makeApp({ docs: [doc("t1")], pictures: [] }, on(), new AbortController().signal)).rejects.toThrow("stopped before the app was finished");
  });
});

describe("lines", () => {
  it("reads a stream that can't be iterated with for await, as in WebKit, split across chunks", async () => {
    const { lines } = await import("./api");
    const enc = new TextEncoder();
    const chunks = ['{"a":1}\n{"b"', ":2}\n", '{"c":3}\n'];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(ch));
        c.close();
      },
    });
    // WebKit's streams have no Symbol.asyncIterator.
    const res = new Response(body);
    const piped = res.body!.pipeThrough.bind(res.body!);
    Object.defineProperty(res.body!, "pipeThrough", {
      value: (t: TransformStream) => {
        const out = piped(t);
        Object.defineProperty(out, Symbol.asyncIterator, { value: undefined });
        return out;
      },
    });
    const got: unknown[] = [];
    for await (const v of lines(res)) got.push(v);
    expect(got).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });
});

import { addSource, refreshApp } from "./build";
import { buildAppData, siteOf } from "@origami/core";
import { openSource, setRuntime, toRuntimeItems } from "@/sandbox/origami";
import { sourceCounts } from "@/components/origami/sources-sheet";

describe("source lifecycle", () => {
  const price = { text: "₹10", confirmed: true, quote: "Only ₹10", num: 10, blockIds: ["t1.1"] };
  const weight = { text: "3 kg", confirmed: true, quote: "Weighs 3 kg", num: 3, blockIds: ["t2.1"] };
  const original = { tabId: "t1", name: "Example laptop", facts: { price } };
  const second = { tabId: "t2", name: "Example laptop", facts: { weight } };
  const before = buildAppData(idea, [doc("t1")], [original]);
  const merged = buildAppData(idea, [doc("t1"), doc("t2")], [original, second]);
  const page = (id: string) => ({ id, url: doc(id).url, doc: doc(id) });

  it("adds a page through read and extract without changing the old items or leaking blocks", async () => {
    const item = { ...second, name: "New laptop" };
    fetcher.mockResolvedValueOnce(Response.json({ pages: [page("t2")] })).mockResolvedValueOnce(Response.json({ items: [item] }));
    const result = await addSource(before, "https://t2.test");
    expect(fetcher.mock.calls.map(([path, init]) => [path, init?.method, JSON.parse(String(init?.body))])).toEqual([
      ["/api/read", "POST", { pages: [{ id: "t2", url: "https://t2.test/" }] }],
      ["/api/extract", "POST", { tab: doc("t2"), idea }],
    ]);
    expect(result).toEqual({ added: ["i2"], data: buildAppData(idea, [doc("t1"), doc("t2")], [original, { ...item, image: null }]) });
    expect(before).toEqual(buildAppData(idea, [doc("t1")], [original]));
    await expect(addSource(before, "https://t1.test")).rejects.toThrow("already");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("opens the correct page per field and carries previous values into the app", async () => {
    const changed = { ...weight, text: "2 kg", quote: "Now 2 kg", num: 2 };
    fetcher
      .mockResolvedValueOnce(Response.json({ pages: [{ id: "t1", url: doc("t1").url, error: "Offline" }, page("t2")] }))
      .mockResolvedValueOnce(Response.json({ items: [{ ...second, facts: { weight: changed } }] }));
    const result = await refreshApp(merged);
    expect(result).toEqual({
      changed: 1,
      problems: ["t1.test: Offline"],
      data: { ...merged, items: [{ ...merged.items[0], facts: { price, weight: { ...changed, was: "3 kg" } } }] },
    });
    expect(sourceCounts(result.data)).toEqual(merged.tabs.map((tab) => ({ tab, values: 1, confirmed: 1 })));
    const items = toRuntimeItems(result.data, siteOf);
    const open = vi.fn();
    setRuntime({ items, idea, fields: [], saved: {}, save: vi.fn(), open });
    openSource(items[0], "weight");
    expect(open.mock.calls).toEqual([[{ url: doc("t2").url, quote: "Now 2 kg", value: "2 kg" }]]);
    expect(items[0].facts.weight.was).toBe("3 kg");
    expect(merged.items[0].facts.weight).toEqual(weight);
  });
  it("fills missing photography on refresh without changing the source values", async () => {
    const image = "https://t1.test/product.webp";
    const updated = { ...doc("t1"), images: [{ src: image, alt: original.name }] };
    fetcher.mockResolvedValueOnce(Response.json({ pages: [{ ...page("t1"), doc: updated }] }))
      .mockResolvedValueOnce(Response.json({ items: [original] }));
    expect(await refreshApp(before)).toEqual({
      changed: 0, problems: [], data: { ...before, items: [{ ...before.items[0], image }] },
    });
    expect(before).toEqual(buildAppData(idea, [doc("t1")], [original]));
  });
  it("rejects an entirely failed refresh", async () => {
    fetcher.mockResolvedValueOnce(Response.json({ pages: [{ id: "t1", url: doc("t1").url, error: "Offline" }] }));
    await expect(refreshApp(before)).rejects.toThrow("Offline");
  });
});

describe("live sources", () => {
  const title = "Jaipur train";
  const tab = { id: "t4", title, url: "origami-window://app/Notes/Jaipur%20train" };
  const source = { ...tab, lines: ["Jaipur train at 8 am"] };
  const fact = { text: "7 am", quote: "7 am", blockIds: ["t4.1"], confirmed: true, num: null };
  const item = { tabId: tab.id, name: title, facts: { time: fact } };
  const data = buildAppData(idea, [tab], [item]);
  const app = { id: "app", updatedAt: "2026-12-12T10:00:00Z", title, data, program: "App", shareId: null };
  const request = { id: app.id, owner: "owner", sources: [source] };
  const fresh = { ...item, facts: { time: { ...fact, text: "8 am", quote: source.lines[0]! } } };
  function respond(...bodies: unknown[]) { for (const body of bodies) fetcher.mockResolvedValueOnce(Response.json(body)); }
  it("sends linked widgets the saved task count without exposing unrelated controls or rereading sources", async () => {
    const progress = { current: 8, total: 117 };
    const plan = { ...app, state: { "origami:planProgress": progress, privateNotes: "ignore" },
      data: { ...data, idea: { ...data.idea, kind: "plan" } } };
    respond({ id: "owner" }, plan);
    expect(await syncApp({ ...request, sources: [] })).toEqual({ app: plan, warnings: [], card: {
      kind: "plan", title, rows: [{ name: title, details: [] }],
      live: { appId: app.id, itemIds: ["i1"], sources: [{ ...tab, app: "Notes" }], progress },
    } });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/me", "/api/apps/app"]);
  });

  it("polls only the widget revision and never skips a scheduled source check", async () => {
    respond({ id: "owner" });
    fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const poll = { ...request, since: app.updatedAt, sources: [] };
    expect(await syncApp(poll)).toBeNull();
    respond({ id: "owner" }, app);
    expect(await syncApp(poll)).toEqual({ app, warnings: [], card: {
      kind: "decide", title, rows: [{ name: title, details: [] }],
      live: { appId: app.id, itemIds: ["i1"], sources: [{ ...tab, app: "Notes" }] },
    } });
    respond({ id: "owner" }, { ...app, shareId: "published" });
    await expect(syncApp({ ...request, since: app.updatedAt })).rejects.toThrow("private");
    const check = "/api/apps/app?since=" + encodeURIComponent(app.updatedAt);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/me", check, "/api/me", check, "/api/me", "/api/apps/app"]);
  });
  it("retries a conflicted write, then skips extraction for unchanged window text", async () => {
    const who = { id: "owner" };
    const updated = { ...app, data: buildAppData(idea, [tab], [fresh]) };
    respond(who, app, { items: [fresh] });
    fetcher.mockResolvedValueOnce(Response.json({ error: "Version changed" }, { status: 409 }));
    await expect(syncApp(request)).rejects.toThrow("Version changed");
    respond(who, app, { items: [fresh] }, updated, who, updated);
    const result = await syncApp(request);
    expect(result).toEqual({ app: updated, warnings: [], card: {
      kind: "decide", title, rows: [{ name: title, details: [] }],
      live: { appId: app.id, itemIds: ["i1"], sources: [{ ...tab, app: "Notes" }] },
    } });
    expect(await syncApp(request)).toEqual(result);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "/api/me","/api/apps/app","/api/extract","/api/apps/app",
      "/api/me","/api/apps/app","/api/extract","/api/apps/app","/api/me","/api/apps/app",
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]?.body))).toEqual({
      tab: { ...tab, blocks: [{ id: "t4.1", text: source.lines[0] }] }, idea,
    });
    expect(JSON.parse(String(fetcher.mock.calls[3]![1]?.body))).toEqual({
      requirePrivate: true, expectedUpdatedAt: app.updatedAt, readAt: expect.any(String),
      data: { ...data, items: [{ ...fresh, id: "i1", facts: { time: { ...fresh.facts.time, was: "7 am" } } }] },
    });
    expect(data.items[0]!.facts.time).toEqual(fact);
  });
  it("refuses mismatched accounts, shared apps and substituted sources before extraction", async () => {
    respond({ id: "other" }, { id: "owner" }, { ...app, shareId: "shared" }, { id: "owner" }, app);
    await expect(syncApp(request)).rejects.toThrow("original account");
    await expect(syncApp(request)).rejects.toThrow("private");
    await expect(syncApp({ ...request, sources: [{ ...source, url: "https://example.org" }] })).rejects.toThrow("changed");
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/api/me","/api/me","/api/apps/app","/api/me","/api/apps/app"]);
  });
});

it("stores bounded fingerprints without raw content and expires across reloads, owners and data edits", async () => {
  const { fingerprint, Fingerprints } = await import("./fingerprints");
  let stored = "";
  const storage = { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } };
  const cache = new Fingerprints(storage);
  const hash = await fingerprint("Private note");
  for (let i = 0; i < 33; i++) {
    const item = await cache.open("owner", "app" + i, data);
    item.hashes.set("t1", hash);
    await item.commit(data);
  }
  expect(JSON.parse(stored)).toHaveLength(32);
  expect(stored).not.toMatch(/Private note|owner|app32|laptop/);
  const loaded = new Fingerprints(storage);
  expect((await loaded.open("owner", "app0", data)).hashes.size).toBe(0);
  expect((await loaded.open("owner", "app32", data)).hashes.get("t1")).toBe(hash);
  expect((await loaded.open("other", "app32", data)).hashes.size).toBe(0);
  expect((await loaded.open("owner", "app32", { ...data, idea: { ...idea, title: "Edited" } })).hashes.size).toBe(0);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_001);
  try { expect((await loaded.open("owner", "app32", data)).hashes.size).toBe(0); }
  finally { clock.mockRestore(); }
});
