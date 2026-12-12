import type { FoundPage, Idea } from "@origami/core";
import { browser } from "wxt/browser";

/** A task, Disco-style: a conversation, the pages it opened, and the GenTabs made from them. */

export interface PageEntry extends FoundPage {
  image: string | null;
  description: string | null;
}

export type ChatItem =
  | { kind: "user"; text: string }
  | { kind: "reply"; text: string; urls: string[] }
  | { kind: "ideas"; ideas: Idea[] }
  | { kind: "made"; appId: string; title: string }
  | { kind: "error"; text: string };

export interface Workspace {
  id: string;
  createdAt: number;
  title: string;
  items: ChatItem[];
  pages: PageEntry[];
}

const PREFIX = "ws:";

export async function saveWorkspace(ws: Workspace): Promise<void> {
  await browser.storage.local.set({ [PREFIX + ws.id]: ws });
}

export function newWorkspace(title: string): Workspace {
  return { id: crypto.randomUUID(), createdAt: Date.now(), title, items: [], pages: [] };
}

/** Newest first. */
export async function listWorkspaces(): Promise<Workspace[]> {
  const all = await browser.storage.local.get(null);
  return Object.entries(all)
    .flatMap(([k, v]) => (k.startsWith(PREFIX) ? [v as Workspace] : []))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteWorkspace(ws: Workspace): Promise<void> {
  const apps = ws.items.flatMap((i) => (i.kind === "made" ? [`app:${i.appId}`, `adds:${i.appId}`] : []));
  await browser.storage.local.remove([PREFIX + ws.id, ...apps]);
}

/** Add pages not already in, keeping the order they were found in. */
export function withPages(ws: Workspace, pages: FoundPage[]): Workspace {
  const have = new Set(ws.pages.map((p) => p.url));
  return { ...ws, pages: [...ws.pages, ...pages.filter((p) => !have.has(p.url)).map((p) => ({ ...p, image: null, description: null }))] };
}

export const WORKSPACE_PATH = "/workspace.html";
const ASK_KEY = "workspace:ask";

/** Bring the workspace forward, opening it if it isn't open. */
export async function openWorkspace(): Promise<void> {
  // WXT's getURL types lag behind new pages until `wxt prepare`; the path is ours.
  const url = (browser.runtime as unknown as { getURL: (path: string) => string }).getURL(WORKSPACE_PATH);
  const [tab] = await browser.tabs.query({ url });
  if (tab?.id) {
    await browser.tabs.update(tab.id, { active: true });
    await browser.windows.update(tab.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url, active: true });
  }
}

/** Start a new task in the workspace with this question. */
export async function askInWorkspace(text: string): Promise<void> {
  await browser.storage.session.set({ [ASK_KEY]: text });
  await openWorkspace();
}

/** A question handed over from elsewhere, taken once. */
export async function takeAsk(): Promise<string | null> {
  const got = (await browser.storage.session.get(ASK_KEY))[ASK_KEY];
  if (typeof got !== "string") return null;
  await browser.storage.session.remove(ASK_KEY);
  return got;
}

export function onAsk(listener: () => void): () => void {
  const on = (changes: Record<string, { newValue?: unknown }>) => {
    if (typeof changes[ASK_KEY]?.newValue === "string") listener();
  };
  browser.storage.session.onChanged.addListener(on);
  return () => browser.storage.session.onChanged.removeListener(on);
}
