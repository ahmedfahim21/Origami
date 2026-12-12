"use client";

import "./maps";

import { type AppData, type Idea, siteOf, type TabDoc, windowOf } from "@origami/core";
import { OrigamiMark } from "@origami/core/kit";
import { AppView, type Source } from "@origami/core/ui";
import { AppWindow, ExternalLink, Globe, LogIn, Plus, RotateCw, Square, TextSelect, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextShimmer } from "@/components/ui/motion-primitives/text-shimmer";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, json, whenSignedOut } from "@/lib/client/api";
import { type BuildProgress, buildApp, changeApp, readPages } from "@/lib/client/build";
import { type ContextSource, type DesktopContext, inMacApp, type NotchApi, pagesOf, sourcesOf, toMac } from "@/lib/notch";
import type { ApiApp } from "@/lib/rows";
import { sourceLink } from "@/lib/sourceLink";
import { browserClient } from "@/lib/supabase/browser";

import { Composer } from "./composer";

const EXAMPLES = ["Compare these", "Turn this into a plan", "Quiz me on this"];
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Built {
  id: string;
  data: AppData;
  program: string;
  state: Record<string, unknown>;
}

const SOURCE_ICON = { window: AppWindow, tab: Globe, selection: TextSelect } as const;

function SourceChip({ source, off, onToggle }: { source: ContextSource; off: boolean; onToggle: () => void }) {
  const Icon = SOURCE_ICON[source.kind];
  return (
    <button
      type="button"
      data-press=""
      aria-pressed={!off}
      title={off ? "Left out. Click to use it." : "Used. Click to leave it out."}
      onClick={onToggle}
      className={`flex max-w-72 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-opacity ${off ? "text-muted-foreground line-through opacity-50" : "bg-white/5"}`}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">
        {source.app} · {source.title}
      </span>
    </button>
  );
}

