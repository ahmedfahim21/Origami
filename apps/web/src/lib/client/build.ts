"use client";

import {
  addTab,
  nextTabId,
  windowOf,
  type AppData,
  buildAppData,
  type ComposeEvent,
  type FoundItem,
  type Idea,
  type MakeEvent,
  refreshTab,
  siteOf,
  type TabDoc,
  withPictures,
} from "@origami/core";

import type { ApiApp } from "@/lib/rows";

import { studyStream, type StudyDraft } from "./study";
import { fingerprint } from "./fingerprints";
import { call, json, lines } from "./api";

/** Making an app from pages and bringing one up to date, through this site's API. */

export interface PageProgress {
  status: "working" | "done" | "failed";
  /** "4 found", or why it failed. */
  note: string;
}

export interface BuildProgress {
  pages: Record<string, PageProgress>;
  program: string | null;
  data: AppData | null;
  phase: "reading" | "writing" | "saving";
  study?: StudyDraft;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** One page failing doesn't stop the rest. `signal` stops everything, the server's model calls included. */
export async function buildApp(
  idea: Idea,
  docs: TabDoc[],
  about: string,
  onProgress: (p: BuildProgress) => void,
  signal: AbortSignal,
): Promise<{ data: AppData; program: string; state?: Record<string, unknown> }> {
  const pages: Record<string, PageProgress> = Object.fromEntries(docs.map((d) => [d.id, { status: "working", note: "" }]));
  let program: string | null = null;
  let data: AppData | null = null;
  let phase: BuildProgress["phase"] = "reading";
  let study: StudyDraft | undefined;
  const report = () => onProgress({ pages: { ...pages }, program, data, phase, study });
  const schedule = studyStream(draft => { study = draft; report(); });
  report();

  const found = await Promise.all(
    docs.map(async (doc): Promise<FoundItem[]> => {
      try {
        const { items } = await json<{ items: FoundItem[] }>("extract", { body: { tab: doc, idea }, signal });
        pages[doc.id] = items.length ? { status: "done", note: `${items.length} found` } : { status: "failed", note: `No ${idea.item} found` };
        return items;
      } catch (err) {
        if (signal.aborted) throw err;
        // Out of allowance stops the build: every other page would fail the same way.
        if (err instanceof Error && "status" in err && err.status === 429) throw err;
        pages[doc.id] = { status: "failed", note: message(err) };
        return [];
      } finally {
        report();
      }
    }),
  );
  signal.throwIfAborted();
  data = withPictures(buildAppData(idea, docs, found.flat()), docs);
  if (data.items.length === 0) {
    const reasons = new Set(Object.values(pages).map((t) => t.note));
    throw new Error(`Nothing to build with. ${[...reasons].join(". ")}.`.replace(/\.\.$/, "."));
  }
  phase = "writing";
  report();

  let text = "";
  let repairing = false;
  const res = await call("compose", { body: { data, about: about || undefined }, signal });
  for await (const event of lines<ComposeEvent>(res)) {
    if (event.type === "study") { schedule.receive(event); continue; }
    if (event.type === "done") {
      const state = schedule.finish();
      phase = "saving";
      report();
      return { data, program: event.program, state };
    }
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "repairing") repairing = true;
    else if (!repairing) {
      text += event.text;
      program = text;
      report();
    }
  }
  throw new Error("Origami's server stopped before the app was finished.");
}

/** A change request; the whole new program once it's checked. */
export async function changeApp(data: AppData, program: string, request: string, about: string, signal?: AbortSignal): Promise<string> {
  const res = await call("refine", { body: { data, program, request, about: about || undefined }, signal });
  for await (const event of lines<ComposeEvent>(res)) {
    if (event.type === "done") return event.program;
    if (event.type === "error") throw new Error(event.message);
  }
  throw new Error("Origami's server stopped before the change was finished.");
}

export interface ReadResult {
  id: string;
  url: string;
  doc?: TabDoc;
  error?: string;
}

/** Pages read on the server, in batches of eight. */
export async function readPages(pages: { id: string; url: string }[], signal?: AbortSignal): Promise<ReadResult[]> {
  const out: ReadResult[] = [];
  for (let i = 0; i < pages.length; i += 8) {
    out.push(...(await json<{ pages: ReadResult[] }>("read", { body: { pages: pages.slice(i, i + 8) }, signal })).pages);
  }
  return out;
}

