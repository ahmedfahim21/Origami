import { beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";

import { groupTitle, openFirstInGroup, openInGroup } from "./search";

vi.mock("wxt/browser", () => ({
  browser: { tabs: { create: vi.fn(), group: vi.fn(), query: vi.fn() }, tabGroups: { update: vi.fn() } },
}));
const tabs = vi.mocked(browser.tabs) as unknown as Record<"create" | "group" | "query", ReturnType<typeof vi.fn>>;
const update = vi.mocked(browser.tabGroups.update) as unknown as ReturnType<typeof vi.fn>;
const page = (n: number) => ({ url: `https://p${n}.test/`, title: `P${n}`, why: "facts" });

beforeEach(() => {
  vi.resetAllMocks();
  let id = 10;
  tabs.create.mockImplementation(async () => ({ id: id++, windowId: 1 }));
  tabs.group.mockResolvedValue(5);
});

describe("openInGroup", () => {
  it("opens every page in the background, as one orange group named after the goal", async () => {
    const { groupId, opened } = await openInGroup([page(1), page(2)], "Plan 3 days in Hampi", 1);
    expect(groupId).toBe(5);
    expect(opened).toEqual([{ tabId: 10, page: page(1) }, { tabId: 11, page: page(2) }]);
    expect(tabs.create.mock.calls).toEqual([[{ url: "https://p1.test/", active: false, windowId: 1 }], [{ url: "https://p2.test/", active: false, windowId: 1 }]]);
    expect(tabs.group).toHaveBeenCalledExactlyOnceWith({ tabIds: [10, 11], createProperties: { windowId: 1 } });
    expect(update).toHaveBeenCalledExactlyOnceWith(5, { title: "Plan 3 days in Hampi", color: "orange", collapsed: false });
  });
  it("refuses nothing to open", async () => {
    await expect(openInGroup([], "x")).rejects.toThrow("no pages");
    expect(tabs.create).not.toHaveBeenCalled();
  });
});

describe("groupTitle", () => {
  it("keeps short goals and cuts long ones", () => {
    expect(groupTitle("  compare   phones ")).toBe("compare phones");
    expect(groupTitle("Compare the Pixel 10 Pro and the iPhone 17 Pro for photos")).toBe("Compare the Pixel 10 Pro and th…");
  });
});

describe("openFirstInGroup", () => {
  it("puts the app first in its group", async () => {
    tabs.query.mockResolvedValue([{ id: 10, index: 4, windowId: 1 }, { id: 11, index: 3, windowId: 1 }]);
    await openFirstInGroup("/app.html?id=a", 5);
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({ url: "/app.html?id=a", active: true, windowId: 1, index: 3 });
    expect(tabs.group).toHaveBeenCalledExactlyOnceWith({ groupId: 5, tabIds: 10 });
  });
  it("opens it on its own when the group is gone", async () => {
    tabs.query.mockResolvedValue([]);
    await openFirstInGroup("/app.html?id=a", 5);
    expect(tabs.create).toHaveBeenCalledExactlyOnceWith({ url: "/app.html?id=a", active: true });
    expect(tabs.group).not.toHaveBeenCalled();
  });
});
