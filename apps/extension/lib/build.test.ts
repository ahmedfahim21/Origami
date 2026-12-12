import type { AppData, ComposeEvent, Fact, Idea, TabDoc } from "@origami/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "./api";
import { browser } from "wxt/browser";

import { addPage, buildApp, type BuildProgress, changeApp, refreshApp } from "./build";
import * as tabs from "./tabs";

vi.mock("./api");
vi.mock("./tabs");
const { stored } = vi.hoisted(() => ({ stored: new Map<string, unknown>() }));
vi.mock("wxt/browser", () => ({
  browser: {
    tabs: { get: vi.fn() },
    storage: {
      local: {
        get: async (key: string) => (stored.has(key) ? { [key]: stored.get(key) } : {}),
        set: async (items: Record<string, unknown>) => Object.entries(items).forEach(([k, v]) => stored.set(k, structuredClone(v))),
        remove: async (keys: string[]) => keys.forEach((k) => stored.delete(k)),
      },
    },
  },
}));

const idea: Idea = { kind: "decide", title: "T", pitch: "P", item: "laptop", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] };
const doc = (id: string): TabDoc => ({ id, url: `https://${id}.test/`, title: id, blocks: [{ id: `${id}.1`, text: "x" }] });
const docs = [doc("t1"), doc("t2")];
const fact = (num: number): Fact => ({ text: `₹${num}`, num, blockIds: ["t1.1"], quote: "x", confirmed: true });
const found = (tabId: string, num: number) => ({ tabId, name: `laptop ${tabId}`, facts: { price: fact(num) } });
const extract = vi.mocked(api.extract);
const events = (...list: ComposeEvent[]) =>
  vi.mocked(api.compose).mockImplementation(async function* () {
    yield* list;
  });

beforeEach(() => {
  vi.resetAllMocks();
  stored.clear();
  extract.mockImplementation(async (d) => [found(d.id, d.id === "t1" ? 100 : 200)]);
  events({ type: "delta", text: "ro" }, { type: "delta", text: "ot" }, { type: "done", program: "root", repaired: false });
});

describe("buildApp", () => {
  const build = async () => {
    const seen: BuildProgress[] = [];
    return { built: await buildApp(idea, docs, (p) => seen.push(structuredClone(p))), seen };
  };
  it("reads every page, then writes the app", async () => {
    const { built, seen } = await build();
    expect(built.program).toBe("root");
    expect(built.data.items.map((i) => [i.id, i.tabId])).toEqual([["i1", "t1"], ["i2", "t2"]]);
    expect(built.data.tabs).toEqual([{ id: "t1", url: "https://t1.test/", title: "t1" }, { id: "t2", url: "https://t2.test/", title: "t2" }]);
    expect(seen[0]).toEqual({ tabs: { t1: { status: "working", note: "" }, t2: { status: "working", note: "" } }, program: null, data: null });
    expect(seen.map((s) => s.program).filter(Boolean)).toEqual(["ro", "root"]);
    expect(seen.at(-1)!.tabs).toEqual({ t1: { status: "done", note: "1 found" }, t2: { status: "done", note: "1 found" } });
  });
  it("carries on without a page that fails, and says why", async () => {
    extract.mockImplementation(async (d) => {
      if (d.id === "t1") throw new Error("too busy");
      return [found("t2", 1)];
    });
    const { built, seen } = await build();
    expect(built.data.items.map((i) => i.tabId)).toEqual(["t2"]);
    expect(seen.at(-1)!.tabs.t1).toEqual({ status: "failed", note: "too busy" });
  });
  it("fails when no page has anything, without writing an app", async () => {
    extract.mockResolvedValue([]);
    await expect(build()).rejects.toThrow("Nothing to build with. No laptop found.");
    expect(api.compose).not.toHaveBeenCalled();
  });
  it("shows the first try while it's repaired", async () => {
    events({ type: "delta", text: "bad" }, { type: "repairing", problems: [] }, { type: "delta", text: "good" }, { type: "done", program: "good", repaired: true });
    const { built, seen } = await build();
    expect(seen.at(-1)!.program).toBe("bad");
    expect(built.program).toBe("good");
  });
  it("fails when writing fails", async () => {
    events({ type: "error", message: "credits" });
    await expect(build()).rejects.toThrow("credits");
  });
  it("fails when the server stops early", async () => {
    events({ type: "delta", text: "ro" });
    await expect(build()).rejects.toThrow("stopped before the app was finished");
  });
});

