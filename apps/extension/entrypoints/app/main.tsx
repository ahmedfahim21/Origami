import "../../lib/app.css";

import { siteOf } from "@burned/core";
import { AppView, Button, cn, PromptComposer, SiteIcon, Skeleton, type Source, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@burned/core/ui";
import { Check, Flame, LoaderCircle, RefreshCw, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import { addPage, buildApp, type BuildProgress, changeApp, refreshApp } from "../../lib/build";
import { addsKey, getApp, saveApp, type SavedApp, takeAdds } from "../../lib/store";
import { SourcePane } from "../../lib/pane";
import { showSource } from "../../lib/tabs";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const SUGGESTIONS = {
  decide: ["Add a side-by-side table", "Explain the trade-offs", "Rank for someone on a budget"],
  plan: ["Add a packing checklist", "Make it shorter", "Add a budget"],
  learn: ["Add a quiz", "Add flashcards", "Add a timeline"],
} as const;

/** Placeholder shapes, roughly like an app, until there's one to show. */
function AppSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <Skeleton className="h-9 w-3/5" />
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

function Building({ app, progress }: { app: SavedApp; progress: BuildProgress | null }) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" /> Reading {app.docs.length} pages
        </p>
        <h1 className="text-3xl tracking-tight">{app.idea.title}</h1>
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

function Notice({ text, tone = "muted", action, onClose }: { text: string; tone?: "muted" | "error"; action?: React.ReactNode; onClose: () => void }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-3 rounded-lg border px-3 py-2 text-sm animate-in fade-in slide-in-from-top-1", tone === "error" ? "border-destructive/30 bg-destructive/5 text-destructive" : "bg-muted/60 text-muted-foreground")}>
      <span className="flex-1">{text}</span>
      {action}
      <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onClose}>
        <X />
      </Button>
    </div>
  );
}

