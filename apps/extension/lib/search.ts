import type { FoundPage } from "@origami/core";
import { browser } from "wxt/browser";

/** Opening the pages found for a goal as one tab group, the way Disco opens its tabs. */

export interface OpenedPage {
  tabId: number;
  page: FoundPage;
}

const GROUP_TITLE_CHARS = 32;

export const groupTitle = (goal: string) => {
  const t = goal.trim().replace(/\s+/g, " ");
  return t.length <= GROUP_TITLE_CHARS ? t : `${t.slice(0, GROUP_TITLE_CHARS - 1).trimEnd()}…`;
};

/** Open pages in the background, grouped and named after the goal. */
export async function openInGroup(pages: FoundPage[], goal: string, windowId?: number): Promise<{ groupId: number; opened: OpenedPage[] }> {
  if (pages.length === 0) throw new Error("There are no pages to open.");
  const opened: OpenedPage[] = [];
  for (const page of pages) {
    const tab = await browser.tabs.create({ url: page.url, active: false, windowId });
    opened.push({ tabId: tab.id!, page });
  }
  const groupId = await browser.tabs.group({ tabIds: opened.map((o) => o.tabId) as [number, ...number[]], createProperties: windowId === undefined ? undefined : { windowId } });
  await browser.tabGroups.update(groupId, { title: groupTitle(goal), color: "orange", collapsed: false });
  return { groupId, opened };
}

/** Open an extension page as the first tab of a group, or on its own if the group has been closed. */
export async function openFirstInGroup(path: string, groupId: number | null): Promise<void> {
  const groupTabs = groupId === null ? [] : await browser.tabs.query({ groupId });
  if (groupTabs.length === 0) {
    await browser.tabs.create({ url: path, active: true });
    return;
  }
  const first = groupTabs.reduce((a, b) => (b.index < a.index ? b : a));
  const tab = await browser.tabs.create({ url: path, active: true, windowId: first.windowId, index: first.index });
  await browser.tabs.group({ groupId: groupId!, tabIds: tab.id! });
}
