import { siteOf } from "@origami/core";
import { AppView, Button, cn, PromptComposer, SiteIcon, Skeleton, type Source, Tooltip, TooltipContent, TooltipTrigger } from "@origami/core/ui";
import { Check, LoaderCircle, Redo2, RefreshCw, Sparkles, Square, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";

import { addPage, buildApp, type BuildProgress, changeApp, refreshApp } from "./build";
import { addsKey, saveApp, type SavedApp, takeAdds } from "./store";

/** A GenTab: builds itself the first time, then can be changed, refreshed and added to. */

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** For apps made before ideas came with their own suggestions. */
const SUGGESTIONS = {
  decide: ["Add a side-by-side table", "Explain the trade-offs", "Rank for someone on a budget"],
  plan: ["Add a packing checklist", "Make it shorter", "Add a budget"],
  learn: ["Add a quiz", "Add flashcards", "Add a timeline"],
} as const;

function AppSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <Skeleton className="h-9 w-3/5" />
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

function Building({ app, progress, onStop }: { app: SavedApp; progress: BuildProgress | null; onStop: () => void }) {
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <LoaderCircle className="size-3.5 animate-spin" /> {progress?.program ? "Writing the app" : `Reading ${app.docs.length} pages`}
          </p>
          <h1 className="text-3xl tracking-tight">{app.idea.title}</h1>
        </div>
        <Button variant="outline" size="sm" onClick={onStop}>
          <Square className="fill-current" /> Stop
        </Button>
      </div>
      <ul className="max-w-xl space-y-1" aria-label="Pages being read">
        {app.docs.map((doc) => {
          const tab = progress?.tabs[doc.id];
          return (
            <li key={doc.id} className="flex items-center gap-2.5 text-sm">
              <span className="grid size-4 place-items-center">
                {tab?.status === "done" ? <Check className="size-3.5 text-good" /> : tab?.status === "failed" ? <X className="size-3.5 text-destructive" /> : <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />}
              </span>
              <SiteIcon url={doc.url} />
              <span className="min-w-0 flex-1 truncate">{doc.title}</span>
              <span className={cn("shrink-0 text-xs", tab?.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{tab?.note || siteOf(doc.url)}</span>
            </li>
          );
        })}
      </ul>
      <AppSkeleton />
    </div>
  );
}

function Notice({ text, tone, onClose }: { text: string; tone?: "error"; onClose: () => void }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-3 rounded-lg border px-3 py-2 text-sm animate-in fade-in slide-in-from-top-1", tone === "error" ? "border-destructive/30 bg-destructive/5 text-destructive" : "bg-muted/60 text-muted-foreground")}>
      <span className="flex-1">{text}</span>
      <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onClose}>
        <X />
      </Button>
    </div>
  );
}

