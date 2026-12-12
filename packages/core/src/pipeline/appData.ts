import type { AppData, Fact, Idea, Item, TabDoc, TabRef } from "../types";

/** An item before it has an id: ids are given once every tab is in. */
export type FoundItem = Omit<Item, "id">;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The tab a fact was read from: its block ids start with the tab's id ("t3.12"). */
export function tabOfFact(fact: Fact): string | undefined {
  return fact.blockIds[0]?.split(".")[0];
}

/**
 * A name specific enough that two pages naming it mean the same thing: "Google
 * Pixel 10 Pro" on a spec sheet and in a review. A bare "Free" from two sites is
 * two different plans, so one-word names never merge.
 */
const specific = (name: string) => name.trim().split(/\s+/).length >= 2;

const normalized = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
function competing(primary: Fact, other: Fact, tabId: string): Fact {
  const alternatives = (primary.alternatives ?? []).filter(a => a.tabId !== tabId);
  if (primary.confirmed && other.confirmed && normalized(primary.text) !== normalized(other.text)) {
    alternatives.push({ tabId, text: other.text, quote: other.quote });
  }
  const { alternatives: previous, ...base } = primary;
  return alternatives.length ? { ...base, alternatives } : base;
}

/** One item per specific name, its facts gathered from every page; a confirmed value beats an unconfirmed one. */
function mergeSame(found: FoundItem[]): FoundItem[] {
  const out: FoundItem[] = [];
  for (const item of found) {
    const same = specific(item.name) ? out.find((o) => sameName(o.name, item.name)) : undefined;
    if (!same) {
      out.push({ ...item, facts: { ...item.facts } });
      continue;
    }
    for (const [key, fact] of Object.entries(item.facts)) {
      const have = same.facts[key];
      if (!have || (!have.confirmed && fact.confirmed)) same.facts[key] = fact;
      else if ((tabOfFact(have) ?? same.tabId) !== item.tabId && fact.confirmed)
        same.facts[key] = competing(have, fact, item.tabId);
    }
  }
  return out;
}

export function siteOf(url: string): string {
  return windowOf(url)?.app ?? new URL(url).hostname.replace(/^www\./, "");
}

const WINDOW = "origami-window:";

/** The address of a window on the person's Mac, used as a source the way a web page's URL is. */
export function windowUrl(app: string, title: string): string {
  return `${WINDOW}//app/${encodeURIComponent(app)}/${encodeURIComponent(title)}`;
}

/** The app and window title of a windowUrl, or null for a web page. */
export function windowOf(url: string): { app: string; title: string } | null {
  if (!url.startsWith(WINDOW)) return null;
  const [, , , app = "", title = ""] = url.split("/");
  return { app: decodeURIComponent(app), title: decodeURIComponent(title) };
}

/**
 * Put every tab's items together. The same thing found on several pages becomes
 * one item; names that still clash ("Free" from two sites) get the site added.
 */
export function buildAppData(idea: Idea, tabs: TabRef[], all: FoundItem[]): AppData {
  const found = mergeSame(all);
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
  const involved = (item: Item) => item.tabId === tabId || Object.values(item.facts).some((f) => tabOfFact(f) === tabId || f.alternatives?.some(a => a.tabId === tabId));
  const mine = data.items.filter(involved);
  const site = siteOf(data.tabs.find((t) => t.id === tabId)!.url);
  // A page can switch to a different product or variant between reads.
  const renamed = (a: string, b: string) => {
    const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
    const [x,y] = [words(a), words(b)];
    if (!x.length || !y.length) return false;
    const identity = (parts: string[]) => parts.filter(w => /\d|^(?:pro|max|plus|mini|ultra|lite)$/.test(w)).join(" ");
    return identity(x) === identity(y) && (x.every(w => y.includes(w)) || y.every(w => x.includes(w)));
  };
  const matchFor = (item: Item) =>
    found.find((f) => sameName(f.name, item.name) || sameName(`${f.name} (${site})`, item.name)) ?? (mine.length === 1 && found.length === 1 && renamed(item.name, found[0]!.name) ? found[0] : undefined);

  const missing: string[] = [];
  const items = data.items.map((item) => {
    if (!involved(item)) return item;
    const match = matchFor(item);
    if (!match) {
      if (item.tabId === tabId) missing.push(item.id);
      return item;
    }
    const facts: Record<string, Fact> = {};
    for (const key of new Set([...Object.keys(item.facts), ...Object.keys(match.facts)])) {
      const { was: _, ...before } = item.facts[key] ?? ({} as Fact);
      const now = match.facts[key];
      // A value read from another page is that page's to change.
      if (item.facts[key] && tabOfFact(item.facts[key]!) !== undefined && tabOfFact(item.facts[key]!) !== tabId) {
        const original = item.facts[key]!;
        facts[key] = now?.confirmed ? competing(original, now, tabId) : original;
        continue;
      }
      if (!now || (!now.confirmed && before.confirmed)) facts[key] = before as Fact;
      else {
        const alternatives = before.alternatives?.filter(a => normalized(a.text) !== normalized(now.text));
        facts[key] = { ...now, ...(alternatives?.length ? { alternatives } : {}),
          ...(item.facts[key] && now.text !== before.text ? { was: before.text } : {}) };
      }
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
  if (data.tabs.some((t) => t.id === tab.id || (t.url === tab.url && !windowOf(tab.url)))) throw new Error("This page is already in the app.");
  const ref = { id: tab.id, url: tab.url, title: tab.title };
  let next = Math.max(0, ...data.items.map((i) => Number(i.id.slice(1)) || 0)) + 1;
  const items = found.map((item) => {
    const clashes = data.items.some((i) => sameName(i.name, item.name)) || found.some((o) => o !== item && sameName(o.name, item.name));
    return { ...item, tabId: tab.id, id: `i${next++}`, name: clashes ? `${item.name} (${siteOf(tab.url)})` : item.name };
  });
  return { data: { ...data, tabs: [...data.tabs, ref], items: [...data.items, ...items] }, added: items.map((i) => i.id) };
}

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];

/**
 * A picture for each item, from its own page: one whose alt text names it, or,
 * when the page is about that item alone, the page's share image. Never a guess
 * across pages.
 */
export function withPictures(data: AppData, docs: Pick<TabDoc, "id" | "images">[]): AppData {
  const images = new Map(docs.map((d) => [d.id, d.images ?? []]));
  const perTab = new Map<string, number>();
  for (const item of data.items) perTab.set(item.tabId, (perTab.get(item.tabId) ?? 0) + 1);
  return {
    ...data,
    items: data.items.map((item) => {
      // Only items from the pages given; the rest are left exactly as they are.
      if (item.image || !images.has(item.tabId)) return item;
      const pics = images.get(item.tabId)!;
      const name = words(item.name.replace(/\s*\([^)]*\)$/, ""));
      let best = 0;
      let image = perTab.get(item.tabId) === 1 ? pics.find((p) => p.share)?.src ?? null : null;
      for (const pic of pics) {
        const alt = new Set(words(pic.alt));
        const matches = name.filter((word) => alt.has(word)).length;
        if (matches > best && matches >= 0.6 * name.length) {
          best = matches;
          image = pic.src;
        }
      }
      return { ...item, image };
    }),
  };
}