/** What the Mac notch shows: the screen's windows and tabs, then the app made from them. */
export function NotchView({ top }: { top: number }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [mac, setMac] = useState<boolean | null>(null);
  const [about, setAbout] = useState("");
  const [ctx, setCtx] = useState<DesktopContext | null>(null);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [stage, setStage] = useState<string | null>(null);
  const [goal, setGoal] = useState("");
  const [docs, setDocs] = useState<TabDoc[] | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [idea, setIdea] = useState<Idea | null>(null);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [built, setBuilt] = useState<Built | null>(null);
  const [changing, setChanging] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);

  const checkSession = useCallback(async () => {
    try {
      const me = await json<{ about: string | null }>("me");
      setAbout(me.about ?? "");
      setSignedIn(true);
    } catch (err) {
      // whenSignedOut already marked them signed out.
      if (err instanceof ApiError && err.status === 401) return;
      setError(message(err));
    }
  }, []);

  const reset = useCallback(() => {
    stop.current?.abort();
    busy.current = false;
    setStage(null);
    setDocs(null);
    setIdeas([]);
    setIdea(null);
    setProgress(null);
    setNotes([]);
    setError(null);
    setBuilt(null);
  }, []);

  // Talk to the Mac app: it calls window.origami, and hears from this page through its message handler.
  useEffect(() => {
    if (!inMacApp()) {
      setMac(false);
      return;
    }
    setMac(true);
    const api: NotchApi = {
      capture(next) {
        setCtx(next);
        setSkip(new Set());
        // A new look at the screen starts over, unless an app is being made or shown.
        if (!busy.current) setError(null);
      },
      async session({ accessToken, refreshToken }) {
        const { error } = await browserClient().auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) throw error;
        await checkSession();
      },
    };
    (window as { origami?: NotchApi }).origami = api;
    whenSignedOut(() => setSignedIn(false));
    void checkSession().finally(() => toMac({ type: "ready" }));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) toMac({ type: "close" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [checkSession]);

  const make = useCallback(
    async (ask: string, chosen?: Idea, reuse?: TabDoc[]) => {
      stop.current?.abort();
      const ctl = new AbortController();
      stop.current = ctl;
      busy.current = true;
      setGoal(ask);
      setError(null);
      setBuilt(null);
      setProgress(null);
      try {
        let pages = reuse ?? null;
        if (!pages) {
          if (!ctx) throw new Error("Origami is still reading your screen. Try again in a moment.");
          const { docs: local, toRead } = pagesOf(ctx, skip);
          setStage(`Reading ${[local.length && plural(local.length, "window"), toRead.length && plural(toRead.length, "page")].filter(Boolean).join(" and ") || "the screen"}`);
          const read = toRead.length ? await readPages(toRead, ctl.signal) : [];
          const failed = read.filter((r) => !r.doc).map((r) => `${siteOf(r.url)}: ${r.error}`);
          setNotes(failed);
          pages = [...local, ...read.flatMap((r) => (r.doc ? [r.doc] : []))].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
          if (pages.length === 0) {
            throw new Error(failed.length ? `Nothing could be read. ${failed.join(". ")}.` : "There's nothing on screen to read. Open what you want to use, then ask again.");
          }
          setDocs(pages);
        }
        let target = chosen ?? null;
        if (!target) {
          setStage("Choosing what to make");
          const found = await json<{ ideas: Idea[] }>("ideas", { body: { tabs: pages, goal: ask || undefined, about: about || undefined }, signal: ctl.signal });
          if (found.ideas.length === 0) throw new Error("Origami couldn't see an app to make from this. Say what you want, or open more of what you're working on.");
          setIdeas(found.ideas);
          target = found.ideas[0]!;
        }
        setIdea(target);
        setStage(`Making ${target.title}`);
        const created = await json<ApiApp>("apps", { body: { idea: target, docs: pages }, signal: ctl.signal });
        const { data, program } = await buildApp(target, pages, about, setProgress, ctl.signal);
        await json<ApiApp>(`apps/${created.id}`, { method: "PATCH", body: { data, program, readAt: new Date().toISOString(), docs: [] } });
        setBuilt({ id: created.id, data, program, state: {} });
        setStage(null);
      } catch (err) {
        if (ctl.signal.aborted) return;
        console.error("Making an app in the notch failed:", err);
        setError(message(err));
        setStage(null);
      } finally {
        if (stop.current === ctl) busy.current = false;
      }
    },
    [ctx, skip, about],
  );

  const change = useCallback(
    async (request: string) => {
      if (!built) return;
      setChanging(true);
      setError(null);
      try {
        const program = await changeApp(built.data, built.program, request, about);
        await json<ApiApp>(`apps/${built.id}`, { method: "PATCH", body: { program } });
        setBuilt({ ...built, program });
      } catch (err) {
        console.error("Changing the app failed:", err);
        setError(message(err));
      } finally {
        setChanging(false);
      }
    },
    [built, about],
  );

  const latest = useRef<Built | null>(null);
  latest.current = built;
  const save = useCallback((key: string, value: unknown) => {
    const current = latest.current;
    if (!current) return;
    const next = { ...current, state: { ...current.state, [key]: value } };
    latest.current = next;
    setBuilt(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      json<ApiApp>(`apps/${next.id}`, { method: "PATCH", body: { state: latest.current!.state } }).catch((err: unknown) => {
        console.error("Saving the app's state failed:", err);
        setError(`Your changes to the app weren't saved: ${message(err)}`);
      });
    }, 600);
  }, []);

  const openSource = useCallback((source: Source) => {
    const win = windowOf(source.url);
    if (win) toMac({ type: "focus", app: win.app, title: win.title });
    else toMac({ type: "open", url: sourceLink(source) });
  }, []);

  const sources = ctx ? sourcesOf(ctx) : [];
  const building = stage !== null;
  const titles = Object.fromEntries((docs ?? []).map((d) => [d.id, d.title]));

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black text-foreground" style={{ paddingTop: top }}>
      <header className="flex h-10 shrink-0 items-center gap-2 px-4">
        <OrigamiMark className="size-4" />
        <span className="truncate text-xs text-muted-foreground">{built ? idea?.title : "Origami"}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {(built || error) && !building && (
            <Button variant="ghost" size="xs" onClick={reset}>
              <Plus /> New
            </Button>
          )}
          {built && (
            <Button variant="ghost" size="xs" onClick={() => toMac({ type: "open", url: `${location.origin}/app/apps/${built.id}` })}>
              <ExternalLink /> Open in Origami
            </Button>
          )}
          {mac && (
            <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={() => toMac({ type: "close" })}>
              <X />
            </Button>
          )}
        </div>
      </header>

      {mac === false ? (
        <p className="m-auto max-w-sm p-6 text-center text-sm text-muted-foreground">This page runs inside the Origami Mac app, which reads the windows and tabs on your screen when you ask.</p>
      ) : signedIn === null ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : signedIn === false ? (
        <div className="m-auto flex max-w-sm flex-col items-center gap-4 p-6 text-center">
          <OrigamiMark className="size-8" />
          <div className="space-y-1">
            <h1 className="text-lg tracking-tight">Sign in to Origami</h1>
            <p className="text-sm text-muted-foreground">Apps you make from your screen are saved to your account and use its daily allowance.</p>
          </div>
          <Button onClick={() => toMac({ type: "signin" })}>
            <LogIn /> Sign in with Google
          </Button>
        </div>
      ) : (
        <>
          <main className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            {!building && !built && (
              <div className="space-y-4 pt-2">
                <h1 className="text-xl tracking-tight">What should I make from this?</h1>
                <Composer autoFocus minLength={0} placeholder="Say what you want, or press Return and Origami picks" busy={ctx ? null : "Reading your screen"} onSend={(text) => void make(text)} />
                {!ctx ? (
                  <div className="flex gap-1.5">
                    <Skeleton className="h-6 w-40 rounded-full" />
                    <Skeleton className="h-6 w-52 rounded-full" />
                    <Skeleton className="h-6 w-32 rounded-full" />
                  </div>
                ) : sources.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {sources.map((s) => (
                      <SourceChip key={s.key} source={s} off={skip.has(s.key)} onToggle={() => setSkip((prev) => { const next = new Set(prev); if (next.has(s.key)) next.delete(s.key); else next.add(s.key); return next; })} />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Nothing readable on screen yet. Open the windows or tabs you want to use, then press the shortcut again.</p>
                )}
                <div className="flex flex-wrap gap-1">
                  {EXAMPLES.map((e) => (
                    <Button key={e} variant="ghost" size="xs" className="text-muted-foreground" disabled={sources.length === 0} onClick={() => void make(e)}>
                      {e}
                    </Button>
                  ))}
                </div>
                {ctx?.problems.map((p) => (
                  <p key={p} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-brand" /> {p}
                  </p>
                ))}
              </div>
            )}

            {error && (
              <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
                <span className="min-w-0 flex-1">{error}</span>
                {!built && (
                  <Button size="xs" variant="ghost" onClick={() => void make(goal, idea ?? undefined, docs ?? undefined)}>
                    <RotateCw /> Try again
                  </Button>
                )}
              </div>
            )}

            {building && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-3">
                  <TextShimmer className="text-sm">{stage!}</TextShimmer>
                  <Button size="xs" variant="ghost" className="ml-auto" onClick={reset}>
                    <Square className="fill-current" /> Stop
                  </Button>
                </div>
                {idea && <p className="text-sm text-muted-foreground">{idea.pitch}</p>}
                {progress && (
                  <ul className="flex flex-wrap gap-1.5 text-xs">
                    {Object.entries(progress.pages).map(([id, p]) => (
                      <li key={id} className={`rounded-full border px-2.5 py-1 ${p.status === "failed" ? "text-muted-foreground line-through" : ""}`} title={p.note}>
                        {titles[id] ?? id}
                        {p.note && <span className="text-muted-foreground"> · {p.note}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {notes.map((n) => (
                  <p key={n} className="text-xs text-muted-foreground">
                    {n}
                  </p>
                ))}
                {progress?.program && progress.data && <AppView program={progress.program} streaming host={{ data: progress.data, saved: {}, save, openSource }} />}
              </div>
            )}

            {built && (
              <div className="space-y-3 pt-1">
                {ideas.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    Or make
                    {ideas
                      .filter((i) => i.title !== idea?.title)
                      .map((i) => (
                        <Button key={i.title} variant="ghost" size="xs" onClick={() => void make(goal, i, docs ?? undefined)}>
                          {i.title}
                        </Button>
                      ))}
                  </div>
                )}
                <AppView program={built.program} streaming={false} host={{ data: built.data, saved: built.state, save, openSource }} />
              </div>
            )}
          </main>
          {built && (
            <div className="shrink-0 px-5 pb-4">
              <Composer compact placeholder={idea?.suggestions?.length ? `Change it: "${idea.suggestions.slice(0, 2).join('", "')}"` : "Say what to change"} busy={changing ? "Changing the app" : null} onSend={(t) => void change(t)} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
