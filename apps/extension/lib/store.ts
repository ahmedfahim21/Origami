import type { AppData, Idea, TabDoc } from "@burned/core";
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
}

const PREFIX = "app:";

export async function saveApp(app: SavedApp): Promise<void> {
  await browser.storage.local.set({ [PREFIX + app.id]: app });
}

export async function createApp(idea: Idea, docs: TabDoc[]): Promise<SavedApp> {
  const app: SavedApp = { id: crypto.randomUUID(), createdAt: Date.now(), idea, docs, built: null, state: {} };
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
  await browser.storage.local.remove(PREFIX + id);
}
