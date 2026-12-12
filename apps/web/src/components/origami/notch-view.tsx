"use client";

import "./maps";

import { type AppData, type Idea, siteOf } from "@origami/core";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, call, json, whenSignedOut } from "@/lib/client/api";
import { changeApp, Clarification, makeApp, readPages, saveMade } from "@/lib/client/build";
import { appendScreen, clipForm, desktopCard, inMacApp, type MakeAsk, type NotchApi, partsOf, sourceMessage, toMac } from "@/lib/notch";
import type { ApiApp, ApiAppSummary } from "@/lib/rows";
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
  const previous = useRef<Pick<Shown, "data" | "program"> | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  const make = useCallback(async ({ sources, goal, interactive, question }: MakeAsk) => {
    stop.current?.abort();
    const ctl = new AbortController();
    stop.current = ctl;
    previous.current = null;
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
      if (docs.length + parts.pictures.length === 0)
        throw new Error("None of it could be read. A page behind a sign-in can only be used while it's the tab in front.");

      toMac({ type: "stage", text: "Choosing what to make" });

      let writing = false;
      const made = await makeApp(
        { docs, pictures: parts.pictures, interactive, question, goal: goal.trim() || undefined, about: about.current || undefined },
        {
          idea: (idea) => {
            toMac({ type: "idea", title: idea.title });
            toMac({ type: "stage", text: "Reading what's needed" });
          },
          found: (tabId, count, error) =>
            toMac({
              type: "source",
              key: key(tabId),
              state: error || count === 0 ? "failed" : "done",
              note: error ?? (count ? `${count} found` : "Nothing for this app"),
            }),
          data: (data) => {
            const rows = data.items.slice(0, 4).map((item) =>
              [
                item.name,
                ...data.idea.fields
                  .flatMap((f) => {
                    const fact = item.facts[f.key];
                    return fact?.confirmed ? [f.label + " " + fact.text.slice(0, 60)] : [];
                  })
                  .slice(0, 2),
              ].join("  ·  "),
            );
            toMac({ type: "preview", rows });
            toMac({ type: "stage", text: "Building controls for " + plural(data.items.length, "item") });
          },
          program: () => {
            if (!writing) {
              writing = true;
              toMac({ type: "stage", text: "Writing your app" });
            }
          },
        },
        ctl.signal,
      );
      ctl.signal.throwIfAborted();
      toMac({ type: "stage", text: "Saving your app" });
      const created = await saveMade(made, ctl.signal);
      setShown({ id: created.id, idea: made.idea, data: made.data, program: made.program, state: {} });
      toMac({ type: "showing" });
      toMac({ type: "built", appId: created.id, title: made.idea.title, suggestions: made.idea.suggestions ?? [] });
    } catch (err) {
      if (ctl.signal.aborted) return;
      if (err instanceof Clarification) return toMac({ type: "clarify", question: err.question, choices: err.choices });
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
      previous.current = { data: current.data, program: current.program };
      setShown((s) => s && { ...s, program });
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
    const report = (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) return;
      console.error("Notch operation failed", err);
      toMac({ type: "failed", message: message(err) });
    };
    const api: NotchApi = {
      recent() {
        json<{ apps: ApiAppSummary[] }>("apps")
          .then(({ apps }) =>
            toMac({
              type: "recent",
              apps: apps
                .filter((a) => a.built)
                .slice(0, 8)
                .map(({ id, title }) => ({ id, title })),
            }),
          )
          .catch(report);
      },
      resume(id) {
        const ctl = new AbortController();
        stop.current = ctl;
        json<ApiApp>("apps/" + id, { signal: ctl.signal })
          .then((app) => {
            if (ctl.signal.aborted) return;
            if (!app.data || !app.program) throw new Error("This app is still being made.");
            previous.current = null;
            setShown({ id, idea: app.idea, data: app.data, program: app.program, state: app.state });
            toMac({ type: "built", appId: id, title: app.title, suggestions: app.idea.suggestions ?? [] });
          })
          .catch((err) => {
            if (!ctl.signal.aborted) report(err);
          });
      },
      async append(sources) {
        const current = latest.current;
        try {
          if (!current?.id) throw new Error("Open a saved app first.");
          const app = await json<ApiApp>("apps/" + current.id);
          if (app.shareId) throw new Error("Stop sharing this app before adding screen content.");
          if (app.data?.tabs.length !== current.data.tabs.length || app.program !== current.program)
            throw new Error("Sources changed elsewhere. Reopen this app first.");
          const data = await appendScreen(app.data, sources, (text) => toMac({ type: "stage", text }));
          await json<ApiApp>("apps/" + current.id, { method: "PATCH", body: { data, requirePrivate: true } });
          previous.current = { data: current.data, program: current.program };
          setShown((s) => s && { ...s, data });
          toMac({ type: "updated", count: data.items.length - current.data.items.length, canUndo: true });
        } catch (err) {
          report(err);
        }
      },
      async undo() {
        const current = latest.current;
        const before = previous.current;
        try {
          if (!current?.id || !before) throw new Error("There is no change to undo.");
          const body = before.data === current.data ? { program: before.program } : { data: before.data };
          await json<ApiApp>("apps/" + current.id, { method: "PATCH", body });
          previous.current = null;
          setShown((s) => s && { ...s, ...before });
          toMac({ type: "undone" });
        } catch (err) {
          report(err);
        }
      },
      make: (ask) => void make(ask),
      change: (request) => void change(request),
      stop: () => stop.current?.abort(),
      reset: () => {
        stop.current?.abort();
        previous.current = null;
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

  const cardId = shown?.id;
  const cardData = shown?.data;
  useEffect(() => {
    if (cardId && cardData) toMac({ type: "card", appId: cardId, card: desktopCard(cardData.idea.title, cardData) });
  }, [cardId, cardData]);

  const save = useCallback((key: string, value: unknown) => {
    const current = latest.current;
    if (!current) return;
    const next = { ...current, state: { ...current.state, [key]: value } };
    latest.current = next;
    setShown(next);
    if (!next.id) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      json<ApiApp>(`apps/${next.id}`, { method: "PATCH", body: { state: next.state } }).catch((err: unknown) => {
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
        <SandboxApp
          key={shown.id}
          code={shown.program}
          data={shown.data}
          saved={shown.state}
          save={save}
          openSource={openSource}
          theme="dark"
          onError={(m) => toMac({ type: "failed", message: `The app hit a problem: ${m}` })}
        />
      )}
    </div>
  );
}