function Page({ first }: { first: SavedApp }) {
  const [app, setApp] = useState(first);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone?: "error"; undo?: string } | null>(null);
  const [changing, setChanging] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  /** The source page shown beside the app. */
  const [pane, setPane] = useState<Source | null>(null);
  const latest = useRef(first);

  const update = useCallback((patch: Partial<SavedApp>) => {
    latest.current = { ...latest.current, ...patch };
    setApp(latest.current);
    saveApp(latest.current).catch((err: unknown) => setNotice({ text: `Couldn't save: ${message(err)}`, tone: "error" }));
  }, []);

  const build = useCallback(async () => {
    setError(null);
    let last: BuildProgress | null = null;
    try {
      const { idea, docs } = latest.current;
      const built = await buildApp(idea, docs, (p) => {
        last = p;
        setProgress(p);
      });
      const failed = Object.entries(last!.tabs).filter(([, t]) => t.status === "failed");
      if (failed.length) setNotice({ text: `Left out: ${failed.map(([id, t]) => `${siteOf(docs.find((d) => d.id === id)!.url)} (${t.note})`).join(", ")}` });
      update({ built: { ...built, readAt: Date.now() }, docs: [] });
    } catch (err) {
      console.error("Couldn't build the app:", err);
      setError(message(err));
    }
  }, [update]);

  const started = useRef(false);
  useEffect(() => {
    document.title = first.idea.title;
    if (started.current || first.built) return;
    started.current = true;
    void build();
  }, [first, build]);

  /** Change the app; on success the old version can be brought back. */
  const change = useCallback(
    async (request: string, label: string, data = latest.current.built?.data) => {
      const built = latest.current.built;
      if (!built || !data) return;
      setChanging(label);
      setNotice(null);
      try {
        const program = await changeApp(data, built.program, request);
        update({ built: { ...built, data, program } });
        setNotice({ text: `Done: ${label}`, undo: built.program });
        return true;
      } catch (err) {
        console.error("Couldn't change the app:", err);
        setNotice({ text: message(err), tone: "error" });
        return false;
      } finally {
        setChanging(null);
      }
    },
    [update],
  );

  // Pages sent from the pointer's "Add to GenTab".
  const adding = useRef(false);
  const takePending = useCallback(async () => {
    if (adding.current || !latest.current.built) return;
    adding.current = true;
    try {
      for (const add of await takeAdds(latest.current.id)) {
        const label = `adding ${siteOf(add.url)}`;
        setChanging(label);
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

  useEffect(() => {
    const key = addsKey(first.id);
    const onChange = (changes: Record<string, unknown>) => {
      if (key in changes) void takePending();
    };
    void takePending();
    browser.storage.local.onChanged.addListener(onChange);
    return () => browser.storage.local.onChanged.removeListener(onChange);
  }, [first.id, takePending, app.built !== null]);

  async function refresh() {
    const { built } = latest.current;
    if (!built) return;
    setNotice(null);
    setRefreshing(0);
    try {
      const { data, changed, problems } = await refreshApp(built.data, setRefreshing);
      update({ built: { ...built, data, readAt: Date.now() } });
      setNotice({ text: [changed === 0 ? "Nothing changed" : `${changed} value${changed === 1 ? "" : "s"} changed`, ...problems].join(". ") });
    } catch (err) {
      setNotice({ text: message(err), tone: "error" });
    } finally {
      setRefreshing(null);
    }
  }

  async function openInTab(source: Source) {
    try {
      if (!(await showSource(source))) setNotice({ text: `Couldn't highlight “${source.value ?? ""}” on ${siteOf(source.url)}. The page may have changed.`, tone: "error" });
    } catch (err) {
      setNotice({ text: message(err), tone: "error" });
    }
  }

  const { built } = app;
  const program = built?.program ?? progress?.program ?? null;
  const busy = changing !== null || refreshing !== null;
  const send = () => {
    const request = draft.trim();
    if (!request || busy) return;
    void change(request, request).then((ok) => ok && setDraft(""));
  };
  return (
    <TooltipProvider delayDuration={200}>
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-2.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand text-brand-foreground">
            <Flame className="size-3.5" aria-hidden />
          </span>
          {built ? (
            <>
              <span className="text-xs text-muted-foreground">Sources</span>
              <ul className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                {built.data.tabs.map((t) => (
                  <li key={t.id}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" onClick={() => setPane({ url: t.url, quote: null, value: null })} data-on={pane?.url === t.url ? "" : undefined} className="flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs whitespace-nowrap hover:border-brand/50 data-[on]:border-brand data-[on]:bg-brand/10">
                          <SiteIcon url={t.url} className="size-3.5" />
                          {siteOf(t.url)}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-72">{t.title}</TooltipContent>
                    </Tooltip>
                  </li>
                ))}
              </ul>
              <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">Read {new Date(built.readAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void refresh()}>
                <RefreshCw className={cn(refreshing !== null && "animate-spin")} />
                {refreshing === null ? "Refresh" : `Reading ${refreshing} of ${built.data.tabs.length}`}
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">Making your GenTab</span>
          )}
        </div>
      </header>

      {pane && (
        <div className="fixed top-[49px] right-0 bottom-0 z-20 w-full sm:w-[min(46vw,760px)] sm:shadow-xl lg:shadow-none">
          <SourcePane
            source={pane}
            onClose={() => setPane(null)}
            onOpenInTab={() => void openInTab(pane)}
            onMissing={() => setNotice({ text: `Couldn't find “${pane.value ?? pane.quote ?? ""}” on ${siteOf(pane.url)}. The page may have changed; open it in a tab to look.`, tone: "error" })}
          />
        </div>
      )}
      <div className={cn("transition-[padding] duration-300", pane && "lg:pr-[min(46vw,760px)]")}>
      <main className={cn("mx-auto max-w-5xl space-y-4 px-6 pt-8", built ? "pb-40" : "pb-16")}>
        {notice && (
          <Notice
            text={notice.text}
            tone={notice.tone}
            onClose={() => setNotice(null)}
            action={
              notice.undo && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    update({ built: { ...latest.current.built!, program: notice.undo! } });
                    setNotice(null);
                  }}
                >
                  <Undo2 /> Undo
                </Button>
              )
            }
          />
        )}
        {error ? (
          <div role="alert" className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5">
            <p className="text-destructive">{error}</p>
            <Button variant="outline" onClick={() => void build()}>
              Try again
            </Button>
          </div>
        ) : program && (built || progress?.data) ? (
          <div className={cn("transition-opacity", changing && "opacity-60")}>
            <AppView
              program={program}
              streaming={!built}
              host={{
                data: (built?.data ?? progress?.data)!,
                saved: app.state,
                save: (key, value) => update({ state: { ...latest.current.state, [key]: value } }),
                openSource: setPane,
              }}
            />
          </div>
        ) : (
          <Building app={app} progress={progress} />
        )}
      </main>
      </div>

      {built && (
        <div className={cn("pointer-events-none fixed bottom-0 left-0 bg-gradient-to-t from-background via-background/90 to-transparent pt-10 pb-5", pane ? "right-0 lg:right-[min(46vw,760px)]" : "right-0")}>
          <div className="pointer-events-auto mx-auto max-w-2xl space-y-2 px-6">
            {!changing && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {SUGGESTIONS[built.data.idea.kind].map((s) => (
                  <Button key={s} size="xs" variant="outline" className="rounded-full bg-background font-normal" onClick={() => void change(s, s.toLowerCase())}>
                    {s}
                  </Button>
                ))}
              </div>
            )}
            <PromptComposer
              value={changing ? "" : draft}
              maxLength={2000}
              compact
              maxAutoGrowPx={120}
              disabled={refreshing !== null}
              isLoading={changing !== null}
              loadingText={`Working: ${changing ?? ""}…`}
              placeholder="Change this app…"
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
        </div>
      )}
    </TooltipProvider>
  );
}

const root = createRoot(document.getElementById("root")!);
const id = new URLSearchParams(location.search).get("id");
const app = id && (await getApp(id));
root.render(app ? <Page first={app} /> : <p className="p-10 text-muted-foreground">This app doesn't exist any more.</p>);
