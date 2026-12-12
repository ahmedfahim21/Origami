import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";

import { askInWorkspace, deleteWorkspace, listWorkspaces, newWorkspace, saveWorkspace, takeAsk, withPages, type Workspace } from "./workspaces";

const { local, session, area } = vi.hoisted(() => ({
  local: new Map<string, unknown>(),
  session: new Map<string, unknown>(),
  area: (m: Map<string, unknown>) => ({
  get: vi.fn(async (key: string | null) => (key === null ? Object.fromEntries(m) : m.has(key) ? { [key]: m.get(key) } : {})),
  set: vi.fn(async (items: Record<string, unknown>) => Object.entries(items).forEach(([k, v]) => m.set(k, v))),
  remove: vi.fn(async (keys: string | string[]) => [keys].flat().forEach((k) => m.delete(k))),
  }),
}));
vi.mock("wxt/browser", () => ({
  browser: {
    storage: { local: area(local), session: area(session) },
    runtime: { getURL: (p: string) => `chrome-extension://id${p}` },
    tabs: { query: vi.fn(), update: vi.fn(), create: vi.fn() },
    windows: { update: vi.fn() },
  },
}));

const ws = (over: Partial<Workspace> = {}): Workspace => ({ id: "w1", createdAt: 1, title: "T", items: [], pages: [], ...over });
const page = (url: string) => ({ url, title: url, why: "w" });

beforeEach(() => {
  local.clear();
  session.clear();
  vi.mocked(browser.tabs.query).mockReset();
  vi.mocked(browser.tabs.create).mockReset();
  vi.mocked(browser.tabs.update).mockReset();
});

describe("workspaces", () => {
  it("starts empty with a title", () => {
    const w = newWorkspace("Plan Hampi");
    expect({ ...w, id: "x", createdAt: 0 }).toEqual({ id: "x", createdAt: 0, title: "Plan Hampi", items: [], pages: [] });
  });

  it("adds only new pages, in the order found, with no preview yet", () => {
    const before = ws({ pages: [{ ...page("https://a.test/"), image: "https://a.test/i.png", description: "A" }] });
    const after = withPages(before, [page("https://a.test/"), page("https://b.test/")]);
    expect(after.pages).toEqual([before.pages[0], { ...page("https://b.test/"), image: null, description: null }]);
    expect({ ...after, pages: before.pages }).toEqual(before);
  });

  it("lists newest first, and ignores other keys", async () => {
    await saveWorkspace(ws({ id: "old", createdAt: 1 }));
    await saveWorkspace(ws({ id: "new", createdAt: 2 }));
    local.set("app:x", { id: "x" });
    expect((await listWorkspaces()).map((w) => w.id)).toEqual(["new", "old"]);
  });

  it("deletes a task with the GenTabs made in it, and nothing else", async () => {
    const w = ws({ items: [{ kind: "user", text: "q" }, { kind: "made", appId: "a1", title: "A" }] });
    await saveWorkspace(w);
    local.set("app:a1", {});
    local.set("adds:a1", []);
    local.set("app:other", {});
    await deleteWorkspace(w);
    expect([...local.keys()]).toEqual(["app:other"]);
  });

  it("hands a question over once, and opens the workspace", async () => {
    vi.mocked(browser.tabs.query).mockResolvedValue([] as never);
    await askInWorkspace("compare phones");
    expect(browser.tabs.create).toHaveBeenCalledWith({ url: "chrome-extension://id/workspace.html", active: true });
    expect(await takeAsk()).toBe("compare phones");
    expect(await takeAsk()).toBeNull();
  });

  it("brings an open workspace forward instead of opening another", async () => {
    vi.mocked(browser.tabs.query).mockResolvedValue([{ id: 7, windowId: 3 }] as never);
    await askInWorkspace("x");
    expect(browser.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(browser.windows.update).toHaveBeenCalledWith(3, { focused: true });
    expect(browser.tabs.create).not.toHaveBeenCalled();
  });
});
