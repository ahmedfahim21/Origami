import type { AppData, Fact, Idea, Item, TabRef } from "../types";

/** An item before it has an id: ids are given once every tab is in. */
export type FoundItem = Omit<Item, "id">;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function siteOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

/** Put every tab's items together. Names that clash ("Free" from two sites) get the site added. */
export function buildAppData(idea: Idea, tabs: TabRef[], found: FoundItem[]): AppData {
  const refs = tabs.map(({ id, url, title }) => ({ id, url, title }));
  const site = new Map(refs.map((t) => [t.id, siteOf(t.url)]));
  return {
    idea,
    tabs: refs,
    items: found.map((item, n) => {
      const clashes = found.some((other, m) => m !== n && sameName(other.name, item.name));
      return { ...item, id: `i${n + 1}`, name: clashes ? `${item.name} (${site.get(item.tabId)})` : item.name };
    }),
  };
}

/**
 * Put a tab's freshly read facts into an app. Ids and names stay, so the app's
 * program still works. A value that can't be found or confirmed this time is
 * left as it was; items the page no longer shows are listed in `missing`.
 */
export function refreshTab(data: AppData, tabId: string, found: FoundItem[]): { data: AppData; missing: string[] } {
  const mine = data.items.filter((i) => i.tabId === tabId);
  const site = siteOf(data.tabs.find((t) => t.id === tabId)!.url);
  const matchFor = (item: Item) =>
    found.find((f) => sameName(f.name, item.name) || sameName(`${f.name} (${site})`, item.name)) ?? (mine.length === 1 && found.length === 1 ? found[0] : undefined);

  const missing: string[] = [];
  const items = data.items.map((item) => {
    if (item.tabId !== tabId) return item;
    const match = matchFor(item);
    if (!match) {
      missing.push(item.id);
      return item;
    }
    const facts: Record<string, Fact> = {};
    for (const key of new Set([...Object.keys(item.facts), ...Object.keys(match.facts)])) {
      const { was: _, ...before } = item.facts[key] ?? ({} as Fact);
      const now = match.facts[key];
      if (!now || (!now.confirmed && before.confirmed)) facts[key] = before as Fact;
      else if (item.facts[key] && now.text !== before.text) facts[key] = { ...now, was: before.text };
      else facts[key] = now;
    }
    return { ...item, facts };
  });
  return { data: { ...data, items }, missing };
}

/** The id the next tab added to an app gets. */
export function nextTabId(data: AppData): string {
  return `t${Math.max(0, ...data.tabs.map((t) => Number(t.id.slice(1)) || 0)) + 1}`;
}

/**
 * Add another page's items to an app ("Add to GenTab"). Existing ids and names
 * stay; new items get the next ids, and a name that clashes gets the site added.
 * Returns the ids of the items added.
 */
export function addTab(data: AppData, tab: TabRef, found: FoundItem[]): { data: AppData; added: string[] } {
  if (data.tabs.some((t) => t.id === tab.id || t.url === tab.url)) throw new Error("This page is already in the app.");
  const ref = { id: tab.id, url: tab.url, title: tab.title };
  let next = Math.max(0, ...data.items.map((i) => Number(i.id.slice(1)) || 0)) + 1;
  const items = found.map((item) => {
    const clashes = data.items.some((i) => sameName(i.name, item.name)) || found.some((o) => o !== item && sameName(o.name, item.name));
    return { ...item, tabId: tab.id, id: `i${next++}`, name: clashes ? `${item.name} (${siteOf(tab.url)})` : item.name };
  });
  return { data: { ...data, tabs: [...data.tabs, ref], items: [...data.items, ...items] }, added: items.map((i) => i.id) };
}
