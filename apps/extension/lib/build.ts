import { addTab, type AppData, buildAppData, withPictures, type FoundItem, type Idea, nextTabId, refreshTab, siteOf, type TabDoc } from "@origami/core";
import { browser } from "wxt/browser";

import { compose, refine } from "./api";
import { extractOnce } from "./extracted";
import { readFresh, readTab } from "./tabs";

/** Making an app from pages, and bringing one up to date. */

export interface TabProgress {
  status: "working" | "done" | "failed";
  /** "4 found", or why it failed. */
  note: string;
}

export interface BuildProgress {
  tabs: Record<string, TabProgress>;
  /** The app so far; null until writing starts. */
  program: string | null;
  /** What it's made from; null until every page has been read. */
  data: AppData | null;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * One page failing doesn't stop the rest; its failure is reported in `tabs`.
 * `signal` stops it all, the server's model calls included, and rejects with an AbortError.
 */
export async function buildApp(idea: Idea, docs: TabDoc[], onProgress: (p: BuildProgress) => void, signal?: AbortSignal): Promise<{ data: AppData; program: string }> {
  const tabs: Record<string, TabProgress> = Object.fromEntries(docs.map((d) => [d.id, { status: "working", note: "" }]));
  let program: string | null = null;
  let data: AppData | null = null;
  const report = () => onProgress({ tabs: { ...tabs }, program, data });
  report();

  const found = await Promise.all(
    docs.map(async (doc): Promise<FoundItem[]> => {
      try {
        const { found: items } = await extractOnce(doc, idea, signal);
        tabs[doc.id] = items.length ? { status: "done", note: `${items.length} found` } : { status: "failed", note: `No ${idea.item} found` };
        return items;
      } catch (err) {
        // Stopped, not failed: let it end the build.
        if (signal?.aborted) throw err;
        tabs[doc.id] = { status: "failed", note: message(err) };
        return [];
      } finally {
        report();
      }
    }),
  );
  signal?.throwIfAborted();
  data = withPictures(buildAppData(idea, docs, found.flat()), docs);
  if (data.items.length === 0) {
    const reasons = new Set(Object.values(tabs).map((t) => t.note));
    throw new Error(`Nothing to build with. ${[...reasons].join(". ")}.`.replace(/\.\.$/, "."));
  }

  let text = "";
  let repairing = false;
  for await (const event of compose(data, signal)) {
    if (event.type === "done") return { data, program: event.program };
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "repairing") repairing = true;
    // While it's being repaired, the first try stays on screen.
    else if (!repairing) {
      text += event.text;
      program = text;
      report();
    }
  }
  throw new Error("Origami's server stopped before the app was finished.");
}

export interface RefreshResult {
  data: AppData;
  /** How many values are different now. */
  changed: number;
  /** Pages whose words were the same as last time, so nothing was asked of the model for them. */
  unchanged: number;
  problems: string[];
}

/** Read every page again and update the app's values. Pages that fail keep what they had. */
export async function refreshApp(data: AppData, onProgress: (done: number) => void): Promise<RefreshResult> {
  const problems: string[] = [];
  let done = 0;
  let unchanged = 0;
  const read = await Promise.all(
    data.tabs.map(async ({ id, url }) => {
      try {
        const { found, kept } = await extractOnce(await readFresh(url, id), data.idea);
        if (kept) unchanged++;
        return { id, found };
      } catch (err) {
        problems.push(`${siteOf(url)}: ${message(err)}`);
        return null;
      } finally {
        onProgress(++done);
      }
    }),
  );
  let next = data;
  for (const tab of read) {
    if (!tab) continue;
    const { data: merged, missing } = refreshTab(next, tab.id, tab.found);
    next = merged;
    for (const id of missing) problems.push(`Couldn't find ${data.items.find((i) => i.id === id)!.name} this time`);
  }
  const changed = next.items.flatMap((i) => Object.values(i.facts)).filter((f) => f.was !== undefined).length;
  return { data: next, changed, unchanged, problems };
}

/** Run a change request; the whole new program once it's checked. Nothing changes on screen until then. */
export async function changeApp(data: AppData, program: string, request: string): Promise<string> {
  for await (const event of refine(data, program, request)) {
    if (event.type === "done") return event.program;
    if (event.type === "error") throw new Error(event.message);
  }
  throw new Error("Origami's server stopped before the change was finished.");
}

export interface Added {
  data: AppData;
  /** Ids of the new items. */
  added: string[];
  /** What to ask for so the app shows them. */
  request: string;
}

/** Read one more page into an app: from its tab if it's still open on that page, else fresh. */
export async function addPage(data: AppData, page: { tabId: number; url: string }): Promise<Added> {
  const id = nextTabId(data);
  const open = await browser.tabs.get(page.tabId).then(
    (t) => t.url === page.url,
    () => false, // The tab was closed since: read the page fresh instead.
  );
  const doc = open ? await readTab(page.tabId, id) : await readFresh(page.url, id);
  const { found } = await extractOnce(doc, data.idea);
  const site = siteOf(page.url);
  if (found.length === 0) throw new Error(`No ${data.idea.item} found on ${site}.`);
  const { data: grown, added } = addTab(data, doc, found);
  const next = withPictures(grown, [doc]);
  const plural = added.length === 1 ? `${data.idea.item} ${added[0]}` : `${data.idea.item}s ${added.join(", ")}`;
  return { data: next, added, request: `Add the new ${plural} from ${site} everywhere the other ${data.idea.item}s appear.` };
}