export interface RefreshResult {
  data: AppData;
  changed: number;
  problems: string[];
}

/** Read every page again and update the app's values. Pages that fail keep what they had. */
interface RefreshScope {
  ids: Set<string>;
  windows: TabDoc[];
  fingerprints: Map<string, string>;
}

export async function refreshApp(data: AppData, scope?: RefreshScope): Promise<RefreshResult> {
  const problems: string[] = [];
  const pages = data.tabs.filter((t) => !windowOf(t.url) && (!scope || scope.ids.has(t.id)));
  if (!pages.length && !scope) throw new Error("This app only uses Mac windows. Capture them again on your Mac.");
  const read = await readPages(pages.map(({ id, url }) => ({ id, url })));
  if (scope) {
    for (const tab of data.tabs.filter(t => scope.ids.has(t.id) && windowOf(t.url))) {
      const doc = scope.windows.find(d => d.id === tab.id && d.url === tab.url);
      read.push({ id: tab.id, url: tab.url, doc, error: "Reopen the original window to refresh it." });
    }
  }
  let skipped = 0;
  const fresh = await Promise.all(
    read.map(async (r) => {
      if (!r.doc?.blocks.length) {
        problems.push(`${siteOf(r.url)}: ${r.error ?? "Nothing readable"}`);
        return null;
      }
      try {
        let digest: string | undefined;
        if (scope) {
          digest = await fingerprint([r.doc, data.idea.fields]);
          if (scope.fingerprints.get(r.id) === digest) { skipped++; return null; }
        }
        const found = (await json<{ items: FoundItem[] }>("extract", { body: { tab: r.doc, idea: data.idea } })).items;
        return { id: r.id, doc: r.doc, found, digest };
      } catch (err) {
        if (err instanceof Error && "status" in err && err.status === 429) throw err;
        problems.push(`${siteOf(r.url)}: ${message(err)}`);
        return null;
      }
    }),
  );
  if (!fresh.some((tab) => tab?.found.length)) {
    if (skipped) return { data, changed: 0, problems };
    throw new Error("No sources could be updated. " + problems.join(" · "));
  }
  // A failed page keeps its last known values, but its previous changes are not new.
  let next: AppData = scope ? data : {
    ...data,
    items: data.items.map((item) => ({
      ...item,
      facts: Object.fromEntries(Object.entries(item.facts).map(([key, { was, ...fact }]) => [key, fact])),
    })),
  };
  for (const tab of fresh) {
    if (!tab) continue;
    if (!tab.found.length) {
      problems.push(siteOf(data.tabs.find((t) => t.id === tab.id)!.url) + ": no matching items");
      continue;
    }
    const { data: merged, missing } = refreshTab(next, tab.id, tab.found);
    if (scope && tab.digest && missing.length === 0) scope.fingerprints.set(tab.id, tab.digest);
    next = tab.doc.images?.length ? withPictures(merged, [tab.doc]) : merged;
    for (const id of missing) problems.push(`Couldn't find ${data.items.find((i) => i.id === id)!.name} this time`);
  }
  const changed = next.items.flatMap((i) => Object.values(i.facts)).filter((f) => f.was !== undefined).length;
  return { data: next, changed, problems };
}

/** Read and extract the new page against the existing schema, preserving stored ids and controls. */
export async function addSource(data: AppData, input: string) {
  const url = new URL(input.trim());
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Use a public http or https link.");
  if (data.tabs.length >= 12) throw new Error("This app already has 12 sources.");
  if (data.tabs.some((t) => new URL(t.url).href === url.href)) throw new Error("This page is already in the app.");
  const id = nextTabId(data);
  const [page] = await readPages([{ id, url: url.href }]);
  if (!page?.doc?.blocks.length) throw new Error(page?.error ?? "Nothing readable on this page.");
  const { items } = await json<{ items: FoundItem[] }>("extract", { body: { tab: page.doc, idea: data.idea } });
  if (!items.length) throw new Error("No matching items found on that page.");
  if (items.length + data.items.length > 96) throw new Error("Adding this page would exceed 96 items.");
  const { data: next, added } = addTab(data, page.doc, items);
  return { data: withPictures(next, [page.doc]), added };
}

