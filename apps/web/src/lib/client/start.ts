"use client";

import { type FoundPages, siteOf } from "@origami/core";

import type { ApiApp } from "@/lib/rows";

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
  return { urls: urls.slice(0, MAX_LINKS), goal };
}

export interface StartSource {
  id: string;
  label: string;
  state: "reading" | "done" | "failed";
  note?: string;
}

export interface StartProgress {
  stage: string;
  /** The app's title, once Origami has chosen what to make. */
  title: string | null;
  sources: StartSource[];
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
  const progress: StartProgress = { stage: urls.length ? `Reading ${plural(urls.length, "page")}` : "Finding the pages", title: null, sources: [], lines: 0 };
  const report = () => onProgress({ ...progress, sources: progress.sources.map((s) => ({ ...s })) });
  const source = (id: string) => progress.sources.find((s) => s.id === id);
  report();

  let pages: { url: string; title: string }[] = urls.map((url) => ({ url, title: siteOf(url) }));
  if (!pages.length) {
    const found = await json<FoundPages>("find", { body: { goal: text }, signal });
    if (!found.pages.length) throw new Error(found.reply || "Origami couldn't find pages for that. Try saying it another way, or paste links.");
    pages = found.pages.slice(0, MAX_LINKS);
  }
  progress.sources = pages.map((p, i) => ({ id: `t${i + 1}`, label: p.title || siteOf(p.url), state: "reading" }));
  progress.stage = `Reading ${plural(pages.length, "page")}`;
  report();

  const read = await readPages(pages.map((p, i) => ({ id: `t${i + 1}`, url: p.url })), signal);
  for (const r of read) {
    if (r.doc?.blocks.length) continue;
    Object.assign(source(r.id)!, { state: "failed", note: r.error ?? "Nothing readable on this page" });
  }
  const docs = read.flatMap((r) => (r.doc?.blocks.length ? [r.doc] : []));
  report();
  if (!docs.length) throw new Error("None of those pages could be read. Pages behind a sign-in can't be read from here; the Mac app can read them on your screen.");

  progress.stage = "Choosing what to make";
  report();
  const made = await makeApp(
    { docs, pictures: [], goal: goal || text, about: about || undefined },
    {
      idea: (idea) => {
        progress.title = idea.title;
        progress.stage = "Reading what's needed";
        report();
      },
      found: (tabId, count, error) => {
        const s = source(tabId);
        if (s) Object.assign(s, error || count === 0 ? { state: "failed", note: error ?? "Nothing for this app" } : { state: "done", note: `${count} found` });
        report();
      },
      data: () => {
        progress.stage = "Writing the app";
        report();
      },
      program: (program) => {
        progress.lines = program.split("\n").length;
        report();
      },
    },
    signal,
  );
  progress.stage = "Saving";
  report();
  return saveMade(made, signal);
}
