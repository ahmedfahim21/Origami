"use client";

import { buildAppData, type FoundItem, type Idea, type AppData, type FoundPages, type TabDoc, siteOf } from "@origami/core";

import type { MakeParts } from "@/lib/notch";
import type { ApiApp } from "@/lib/rows";

import { studyStream, type StudyDraft } from "./study";
import { json } from "./api";
import { makeApp, readPages, saveMade } from "./build";

/** The web's one box: a goal, links, or both, straight to a saved app. */

/** At most this many pages go into one app. */
export const MAX_LINKS = 12;

/** Links pasted into the box, and what's left as the goal. Trailing punctuation isn't part of a link. */
export function linksIn(text: string): { urls: string[]; goal: string } {
  const urls: string[] = [];
  const goal = text
    .replace(/https?:\/\/[^\s<>"']+/g, (raw) => {
      const url = raw.replace(/[),.;:!?\]]+$/, "");
      try {
        const parsed = new URL(url);
        if (!urls.includes(parsed.href)) urls.push(parsed.href);
      } catch {
        return raw; // Not a link after all: it stays part of the goal.
      }
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { urls, goal };
}

export function inputProblem(text: string) {
  const { urls, goal } = linksIn(text);
  if (urls.length > MAX_LINKS) return "Use up to 12 links. Remove " + (urls.length - MAX_LINKS) + " to continue.";
  if (goal.length > 500) return "Keep the request under 501 characters. Links are counted separately.";
  if (!urls.length && goal.length < 3) return "Describe what you need or add a link.";
  return null;
}

export interface StartSource {
  id: string;
  label: string;
  discovery?: { provider: string; site: string; why: string };
  state: "reading" | "done" | "failed";
  note?: string;
  names?: string[];
}