export interface MakeBody {
  docs: TabDoc[];
  interactive?: boolean;
  question?: string;
  pictures: { tabId: string; app: string; png: string }[];
  goal?: string;
  about?: string;
}

export class Clarification extends Error {
  constructor(readonly question: string, readonly choices: string[], readonly docs: TabDoc[] = [], readonly goal = "") {
    super(question);
  }
}

export interface MakeHandlers {
  idea(idea: Idea): void;
  rows?(tabId: string, items: FoundItem[], docs: TabDoc[]): void;
  study?(event: Extract<MakeEvent, { type: "study" }>): void;
  repairing?(): void;
  found(tabId: string, count: number, error?: string, names?: string[]): void;
  /** The facts are in; the app is about to be written. */
  data(data: AppData): void;
  checkpoint?(data: AppData, docs: TabDoc[]): void;
  /** The app so far, while it's first written (a repair isn't shown half-done). */
  program(text: string): void;
}

// A hard total time limit would kill an actively streaming build. Reset the
// deadline on each real event, including during validation and repairs.
async function* buildEvents(route: string, body: unknown, signal: AbortSignal) {
  const controller = new AbortController();
  const stop = () => controller.abort(signal.reason);
  signal.throwIfAborted();
  signal.addEventListener("abort", stop, { once: true });
  const timeout = () => controller.abort(new Error("No build updates for two minutes. Try again."));
  let timer = setTimeout(timeout, 120_000);
  try {
    const res = await call(route, { body, signal: controller.signal });
    for await (const event of lines<MakeEvent>(res)) {
      clearTimeout(timer);
      timer = setTimeout(timeout, 120_000);
      yield event;
    }
  } catch (error) {
    if (controller.signal.aborted) throw controller.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    controller.abort();
  }
}

/** Everything in one request (the Mac notch's path): the idea, each page as it's read, then the app as it's written. */
export async function makeApp(body: MakeBody, on: MakeHandlers, signal: AbortSignal, resume?: AppData, study?: StudyDraft): Promise<{ idea: Idea; data: AppData; program: string; docs: TabDoc[] }> {
  const docs = [...body.docs];
  let idea: Idea | null = resume?.idea ?? null;
  let data: AppData | null = resume ?? null;
  let text = "";
  let repairing = false;
  const route = resume ? "compose" : "make";
  const request = resume ? {
    data: resume, about: body.about, goal: body.goal,
    resume: study?.days.length ? { days: study.days, total: study.total } : undefined,
  } : body;
  for await (const e of buildEvents(route, request, signal)) {
    if (e.type === "clarify") throw new Clarification(e.question, e.choices, docs, body.goal);
    if (e.type === "pictures") docs.push(...e.docs);
    else if (e.type === "idea") on.idea((idea = e.idea));
    else if (e.type === "found") {
      if (e.rows?.length) on.rows?.(e.tabId, e.rows, docs);
      on.found(e.tabId, e.count, e.error, e.names);
    }
    else if (e.type === "data") {
      data = e.data;
      on.checkpoint?.(data, [...docs]);
      on.data(data);
    }
    else if (e.type === "study") on.study?.(e);
    else if (e.type === "repairing") { repairing = true; on.repairing?.(); }
    else if (e.type === "delta") {
      if (repairing) continue;
      text += e.text;
      on.program(text);
    } else if (e.type === "error") throw new Error(e.message);
    else if (e.type === "done") {
      if (!idea || !data) throw new Error("Origami's server finished the app without saying what it was made from.");
      return { idea, data, program: e.program, docs: docs.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })) };
    }
  }
  throw new Error("Origami's server stopped before the app was finished.");
}

/** A made app, saved to the person's library, built and ready. */
export async function saveMade(made: { idea: Idea; data: AppData; program: string; docs: TabDoc[] }, signal?: AbortSignal, state?: Record<string, unknown>, checkpoint?: { id?: string }): Promise<ApiApp> {
  const id = checkpoint?.id ?? (await json<ApiApp>("apps", { body: { idea: made.idea, docs: made.docs }, signal })).id;
  if (checkpoint) checkpoint.id = id;
  return json<ApiApp>(`apps/${id}`, {
    method: "PATCH",
    body: { data: made.data, program: made.program, state, readAt: new Date().toISOString(), docs: [] },
    signal,
  });
}
