"use client";

import "./maps";

import { type AppData, type Idea, siteOf } from "@origami/core";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, call, json, whenSignedOut } from "@/lib/client/api";
import { changeApp, makeApp, readPages } from "@/lib/client/build";
import { clipForm, inMacApp, type MakeAsk, type NotchApi, partsOf, sourceMessage, toMac } from "@/lib/notch";
import type { ApiApp } from "@/lib/rows";
import { sourceLink } from "@/lib/sourceLink";
import { browserClient } from "@/lib/supabase/browser";

import { SandboxApp, type SourceClick } from "./sandbox-app";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Shown {
  /** Set once the app is saved. */
  id: string | null;
  idea: Idea | null;
  data: AppData;
  program: string;
  state: Record<string, unknown>;
}

/**
 * The Mac notch's app area. The Mac app draws everything else natively (what to make, what
 * it's made from, progress); this page makes the app through the API, tells the Mac app how
 * it's going, and shows the app once it starts to appear.
 */
export function NotchView() {
  const [mac, setMac] = useState<boolean | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const about = useRef("");
  const stop = useRef<AbortController | null>(null);
  const latest = useRef<Shown | null>(null);
  latest.current = shown;
  const saveTimer = useRef<number | undefined>(undefined);

  const make = useCallback(async ({ sources, goal }: MakeAsk) => {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    setShown(null);
    try {
      const parts = partsOf(sources);
      const key = (id: string) => parts.keys[id]!;
      for (const id of Object.keys(parts.keys)) toMac({ type: "source", key: key(id), state: "reading" });
      if (parts.docs.length + parts.pictures.length + parts.toRead.length === 0) {
        throw new Error("There's nothing to make an app from. Add a window or a tab, or drag over something on screen.");
      }

      let docs = parts.docs;
      if (parts.toRead.length) {
        toMac({ type: "stage", text: `Reading ${plural(parts.toRead.length, "page")}` });
        const read = await readPages(parts.toRead, ctl.signal);
        for (const r of read) if (!r.doc) toMac({ type: "source", key: key(r.id), state: "failed", note: r.error ?? `Couldn't read ${siteOf(r.url)}` });
        docs = [...docs, ...read.flatMap((r) => (r.doc ? [r.doc] : []))];
      }
      if (docs.length + parts.pictures.length === 0) throw new Error("None of it could be read. A page behind a sign-in can only be used while it's the tab in front.");

      toMac({ type: "stage", text: "Choosing what to make" });
      let written = 0;
      const made = await makeApp(
        { docs, pictures: parts.pictures, goal: goal.trim() || undefined, about: about.current || undefined },
        {
          idea: (idea) => {
            toMac({ type: "idea", title: idea.title });
            toMac({ type: "stage", text: "Reading what's needed" });
          },
          found: (tabId, count, error) =>
            toMac({ type: "source", key: key(tabId), state: error || count === 0 ? "failed" : "done", note: error ?? (count ? `${count} found` : "Nothing for this app") }),
          data: (data) => {
            toMac({ type: "stage", text: "Writing the app" });
          },
          // The app can't run until it's whole, so the notch shows honest progress meanwhile.
          program: (program) => {
            const lines = program.split("\n").length;
            if (lines - written >= 10) {
              written = lines;
              toMac({ type: "stage", text: `Writing the app · ${lines} lines` });
            }
          },
        },
        ctl.signal,
      );
      const created = await json<ApiApp>("apps", { body: { idea: made.idea, docs: made.docs }, signal: ctl.signal });
      await json<ApiApp>(`apps/${created.id}`, { method: "PATCH", body: { data: made.data, program: made.program, readAt: new Date().toISOString(), docs: [] }, signal: ctl.signal });
      setShown({ id: created.id, idea: made.idea, data: made.data, program: made.program, state: {} });
      toMac({ type: "showing" });
      toMac({ type: "built", appId: created.id, title: made.idea.title, suggestions: made.idea.suggestions ?? [] });
    } catch (err) {
      if (ctl.signal.aborted) return;
      // Being signed out has its own message, from whenSignedOut.
      if (err instanceof ApiError && err.status === 401) return;
      console.error("Making an app in the notch failed:", err);
      toMac({ type: "failed", message: message(err) });
    }
  }, []);

  const change = useCallback(async (request: string) => {
    const current = latest.current;
    if (!current?.id) return toMac({ type: "failed", message: "There's no app to change yet." });
    try {
      const program = await changeApp(current.data, current.program, request, about.current);
      await json<ApiApp>(`apps/${current.id}`, { method: "PATCH", body: { program } });
      setShown({ ...current, program });
      toMac({ type: "changed" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      console.error("Changing the app failed:", err);
      toMac({ type: "failed", message: message(err) });
    }
  }, []);

  // The Mac app calls window.origami, and hears from this page through its message handler.
  useEffect(() => {
    if (!inMacApp()) {
      setMac(false);
      return;
    }
    setMac(true);
    const check = async () => {
      try {
        const me = await json<{ about: string | null }>("me");
        about.current = me.about ?? "";
        toMac({ type: "ready", signedIn: true });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return toMac({ type: "ready", signedIn: false });
        console.error("Checking who's signed in failed:", err);
        toMac({ type: "failed", message: `Couldn't reach Origami: ${message(err)}` });
      }
    };
    const api: NotchApi = {
      make: (ask) => void make(ask),
      change: (request) => void change(request),
      stop: () => stop.current?.abort(),
      reset: () => {
        stop.current?.abort();
        setShown(null);
      },
      transcribe: (wav) => {
        void (async () => {
          try {
            const res = await call("transcribe", { body: clipForm(wav) });
            const { transcript } = (await res.json()) as { transcript: string };
            toMac({ type: "heard", text: transcript });
          } catch (err) {
            console.error("Hearing what was said failed:", err);
            toMac({ type: "heardFailed", message: `Couldn't hear that: ${message(err)}` });
          }
        })();
      },
      async session({ accessToken, refreshToken }) {
        const { error } = await browserClient().auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) throw error;
        await check();
      },
    };
    (window as { origami?: NotchApi }).origami = api;
    // Inside the panel, being signed out is the Mac app's to show: no redirect to /login.
    whenSignedOut(() => toMac({ type: "signedOut" }));
    void check();
  }, [make, change]);

  const save = useCallback((key: string, value: unknown) => {
    const current = latest.current;
    if (!current) return;
    const next = { ...current, state: { ...current.state, [key]: value } };
    latest.current = next;
    setShown(next);
    if (!next.id) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      json<ApiApp>(`apps/${next.id}`, { method: "PATCH", body: { state: latest.current!.state } }).catch((err: unknown) => {
        console.error("Saving the app's state failed:", err);
        toMac({ type: "failed", message: `Your changes to the app weren't saved: ${message(err)}` });
      });
    }, 600);
  }, []);

  const openSource = useCallback((source: SourceClick) => {
    toMac(sourceMessage(source, sourceLink));
  }, []);

  if (mac === false) {
    return <p className="m-auto max-w-sm p-6 text-center text-sm text-muted-foreground">This page runs inside the Origami Mac app.</p>;
  }
  return (
    <div className="h-dvh overflow-y-auto bg-black px-5 pt-1 pb-6 text-foreground">
      {shown?.program && (
        <SandboxApp code={shown.program} data={shown.data} saved={shown.state} save={save} openSource={openSource} theme="dark" onError={(m) => toMac({ type: "failed", message: `The app hit a problem: ${m}` })} />
      )}
    </div>
  );
}
