import type { TabDoc } from "@origami/core";
import { browser } from "wxt/browser";

import type { Wanted } from "./page";

/** The browser's tabs: reading them, and finding a value's place in them. */

const LOAD_TIMEOUT_MS = 25_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const withoutHash = (url: string) => url.replace(/#.*$/, "");

export interface OpenTab {
  id: number;
  title: string;
  url: string;
  icon: string | null;
}

/** This window's tabs that can be read: websites, not Chrome's own pages. */
export async function listTabs(): Promise<OpenTab[]> {
  const tabs = await browser.tabs.query({ currentWindow: true });
  return tabs.flatMap((t) => (t.id !== undefined && t.url && /^https?:/.test(t.url) ? [{ id: t.id, title: t.title || t.url, url: t.url, icon: t.favIconUrl || null }] : []));
}

/**
 * Wait until a tab is on its page, waking it first if Chrome put it to sleep to
 * save memory. Not until it's "complete": ads can hold that up long after the
 * text is there, and executeScript waits for the text itself.
 */
async function arrived(tabId: number): Promise<void> {
  if ((await browser.tabs.get(tabId)).discarded) await browser.tabs.reload(tabId);
  const deadline = Date.now() + LOAD_TIMEOUT_MS;
  for (;;) {
    const tab = await browser.tabs.get(tabId);
    if (!tab.pendingUrl && !tab.discarded && tab.url?.startsWith("http")) return;
    if (Date.now() > deadline) throw new Error("The page took too long to load.");
    await sleep(100);
  }
}

function inTime<T>(work: Promise<T>): Promise<T> {
  return Promise.race([work, sleep(LOAD_TIMEOUT_MS).then(() => Promise.reject(new Error("The page took too long to load.")))]);
}

async function run<T>(tabId: number, file: "read" | "highlight"): Promise<T> {
  const [frame] = await inTime(browser.scripting.executeScript({ target: { tabId }, files: [`/${file}.js`] as never }));
  if (frame?.result === undefined || frame.result === null) throw new Error("Chrome doesn't let extensions read this page.");
  return frame.result as T;
}

/** A tab's text, with blocks numbered under `docId`. */
export async function readTab(tabId: number, docId: string): Promise<TabDoc> {
  await arrived(tabId);
  const doc = await run<TabDoc>(tabId, "read");
  if (doc.blocks.length === 0) throw new Error("There's no text on this page.");
  return { ...doc, id: docId, title: doc.title.slice(0, 500), blocks: doc.blocks.map((b, n) => ({ id: `${docId}.${n + 1}`, text: b.text })) };
}

/** A page as it is right now, read in a background tab so the user's own tab isn't reloaded. */
export async function readFresh(url: string, docId: string): Promise<TabDoc> {
  const tab = await browser.tabs.create({ url, active: false });
  try {
    let doc = await readTab(tab.id!, docId);
    // Many sites fill in prices after loading: read until it stops changing.
    for (let tries = 0; tries < 4; tries++) {
      await sleep(700);
      const again = await readTab(tab.id!, docId);
      const settled = JSON.stringify(again.blocks) === JSON.stringify(doc.blocks);
      doc = again;
      if (settled) break;
    }
    return doc;
  } finally {
    await browser.tabs.remove(tab.id!);
  }
}

/** Show a page, and highlight a line on it. Returns whether the line is still there. */
export async function showSource({ url, quote, value }: { url: string; quote: string | null; value: string | null }): Promise<boolean> {
  const open = (await browser.tabs.query({})).find((t) => t.url && withoutHash(t.url) === withoutHash(url));
  const tab = open ?? (await browser.tabs.create({ url, active: true }));
  const id = tab.id!;
  if (open) {
    await browser.tabs.update(id, { active: true });
    await browser.windows.update(tab.windowId, { focused: true });
  }
  if (quote === null) return true;
  await arrived(id);
  const wanted: Wanted = { quote, value };
  await browser.scripting.executeScript({
    target: { tabId: id },
    func: (w: Wanted) => {
      globalThis.origamiWanted = w;
    },
    args: [wanted],
  });
  for (let tries = 0; tries < 6; tries++) {
    if (await run<boolean>(id, "highlight")) return true;
    await sleep(500);
  }
  return false;
}