function IconAction({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label={label} disabled={disabled} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function GenTab({ first, openSource, className }: { first: SavedApp; openSource: (source: Source) => void; className?: string }) {
  const [app, setApp] = useState(first);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const stopper = useRef<AbortController | null>(null);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone?: "error" } | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const latest = useRef(first);

  const update = useCallback((patch: Partial<SavedApp>) => {
    latest.current = { ...latest.current, ...patch };
    setApp(latest.current);
    saveApp(latest.current).catch((err: unknown) => setNotice({ text: `Couldn't save: ${message(err)}`, tone: "error" }));
  }, []);

  const build = useCallback(async () => {
    setError(null);
    setStopped(false);
    setProgress(null);
    let last: BuildProgress | null = null;
    const stop = new AbortController();
    stopper.current = stop;
    try {
      const { idea, docs } = latest.current;
      const built = await buildApp(
        idea,
        docs,
        (p) => {
          last = p;
          setProgress(p);
        },
        stop.signal,
      );
      const failed = Object.entries(last!.tabs).filter(([, t]) => t.status === "failed");
      if (failed.length) setNotice({ text: `Left out: ${failed.map(([id, t]) => `${siteOf(docs.find((d) => d.id === id)!.url)} (${t.note})`).join(", ")}` });
      update({ built: { ...built, readAt: Date.now() }, docs: [] });
    } catch (err) {
      if (stop.signal.aborted) {
        setStopped(true);
        setProgress(null);
        return;
      }
      console.error("Couldn't build the app:", err);
      setError(message(err));
    } finally {
      if (stopper.current === stop) stopper.current = null;
    }
  }, [update]);

  // Leaving the app (closing its tab or view) stops a build no one will see.
  useEffect(() => () => stopper.current?.abort(), []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current || first.built) return;
    started.current = true;
    void build();
  }, [first, build]);

  const setProgram = useCallback(
    (program: string, data = latest.current.built!.data) => update({ built: { ...latest.current.built!, data, program } }),
    [update],
  );

  /** Change the app; the old version goes on the undo stack. */
  const change = useCallback(
    async (request: string, label: string, data = latest.current.built?.data) => {
      const built = latest.current.built;
      if (!built || !data) return false;
      setChanging(label);
      setNotice(null);
      try {
        const program = await changeApp(data, built.program, request);
        setPast((p) => [...p, built.program]);
        setFuture([]);
        setProgram(program, data);
        return true;
      } catch (err) {
        console.error("Couldn't change the app:", err);
        setNotice({ text: message(err), tone: "error" });
        return false;
      } finally {
        setChanging(null);
      }
    },
    [setProgram],
  );

  // Pages sent from the pointer's "Add to GenTab".
  const adding = useRef(false);
  const takePending = useCallback(async () => {
    if (adding.current || !latest.current.built) return;
    adding.current = true;
    try {
      for (const add of await takeAdds(latest.current.id)) {
        setChanging(`adding ${siteOf(add.url)}`);
        try {
          const { data, request } = await addPage(latest.current.built!.data, add);
          await change(request, `added ${siteOf(add.url)}`, data);
        } catch (err) {
          console.error("Couldn't add a page:", err);
          setNotice({ text: `Couldn't add ${siteOf(add.url)}: ${message(err)}`, tone: "error" });
          setChanging(null);
        }
      }
    } finally {
      adding.current = false;
    }
  }, [change]);

  const isBuilt = app.built !== null;
  useEffect(() => {
    const key = addsKey(first.id);
    const onChange = (changes: Record<string, unknown>) => {
      if (key in changes) void takePending();
    };
    if (isBuilt) void takePending();
    browser.storage.local.onChanged.addListener(onChange);
    return () => browser.storage.local.onChanged.removeListener(onChange);
  }, [first.id, takePending, isBuilt]);

  async function refresh() {
    const { built } = latest.current;
    if (!built) return;
    setNotice(null);
    setRefreshing(0);
    try {
      const { data, changed, unchanged, problems } = await refreshApp(built.data, setRefreshing);
      update({ built: { ...built, data, readAt: Date.now() } });
      const same = unchanged === built.data.tabs.length ? "No page has changed since it was read" : unchanged > 0 ? `${unchanged} of ${built.data.tabs.length} pages unchanged` : null;
      setNotice({ text: [changed === 0 ? "Nothing changed" : `${changed} value${changed === 1 ? "" : "s"} changed`, ...(same ? [same] : []), ...problems].join(". ") });
    } catch (err) {
      setNotice({ text: message(err), tone: "error" });
    } finally {
      setRefreshing(null);
    }
  }

  const undo = () => {
    const program = past.at(-1);
    if (program === undefined) return;
    setFuture((f) => [latest.current.built!.program, ...f]);
    setPast((p) => p.slice(0, -1));
    setProgram(program);
  };
  const redo = () => {
    const program = future[0];
    if (program === undefined) return;
    setPast((p) => [...p, latest.current.built!.program]);
    setFuture((f) => f.slice(1));
    setProgram(program);
  };

  const send = () => {
    const request = draft.trim();
    if (!request || changing !== null || refreshing !== null) return;
    void change(request, request).then((ok) => ok && setDraft(""));
  };

  const { built } = app;
  const program = built?.program ?? progress?.program ?? null;
  const busy = changing !== null || refreshing !== null;
  return (
    <div className={cn("flex min-h-full flex-col", className)}>
      {built && (
        <div className="@container sticky top-0 z-10 px-4 py-2 glass scroll-edge">
          {/* Sized by the column it's in, not the window: the shelf and reading sheet take space too. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <div className="order-1 min-w-0 flex-1 basis-56 @3xl:max-w-sm">
              <PromptComposer
                compact
                value={changing ? "" : draft}
                maxLength={2000}
                maxAutoGrowPx={96}
                disabled={refreshing !== null}
                isLoading={changing !== null}
                loadingText={`Working: ${changing ?? ""}…`}
                placeholder="Make a custom update…"
                aria-label="Change this app"
                onChange={(e) => setDraft(e.target.value)}
                onSend={send}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
            </div>
            <div className="order-3 flex w-full min-w-0 gap-1.5 overflow-x-auto py-1 @3xl:order-2 @3xl:w-auto @3xl:flex-1">
              {(built.data.idea.suggestions?.length ? built.data.idea.suggestions : SUGGESTIONS[built.data.idea.kind]).map((s) => (
                <Button key={s} size="xs" variant="outline" className="shrink-0 rounded-full bg-background/60 font-normal" disabled={busy} onClick={() => void change(s, s.toLowerCase())}>
                  <Sparkles className="text-brand" />
                  {s}
                </Button>
              ))}
            </div>
            <div className="order-2 ml-auto flex shrink-0 items-center @3xl:order-3">
            <IconAction label="Undo" disabled={busy || past.length === 0} onClick={undo}>
              <Undo2 />
            </IconAction>
            <IconAction label="Redo" disabled={busy || future.length === 0} onClick={redo}>
              <Redo2 />
            </IconAction>
            <IconAction label={refreshing === null ? "Read the pages again" : `Reading ${refreshing} of ${built.data.tabs.length}`} disabled={busy} onClick={() => void refresh()}>
              <RefreshCw className={cn(refreshing !== null && "animate-spin")} />
            </IconAction>
            </div>
          </div>
          <p className="mt-1 px-1 text-right text-xs text-muted-foreground">Pages read {new Date(built.readAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
        </div>
      )}
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-6 pt-10 pb-20">
        {notice && <Notice text={notice.text} tone={notice.tone} onClose={() => setNotice(null)} />}
        {stopped ? (
          <div role="status" className="space-y-3 rounded-xl p-5 surface-inset">
            <p>Stopped. Nothing was saved, and no more pages are being read.</p>
            <Button variant="outline" onClick={() => void build()}>
              <RefreshCw /> Build it again
            </Button>
          </div>
        ) : error ? (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5">
            <p className="text-destructive">{error}</p>
            <Button variant="outline" onClick={() => void build()}>
              Try again
            </Button>
          </div>
        ) : program && (built || progress?.data) ? (
          <div className={cn("transition-opacity", changing && "opacity-60")}>
            {!built && (
              <div className="mb-6 flex items-center justify-between gap-3 text-xs text-muted-foreground" aria-live="polite">
                <span className="flex items-center gap-1.5">
                  <LoaderCircle className="size-3.5 animate-spin" /> Writing the app
                </span>
                <Button variant="outline" size="sm" onClick={() => stopper.current?.abort()}>
                  <Square className="fill-current" /> Stop
                </Button>
              </div>
            )}
            <AppView
              program={program}
              streaming={!built}
              host={{
                data: (built?.data ?? progress?.data)!,
                saved: app.state,
                save: (key, value) => update({ state: { ...latest.current.state, [key]: value } }),
                openSource,
              }}
            />
          </div>
        ) : (
          <Building app={app} progress={progress} onStop={() => stopper.current?.abort()} />
        )}
      </div>
    </div>
  );
}