describe("stopping a build", () => {
  it("stops reading pages, never starts writing, and rejects as stopped rather than failed", async () => {
    const stop = new AbortController();
    extract.mockImplementation(
      (_d, _i, signal) =>
        new Promise((_, reject) => signal!.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")))),
    );
    const seen: BuildProgress[] = [];
    const building = buildApp(idea, docs, (p) => seen.push(structuredClone(p)), stop.signal);
    await vi.waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    expect(extract.mock.calls.every(([, , signal]) => signal === stop.signal)).toBe(true);
    stop.abort();
    await expect(building).rejects.toMatchObject({ name: "AbortError" });
    expect(api.compose).not.toHaveBeenCalled();
    expect(seen.flatMap((p) => Object.values(p.tabs)).some((t) => t.status === "failed")).toBe(false);
  });
  it("stops writing when stopped after the pages are read", async () => {
    const stop = new AbortController();
    vi.mocked(api.compose).mockImplementation(async function* (_data, signal) {
      yield { type: "delta", text: "ro" };
      stop.abort();
      signal!.throwIfAborted();
    });
    await expect(buildApp(idea, docs, () => {}, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(vi.mocked(api.compose).mock.calls[0]![1]).toBe(stop.signal);
  });
});

describe("refreshApp", () => {
  const data: AppData = {
    idea,
    tabs: docs.map(({ id, url, title }) => ({ id, url, title })),
    items: [{ id: "i1", ...found("t1", 100) }, { id: "i2", ...found("t2", 200) }],
  };
  beforeEach(() => void vi.mocked(tabs.readFresh).mockImplementation(async (_, id) => doc(id)));

  it("updates what changed and nothing else", async () => {
    extract.mockImplementation(async (d) => [found(d.id, d.id === "t1" ? 90 : 200)]);
    const done = vi.fn();
    const { data: next, changed, unchanged, problems } = await refreshApp(data, done);
    expect(changed).toBe(1);
    expect(unchanged).toBe(0);
    expect(problems).toEqual([]);
    expect(next.items[0]).toEqual({ ...data.items[0], facts: { price: { ...fact(90), was: "₹100" } } });
    expect(next.items[1]).toEqual(data.items[1]);
    expect(done.mock.calls).toEqual([[1], [2]]);
  });
  it("asks nothing of the model for a page whose words haven't changed, and says how many", async () => {
    await refreshApp(data, () => {});
    expect(extract).toHaveBeenCalledTimes(2);
    vi.mocked(tabs.readFresh).mockImplementation(async (_, id) => (id === "t1" ? { ...doc(id), blocks: [{ id: "t1.1", text: "now cheaper" }] } : doc(id)));
    extract.mockImplementation(async (d) => [found(d.id, 90)]);
    const { data: next, changed, unchanged } = await refreshApp(data, () => {});
    expect(extract).toHaveBeenCalledTimes(3);
    expect(extract.mock.calls[2]![0].id).toBe("t1");
    expect(unchanged).toBe(1);
    expect(changed).toBe(1);
    expect(next.items.map((i) => i.facts.price!.text)).toEqual(["₹90", "₹200"]);
  });
  it("reads each page afresh", async () => {
    await refreshApp(data, () => {});
    expect(vi.mocked(tabs.readFresh).mock.calls).toEqual([["https://t1.test/", "t1"], ["https://t2.test/", "t2"]]);
  });
  it("keeps the values of a page that fails, and says so", async () => {
    vi.mocked(tabs.readFresh).mockImplementation(async (_, id) => {
      if (id === "t1") throw new Error("took too long");
      return doc(id);
    });
    const { data: next, problems } = await refreshApp(data, () => {});
    expect(next.items[0]).toEqual(data.items[0]);
    expect(problems).toEqual(["t1.test: took too long"]);
  });
  it("says when an item has gone", async () => {
    extract.mockResolvedValue([]);
    const { data: next, problems } = await refreshApp(data, () => {});
    expect(next.items).toEqual(data.items);
    expect(problems).toEqual(["Couldn't find laptop t1 this time", "Couldn't find laptop t2 this time"]);
  });
});

describe("changeApp", () => {
  const data = { idea, tabs: [], items: [] } as AppData;
  it("returns the checked program", async () => {
    vi.mocked(api.refine).mockImplementation(async function* () {
      yield { type: "repairing", problems: ["x"] };
      yield { type: "done", program: "new", repaired: true };
    });
    expect(await changeApp(data, "old", "add a table")).toBe("new");
    expect(api.refine).toHaveBeenCalledExactlyOnceWith(data, "old", "add a table");
  });
  it("fails with the server's reason, or when it stops early", async () => {
    vi.mocked(api.refine).mockImplementation(async function* () {
      yield { type: "error", message: "broken" };
    });
    await expect(changeApp(data, "old", "x")).rejects.toThrow("broken");
    vi.mocked(api.refine).mockImplementation(async function* () {});
    await expect(changeApp(data, "old", "x")).rejects.toThrow("stopped before the change was finished");
  });
});

describe("addPage", () => {
  const data: AppData = { idea, tabs: [{ id: "t1", url: "https://t1.test/", title: "t1" }], items: [{ id: "i1", ...found("t1", 100) }] };
  const page = { tabId: 7, url: "https://t3.test/" };
  const get = vi.mocked(browser.tabs.get) as unknown as ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.mocked(tabs.readTab).mockImplementation(async (_, id) => ({ ...doc(id), url: page.url }));
    vi.mocked(tabs.readFresh).mockImplementation(async (url, id) => ({ ...doc(id), url }));
  });
  it("reads the open tab, adds its items, and says how to show them", async () => {
    get.mockResolvedValue({ id: 7, url: page.url });
    extract.mockResolvedValue([found("t2", 300)]);
    const { data: next, added, request } = await addPage(data, page);
    expect(tabs.readTab).toHaveBeenCalledExactlyOnceWith(7, "t2");
    expect(tabs.readFresh).not.toHaveBeenCalled();
    expect(added).toEqual(["i2"]);
    expect(next.tabs.at(-1)).toEqual({ id: "t2", url: page.url, title: "t2" });
    expect(next.items[0]).toEqual(data.items[0]);
    expect(next.items[1]).toMatchObject({ id: "i2", tabId: "t2", facts: { price: fact(300) } });
    expect(request).toBe("Add the new laptop i2 from t3.test everywhere the other laptops appear.");
  });
  it("reads the page fresh when its tab has gone", async () => {
    get.mockRejectedValue(new Error("No tab with id: 7"));
    extract.mockResolvedValue([found("t2", 1), found("t2", 2)]);
    const { added, request } = await addPage(data, page);
    expect(tabs.readFresh).toHaveBeenCalledExactlyOnceWith(page.url, "t2");
    expect(request).toBe("Add the new laptops i2, i3 from t3.test everywhere the other laptops appear.");
    expect(added).toEqual(["i2", "i3"]);
  });
  it("fails when the page has nothing", async () => {
    get.mockResolvedValue({ id: 7, url: page.url });
    extract.mockResolvedValue([]);
    await expect(addPage(data, page)).rejects.toThrow("No laptop found on t3.test.");
  });
});