export interface StartProgress {
  stage: string;
  /** The app's title, once Origami has chosen what to make. */
  title: string | null;
  sources: StartSource[];
  partial?: AppData;
  preview?: AppData;
  study?: StudyDraft;
  /** Lines of the app written so far. */
  lines: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Find the pages (or take the pasted ones), read them, make the app in one stream and save it.
 * Every step reports honestly; any failure throws with the reason in the person's words.
 */
export async function startApp(text: string, about: string, onProgress: (p: StartProgress) => void, signal: AbortSignal): Promise<ApiApp> {
  const { urls, goal } = linksIn(text);
  const issue = inputProblem(text);
  if (issue) throw new Error(issue);
  const progress: StartProgress = { stage: urls.length ? `Reading ${plural(urls.length, "page")}` : "Finding the pages", title: null, sources: [], lines: 0 };
  const report = () => onProgress({ ...progress, sources: progress.sources.map((s) => ({ ...s })) });
  report();

  let pages: { url: string; title: string; why?: string }[] = urls.map((url) => ({ url, title: siteOf(url) }));
  let provider: FoundPages["provider"];
  if (!pages.length) {
    const found = await json<FoundPages>("find", { body: { goal: text }, signal });
    if (!found.pages.length) throw new Error(found.reply || "Origami couldn't find pages for that. Try saying it another way, or paste links.");
    provider = found.provider;
    pages = found.pages.slice(0, MAX_LINKS);
  }
  progress.sources = pages.map((p, i) => ({
    id: `t${i + 1}`, label: p.title || siteOf(p.url), state: "reading",
    ...(provider && { discovery: { provider, site: siteOf(p.url), why: p.why ?? "" } }),
  }));
  progress.stage = `Reading ${plural(pages.length, "page")}${provider ? " found with " + provider : ""}`;
  report();

  return buildFromSources({ docs: [], pictures: [], toRead: pages.map((p, i) => ({ id: "t" + (i + 1), url: p.url })), goal },
    about, onProgress, signal, progress);
}

export type MacBuild = Omit<MakeParts, "keys"> & { goal: string; question?: string };

/** Scoped to a single Mac window and owner. Never persisted or shared. */
export interface BuildRetry {
  study?: StudyDraft;
  pendingSave?: { made: Awaited<ReturnType<typeof makeApp>>; state?: Record<string, unknown>; id?: string };
  ready?: { data: AppData; docs: TabDoc[]; sources: StartSource[] };
}

/** Screen and web requests share the same streaming generation and saving path. */
export async function buildFromSources(
  input: MacBuild, about: string, onProgress: (p: StartProgress) => void, signal: AbortSignal, webProgress?: StartProgress, retry?: BuildRetry,
): Promise<ApiApp> {
  const ready = retry?.ready;
  const { toRead, pictures, goal, question } = input;
  const progress: StartProgress = webProgress ?? {
    title: goal || null, stage: "Reading your selection", lines: 0,
    sources: [
      ...input.docs.map(d => ({ id: d.id, label: d.title, state: "reading" as const })),
      ...pictures.map(p => ({ id: p.tabId, label: "Capture from " + p.app, state: "reading" as const })),
      ...toRead.map(t => ({ id: t.id, label: siteOf(t.url), state: "reading" as const })),
    ].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
  };
  const report = () => onProgress({ ...progress, sources: progress.sources.map((s) => ({ ...s })) });
  const source = (id: string) => progress.sources.find((s) => s.id === id);
  if (ready) {
    progress.sources = ready.sources;
    progress.preview = ready.data;
    progress.title = ready.data.idea.title;
    progress.stage = "Writing the app";
    if (retry?.study) {
      progress.study = retry.study;
      progress.stage = "Resuming";
    }
    if (retry?.pendingSave) {
      progress.stage = "Saving";
      report();
      const pending = retry.pendingSave;
      return saveMade(pending.made, signal, pending.state, pending);
    }
  }
  if (!webProgress) report();
  const read = !ready && toRead.length ? await readPages(toRead, signal) : [];
  for (const r of read) {
    if (r.doc?.blocks.length) continue;
    Object.assign(source(r.id)!, { state: "failed", note: r.error ?? "Nothing readable on this page" });
  }
  const docs = ready?.docs ?? [...input.docs, ...read.flatMap((r) => (r.doc?.blocks.length ? [r.doc] : []))];
  report();
  if (!ready && !docs.length && !pictures.length)
    throw new Error("None of those pages could be read. Pages behind a sign-in can't be read from here; the Mac app can read them on your screen.");

  if (!ready) {
    progress.stage = "Choosing what to make";
    report();
  }
  const rows = new Map<string, FoundItem[]>();
  let selected: Idea | undefined;
  const schedule = studyStream(draft => {
    progress.study = draft;
    if (retry) retry.study = draft;
    report();
  }, retry?.study);
  const made = await makeApp(
    { docs, pictures, goal: goal || undefined, about: about || undefined, interactive: true, question },
    {
      idea: (idea) => {
        selected = idea;
        progress.title = idea.title;
        progress.stage = "Reading what's needed";
        report();
      },
      rows: (tabId, items, docs) => {
        if (!selected) throw new Error("Received results before choosing the task.");
        rows.set(tabId, items);
        const ordered = [...docs].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
        progress.partial = buildAppData(selected, ordered, ordered.flatMap(doc => rows.get(doc.id) || []));
      },
      study: event => {
        progress.stage = "Planning your days";
        schedule.receive(event);
      },
      repairing: () => { progress.stage = "Checking and fixing controls"; report(); },
      found: (tabId, count, error, names) => {
        const s = source(tabId);
        if (s && names) s.names = names;
        if (s) Object.assign(s, error || count === 0 ? { state: "failed", note: error ?? "Nothing for this app" } : { state: "done", note: `${count} found` });
        report();
      },
      checkpoint: (data, docs) => {
        if (retry) retry.ready = { data, docs, sources: progress.sources.map(s => ({ ...s })) };
      },
      data: (data) => {
        delete progress.partial;
        progress.preview = data;
        progress.stage = "Writing the app";
        report();
      },
      program: (program) => {
        const lines = program.split("\n").length;
        if (lines === progress.lines) return;
        progress.lines = lines;
        report();
      },
    },
    signal, ready?.data, retry?.study,
  );
  signal.throwIfAborted();
  const state = schedule.finish();
  progress.stage = "Saving";
  report();
  if (retry) retry.pendingSave = { made, state };
  return saveMade(made, signal, state, retry?.pendingSave);
}
