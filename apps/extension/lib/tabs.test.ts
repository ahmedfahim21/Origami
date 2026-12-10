import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";

import { listTabs, readFresh, readTab, showSource } from "./tabs";

vi.mock("wxt/browser", () => ({
  browser: {
    tabs: { query: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), reload: vi.fn(), remove: vi.fn() },
    windows: { update: vi.fn() },
    scripting: { executeScript: vi.fn() },
  },
}));

const tabs = vi.mocked(browser.tabs) as unknown as Record<"query" | "get" | "create" | "update" | "reload" | "remove", ReturnType<typeof vi.fn>>;
const execute = vi.mocked(browser.scripting.executeScript) as unknown as ReturnType<typeof vi.fn>;
const page = { id: "t", url: "https://a.test/", title: "A", blocks: [{ id: "t.1", text: "one" }, { id: "t.2", text: "two" }] };
const files = () => execute.mock.calls.map(([c]) => (c as { files?: string[] }).files?.[0]).filter(Boolean);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  tabs.get.mockResolvedValue({ id: 1, url: "https://a.test/", status: "complete" });
  tabs.query.mockResolvedValue([]);
  tabs.create.mockResolvedValue({ id: 9, windowId: 1 });
  execute.mockResolvedValue([{ result: page }]);
});

describe("listTabs", () => {
  it("lists websites only", async () => {
    tabs.query.mockResolvedValue([
      { id: 1, url: "https://a.test/", title: "A", favIconUrl: "https://a.test/i.png" },
      { id: 2, url: "chrome://settings/", title: "Settings" },
      { id: 3, url: "https://b.test/", title: "" },
    ]);
    expect(await listTabs()).toEqual([
      { id: 1, url: "https://a.test/", title: "A", icon: "https://a.test/i.png" },
      { id: 3, url: "https://b.test/", title: "https://b.test/", icon: null },
    ]);
  });
});

describe("readTab", () => {
  it("numbers blocks under the id it's given", async () =>
    expect(await readTab(1, "t2")).toEqual({ id: "t2", url: "https://a.test/", title: "A", blocks: [{ id: "t2.1", text: "one" }, { id: "t2.2", text: "two" }] }));
  it("doesn't wait for slow ads", async () => {
    tabs.get.mockResolvedValue({ id: 1, url: "https://a.test/", status: "loading" });
    expect((await readTab(1, "t1")).title).toBe("A");
  });
  it("waits for a page it's still going to", async () => {
    tabs.get.mockResolvedValueOnce({}).mockResolvedValueOnce({ url: "", pendingUrl: "https://a.test/" });
    await readTab(1, "t1");
    expect(tabs.get).toHaveBeenCalledTimes(3);
  });
  it("wakes a sleeping tab", async () => {
    tabs.get.mockResolvedValueOnce({ discarded: true });
    await readTab(1, "t1");
    expect(tabs.reload).toHaveBeenCalledExactlyOnceWith(1);
  });
  it("says when Chrome won't allow it", async () => {
    execute.mockResolvedValue([{ result: null }]);
    await expect(readTab(1, "t1")).rejects.toThrow("Chrome doesn't let extensions read this page.");
  });
  it("says when there's nothing to read", async () => {
    execute.mockResolvedValue([{ result: { ...page, blocks: [] } }]);
    await expect(readTab(1, "t1")).rejects.toThrow("There's no text on this page.");
  });
});

describe("readFresh", () => {
  it("reads in a background tab and closes it", async () => {
    expect((await readFresh("https://a.test/", "t1")).id).toBe("t1");
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({ url: "https://a.test/", active: false });
    expect(tabs.remove).toHaveBeenCalledExactlyOnceWith(9);
  });
  it("closes it even when reading fails", async () => {
    execute.mockRejectedValue(new Error("no"));
    await expect(readFresh("https://a.test/", "t1")).rejects.toThrow("no");
    expect(tabs.remove).toHaveBeenCalledExactlyOnceWith(9);
  });
});

describe("showSource", () => {
  const source = { url: "https://a.test/#top", quote: "one", value: "1" };
  it("uses the tab that's already open", async () => {
    tabs.query.mockResolvedValue([{ id: 5, url: "https://a.test/#else", windowId: 2 }]);
    execute.mockResolvedValue([{ result: true }]);
    expect(await showSource(source)).toBe(true);
    expect(tabs.update).toHaveBeenCalledExactlyOnceWith(5, { active: true });
    expect(tabs.create).not.toHaveBeenCalled();
    expect(execute.mock.calls[0]![0]).toMatchObject({ target: { tabId: 5 }, args: [{ quote: "one", value: "1" }] });
    expect(files()).toEqual(["/highlight.js"]);
  });
  it("opens the page if it's closed", async () => {
    execute.mockResolvedValue([{ result: true }]);
    await showSource(source);
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({ url: source.url, active: true });
  });
  it("only opens the page when there's no line to find", async () => {
    expect(await showSource({ ...source, quote: null })).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });
  it("gives up on a line that isn't there", async () => {
    vi.useFakeTimers();
    execute.mockResolvedValue([{ result: false }]);
    const found = showSource(source);
    await vi.runAllTimersAsync();
    expect(await found).toBe(false);
    expect(files()).toHaveLength(6);
  });
});
