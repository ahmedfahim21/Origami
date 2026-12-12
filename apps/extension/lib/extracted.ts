import type { FoundItem, Idea, TabDoc } from "@origami/core";
import { browser } from "wxt/browser";

import { extract } from "./api";

/**
 * What was found on a page, kept by what the page said and what was asked of
 * it. Reading the same words for the same fields again costs nothing: a refresh
 * of a page that hasn't changed makes no model call, and neither does building
 * a second app from the same pages with the same idea.
 */

const PREFIX = "extracted:";
const INDEX = "extracted";
/** Past this many, the oldest are dropped. */
const KEEP = 200;

interface Kept {
  found: FoundItem[];
  at: number;
}

async function keyOf(doc: TabDoc, idea: Idea): Promise<string> {
  // The tab id is part of it: found items point at blocks by "<tabId>.<n>".
  const what = JSON.stringify([doc.id, doc.url, doc.blocks.map((b) => b.text), idea.item, idea.fields]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(what));
  return PREFIX + [...new Uint8Array(hash).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The items on a page, from what was kept when its words are the same, else asked for. `kept` says which. */
export async function extractOnce(doc: TabDoc, idea: Idea, signal?: AbortSignal): Promise<{ found: FoundItem[]; kept: boolean }> {
  const key = await keyOf(doc, idea);
  const hit = (await browser.storage.local.get(key))[key] as Kept | undefined;
  if (hit) return { found: hit.found, kept: true };
  const found = await extract(doc, idea, signal);
  const index = (((await browser.storage.local.get(INDEX))[INDEX] as string[] | undefined) ?? []).filter((k) => k !== key);
  index.push(key);
  const dropped = index.splice(0, Math.max(0, index.length - KEEP));
  await browser.storage.local.set({ [key]: { found, at: Date.now() } satisfies Kept, [INDEX]: index });
  if (dropped.length) await browser.storage.local.remove(dropped);
  return { found, kept: false };
}
