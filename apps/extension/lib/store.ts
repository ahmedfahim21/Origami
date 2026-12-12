import type { AppData, Idea, TabDoc } from "@origami/core";
import { browser } from "wxt/browser";

/** An app, kept in the browser. */
export interface SavedApp {
  id: string;
  createdAt: number;
  idea: Idea;
  /** The pages it's made from; dropped once it's built. */
  docs: TabDoc[];
  /** Null until it's built. */
  built: { data: AppData; program: string; readAt: number } | null;
  /** What the user has changed in it: ticks, weights, order. */
  state: Record<string, unknown>;
  /** What they said they wanted, when it started from a search. */
  goal: string | null;
  /** The tab group its pages were opened in. */
  groupId: number | null;
}

/** A page someone chose to add to an app from the pointer, waiting for the app's tab to take it. */
export interface PendingAdd {
  tabId: number;
  url: string;
  title: string;
}

const PREFIX = "app:";

export async function saveApp(app: SavedApp): Promise<void> {
  await browser.storage.local.set({ [PREFIX + app.id]: app });
}

export async function createApp(idea: Idea, docs: TabDoc[], from: { goal?: string | null; groupId?: number | null } = {}): Promise<SavedApp> {
  const app: SavedApp = { id: crypto.randomUUID(), createdAt: Date.now(), idea, docs, built: null, state: {}, goal: from.goal ?? null, groupId: from.groupId ?? null };
  await saveApp(app);
  return app;
}

export async function getApp(id: string): Promise<SavedApp | null> {
  const key = PREFIX + id;
  return ((await browser.storage.local.get(key))[key] as SavedApp | undefined) ?? null;
}

/** Newest first. */
export async function listApps(): Promise<SavedApp[]> {
  const all = await browser.storage.local.get(null);
  return Object.entries(all)
    .flatMap(([k, v]) => (k.startsWith(PREFIX) ? [v as SavedApp] : []))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteApp(id: string): Promise<void> {
  await browser.storage.local.remove([PREFIX + id, addsKey(id)]);
}

export const addsKey = (appId: string) => `adds:${appId}`;

export async function queueAdd(appId: string, add: PendingAdd): Promise<void> {
  const key = addsKey(appId);
  const queued = ((await browser.storage.local.get(key))[key] as PendingAdd[] | undefined) ?? [];
  if (!queued.some((a) => a.url === add.url)) await browser.storage.local.set({ [key]: [...queued, add] });
}

/** Take every waiting page, so each is added once. */
export async function takeAdds(appId: string): Promise<PendingAdd[]> {
  const key = addsKey(appId);
  const queued = ((await browser.storage.local.get(key))[key] as PendingAdd[] | undefined) ?? [];
  if (queued.length) await browser.storage.local.remove(key);
  return queued;
}

export const appPath = (id: string) => `/app.html?id=${id}`;
