import { type AppData, buildAppData, type FoundItem, type Idea, refreshTab, siteOf, type TabDoc } from "@burned/core";

import { compose, extract } from "./api";
import { readFresh } from "./tabs";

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

/** One page failing doesn't stop the rest; its failure is reported in `tabs`. */
export async function buildApp(idea: Idea, docs: TabDoc[], onProgress: (p: BuildProgress) => void): Promise<{ data: AppData; program: string }> {
  const tabs: Record<string, TabProgress> = Object.fromEntries(docs.map((d) => [d.id, { status: "working", note: "" }]));
  let program: string | null = null;
  let data: AppData | null = null;
  const report = () => onProgress({ tabs: { ...tabs }, program, data });
  report();

  const found = await Promise.all(
    docs.map(async (doc): Promise<FoundItem[]> => {
      try {
        const items = await extract(doc, idea);
        tabs[doc.id] = items.length ? { status: "done", note: `${items.length} found` } : { status: "failed", note: `No ${idea.item} found` };
        return items;
      } catch (err) {
        tabs[doc.id] = { status: "failed", note: message(err) };
        return [];
      } finally {
        report();
      }
    }),
  );
  data = buildAppData(idea, docs, found.flat());
  if (data.items.length === 0) {
    const reasons = new Set(Object.values(tabs).map((t) => t.note));
    throw new Error(`Nothing to build with. ${[...reasons].join(". ")}.`.replace(/\.\.$/, "."));
  }

  let text = "";
  let repairing = false;
  for await (const event of compose(data)) {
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
  throw new Error("Burned's server stopped before the app was finished.");
}

export interface RefreshResult {
  data: AppData;
  /** How many values are different now. */
  changed: number;
  problems: string[];
}

/** Read every page again and update the app's values. Pages that fail keep what they had. */
export async function refreshApp(data: AppData, onProgress: (done: number) => void): Promise<RefreshResult> {
  const problems: string[] = [];
  let done = 0;
  const read = await Promise.all(
    data.tabs.map(async ({ id, url }) => {
      try {
        return { id, found: await extract(await readFresh(url, id), data.idea) };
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
  return { data: next, changed, problems };
}
