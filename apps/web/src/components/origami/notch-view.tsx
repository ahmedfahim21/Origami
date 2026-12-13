"use client";

import "./maps";

import { type AppData, type Idea } from "@origami/core";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, call, json, whenSignedOut } from "@/lib/client/api";
import { syncApp } from "@/lib/client/sync";
import { changeApp } from "@/lib/client/build";
import { appendScreen, clipForm, linkedCard, inMacApp, type NotchApi, sourceMessage, toMac, type WidgetRequest, type MacDestination } from "@/lib/notch";
import type { ApiApp, ApiAppSummary } from "@/lib/rows";
import { sourceLink } from "@/lib/sourceLink";
import { browserClient } from "@/lib/supabase/browser";

import { controlWrites } from "@/lib/client/control-writes";
import { addColumn, decisionKey, readDecision, removeColumn, requestedColumn, type Decision } from "@/lib/client/decision";
import { ComparisonColumns, ResultPin } from "./decision";
import { SandboxApp, type SourceClick } from "./sandbox-app";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
interface Shown {
  /** Set once the app is saved. */
  id: string | null;
  idea: Idea | null;
  data: AppData;
  program: string;
  state: Record<string, unknown>;
}

/** Handle the Mac session, approved updates and explicit quick looks. */
export function NotchView() {
  const [mac, setMac] = useState<boolean | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const about = useRef("");
  const stop = useRef<AbortController | null>(null);
  const latest = useRef<Shown | null>(null);
  latest.current = shown;
  const previous = useRef<(Pick<Shown, "data" | "program"> & { added?: string }) | null>(null);
  const [writes] = useState(() => controlWrites(
    (id, state) => json<ApiApp>("apps/" + id, { method: "PATCH", body: { state } }),
    err => toMac({ type: "failed", message: "Changes could not be saved. " + message(err) }),
  ));

  const save = useCallback((key: string, value: unknown) => {
    const current = latest.current;
    if (!current?.id) return;
    const next = { ...current, state: { ...current.state, [key]: value } };
    latest.current = next;
    setShown(next);
    writes.queue(current.id, next.state);
  }, [writes]);

  const updateDecision = useCallback(async (id: string, decision: Decision) => {
    save(decisionKey, decision);
    await writes.flush(id);
  }, [save, writes]);

  const change = useCallback(async (request: string) => {
    const current = latest.current;
    if (!current?.id) return toMac({ type: "failed", message: "There's no app to change yet." });
    try {
      const label = requestedColumn(current.data, request);
      if (label) {
        await updateDecision(current.id, addColumn(readDecision(current.state), label));
        previous.current = { data: current.data, program: current.program, added: label };
        toMac({ type: "changed", added: label });
        return;
      }
      await writes.flush(current.id);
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
  }, [updateDecision, writes]);

  // The Mac app calls window.origami, and hears from this page through its message handler.
  useEffect(() => {
    if (!inMacApp()) {
      setMac(false);
      return;
    }
    setMac(true);
    const check = async () => {
      try {
        const me = await json<{ id: string; about: string | null }>("me");
        about.current = me.about ?? "";
        toMac({ type: "ready", signedIn: true, userId: me.id });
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
      async sync(request) {
        try {
          const result = await syncApp(request);
          if (!result) return { unchanged: true };
          const { app, warnings, card } = result;
          setShown(current => current?.id === app.id && app.data && JSON.stringify(current.data) !== JSON.stringify(app.data) ? { ...current, data: app.data } : current);
          return { card, warnings, revision: app.updatedAt };
        } catch (error) {
          return { error: message(error) };
        }
      },
      async widgetResult(ticket, added) {
        await json("transfer", { body: { kind: "finish", ticket, added } });
      },
      async widget(ticket) {
        let taken = false;
        try {
          const request = await json<WidgetRequest & { destination: MacDestination }>("transfer", { body: { kind: "take", ticket, purpose: "widget" } });
          taken = true;
          const app = await json<ApiApp>("apps/" + request.appId);
          if (!app.data || !app.program) throw new Error("This app is still being built.");
          toMac({ type: "widget", ticket, destination: request.destination, card: linkedCard(app.id, app.title, app.data, request, app.shareId ? undefined : app.state) });
        } catch (err) {
          console.error("Creating the desktop widget failed", err);
          toMac({ type: "widgetFailed", ticket, message: message(err) });
          if (taken) await json("transfer", { body: { kind: "finish", ticket, added: false } });
        }
      },
      recent() {
        json<{ apps: ApiAppSummary[] }>("apps")
          .then(({ apps }) =>
            toMac({
              type: "recent",
              apps: apps
                .slice(0, 8)
                .map(({ id, title, built }) => ({ id, title, pending: built ? "no" : "yes" })),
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
          await json<ApiApp>("apps/" + current.id, { method: "PATCH", body: { data, requirePrivate: true, expectedUpdatedAt: app.updatedAt } });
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
          if (before.added) {
            await updateDecision(current.id, removeColumn(readDecision(current.state), before.added));
            previous.current = null;
            toMac({ type: "undone" });
            return;
          }
          const body = before.data === current.data ? { program: before.program } : { data: before.data };
          await json<ApiApp>("apps/" + current.id, { method: "PATCH", body });
          previous.current = null;
          setShown((s) => s && { ...s, ...before });
          toMac({ type: "undone" });
        } catch (err) {
          report(err);
        }
      },
      change: (request) => void change(request),
      stop: () => stop.current?.abort(),
      reset: () => {
        if (latest.current?.id) void writes.flush(latest.current.id).catch(report);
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
  }, [change, updateDecision, writes]);

  const cardId = shown?.id;
  const cardData = shown?.data;
  const cardState = shown?.state;
  useEffect(() => {
    if (cardId && cardData) toMac({ type: "card", appId: cardId, card: linkedCard(cardId, cardData.idea.title, cardData, undefined, cardState) });
  }, [cardId, cardData, cardState]);

  const openSource = useCallback((source: SourceClick) => {
    toMac(sourceMessage(source, sourceLink));
  }, []);

  const decision = shown?.data.idea.kind === "decide" && shown.data.items.length ? readDecision(shown.state) : null;
  const update = (next: Decision) => save(decisionKey, next);
  if (mac === false) {
    return <p className="m-auto max-w-sm p-6 text-center text-sm text-muted-foreground">This page runs inside the Origami Mac app.</p>;
  }
  return (
    <div className="h-dvh overflow-y-auto bg-black px-5 pt-1 pb-6 text-foreground">
      {shown && decision && <div className="mb-3 space-y-2">
        <ResultPin data={shown.data} decision={decision} update={update} />
        <ComparisonColumns data={shown.data} decision={decision} update={update} />
      </div>}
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
