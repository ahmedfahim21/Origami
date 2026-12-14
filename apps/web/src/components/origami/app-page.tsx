"use client";

import "./maps";
import { fieldFromFragment } from "@/lib/client/library";
import { controlWrites } from "@/lib/client/control-writes";
import { addColumn, decisionKey, readDecision, removeColumn, requestedColumn, type Decision } from "@/lib/client/decision";
import { ComparisonColumns, ResultPin } from "./decision";
import { DesktopWidget } from "./desktop-widget";
import { siteOf, windowOf } from "@origami/core";
import { Link2, LoaderCircle, MoreHorizontal, Plus, RotateCw, Share2, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, call, json } from "@/lib/client/api";
import { type BuildProgress, addSource, buildApp, changeApp, refreshApp } from "@/lib/client/build";
import { shareTarget } from "@/lib/client/share";
import { linkedCard } from "@/lib/notch";
import { workspace, notifyWorkspace, notifyWidgetSave, shouldCheckRevision } from "@/lib/client/workspace";
import { announce } from "@/lib/client/useApi";
import type { ApiApp } from "@/lib/rows";

import { ago } from "@/lib/time";

import { LiveWorkspace } from "./workspace";
import { Building } from "./building";
import { Composer } from "./composer";
import { SandboxApp } from "./sandbox-app";
import { openWebSource, SourcesSheet } from "./sources-sheet";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function ShareDialog({
  app,
  open,
  onOpenChange,
  onChange,
}: {
  app: ApiApp;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChange: (shareId: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const target = shareTarget(location.origin);
  const link = app.shareId && target.origin ? `${target.origin}/s/${app.shareId}` : null;
  async function run(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      if (method === "POST") onChange((await json<{ shareId: string }>(`apps/${app.id}/share`, { method })).shareId);
      else {
        await call(`apps/${app.id}/share`, { method });
        onChange(null);
      }
      announce();
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this app</DialogTitle>
          <DialogDescription>
            Anyone with the link can see the app, including future updates, window titles, source links and quoted text. Check for private information before
            sharing. Your personal interactions stay private.
          </DialogDescription>
        </DialogHeader>
        {target.error && <p role="alert" className="text-sm text-destructive">{target.error}</p>}
        {target.local && (
          <p className="rounded-xl bg-muted p-3 text-sm">
            This address only opens on this device. Creating a link still enables access by link on the server.
            Use a hosted Origami address to send it to someone else.
          </p>
        )}
        {app.shareId ? (
          <div className="space-y-3">
            {link && (
              <>
                <div className="flex items-center gap-2">
                  <Input readOnly value={link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
                  <CopyButton value={link} variant="outline" tooltip="Copy link" />
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={link} target="_blank" rel="noopener noreferrer">Preview as a visitor</a>
                </Button>
              </>
            )}
            <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => run("DELETE")}>
              Stop sharing
            </Button>
          </div>
        ) : (
          <Button disabled={busy || !!target.error} onClick={() => run("POST")}>
            {busy ? <LoaderCircle className="motion-safe:animate-spin" /> : <Link2 />} {target.local ? "Enable sharing and preview here" : "Make a link"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One app: built here the first time it's opened, then used, changed, refreshed and shared. */
export function AppPage({ id }: { id: string }) {
  const router = useRouter();
  const [desktop, setDesktop] = useState(false);
  useEffect(() => setDesktop(!!workspace()), []);
  const [app, setApp] = useState<ApiApp | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [controlRevision, setControlRevision] = useState(0);
  const [undo, setUndo] = useState<{ program: string; id: string } | { added: string; id: string } | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [fragment, setFragment] = useState("");
  const focused = app?.data && fieldFromFragment(app.data.idea, fragment);
  useEffect(() => {
    function followLink() {
      setFragment(window.location.hash);
      setShowResults(window.location.hash.startsWith("#field="));
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [id]);

  function clearField() {
    setFragment("");
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const latest = useRef<ApiApp | null>(null);
  const stopper = useRef<AbortController | null>(null);
  const patch = useCallback(
    async (change: Partial<Pick<ApiApp, "program" | "data" | "state" | "readAt" | "docs" | "title">>, version?: string) => {
      const expectedUpdatedAt = change.data ? version ?? latest.current?.updatedAt : undefined;
      const next = await json<ApiApp>(`apps/${id}`, { method: "PATCH", body: { ...change, expectedUpdatedAt } });
      // Keep stable data and program references during control saves, even if a newer edit is pending.
      if (latest.current?.id === id && (!change.state || change.state === latest.current.state)) {
        latest.current = { ...latest.current, ...change, updatedAt: next.updatedAt,
          ...(next.data && !change.data && JSON.stringify(latest.current.data) !== JSON.stringify(next.data) ? { data: next.data, readAt: next.readAt } : {}) };
        setApp(latest.current);
        notifyWidgetSave(next);
      }
      return next;
    },
    [id],
  );

  const writes = useMemo(() => controlWrites(
    (_, state) => patch({ state }),
    err => toast.error("Couldn’t save changes. " + message(err)),
  ), [patch]);
  const flush = useCallback(() => writes.flush(id), [writes, id]);

  const build = useCallback(
    async (target: ApiApp) => {
      setBuildError(null);
      const stop = new AbortController();
      stopper.current = stop;
      try {
        const me = await json<{ about: string }>("me");
        const { data, program, state } = await buildApp(target.idea, target.docs, me.about, setProgress, stop.signal);
        await patch({ data, program, ...(state && { state: { ...target.state, ...state } }), readAt: new Date().toISOString(), docs: [] });
        setProgress(null);
      } catch (err) {
        if (stop.signal.aborted) setBuildError("Stopped.");
        else setBuildError(message(err));
      } finally {
        stopper.current = null;
        announce();
      }
    },
    [patch],
  );

  useEffect(() => {
    let live = true;
    json<ApiApp>(`apps/${id}`).then(
      (a) => {
        if (!live) return;
        latest.current = a;
        setApp(a);
        if (a.program === null) void build(a);
      },
      (err: Error) => live && setLoadError(err.message),
    );
    return () => {
      live = false;
      stopper.current?.abort();
    };
  }, [id, build]);

  // Refresh the active view after a Mac edit without replacing unsaved controls.
  useEffect(() => {
    const ctl = new AbortController();
    let checking = false;
    let queued = false;
    const check = async (event?: Event) => {
      const current = latest.current;
      if (!current?.program || !shouldCheckRevision(event, document.hidden, !!busy, writes.dirty(id))) return;
      if (checking) {
        if (event?.type === "origamiRevision") queued = true;
        return;
      }
      checking = true;
      try {
        const response = await call("apps/" + id + "?since=" + encodeURIComponent(current.updatedAt), { signal: ctl.signal });
        if (response.status === 204) return;
        const fresh: ApiApp = await response.json();
        if (ctl.signal.aborted || latest.current !== current || current.updatedAt === fresh.updatedAt ||
            !fresh.program || !fresh.data) return;
        if (JSON.stringify(current.state) !== JSON.stringify(fresh.state)) setControlRevision(revision => revision + 1);
        const next = { ...current, state: fresh.state, program: fresh.program, data: JSON.stringify(current.data) === JSON.stringify(fresh.data) ? current.data : fresh.data, readAt: fresh.readAt, updatedAt: fresh.updatedAt, shareId: fresh.shareId };
        latest.current = next;
        setApp(next);
      } catch (error) {
        if (!ctl.signal.aborted) console.error("Checking Mac updates failed", error);
      } finally {
        checking = false;
        if (queued && !ctl.signal.aborted) {
          queued = false;
          void check(new Event("origamiRevision"));
        }
      }
    };
    window.addEventListener("focus", check);
    window.addEventListener("origamiRevision", check);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      ctl.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("origamiRevision", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [id, busy, writes]);

  // AppKit awaits this hook before closing a workspace during the debounce.
  useEffect(() => {
    if (workspace()) window.origamiFlush = flush;
    return () => {
      if (window.origamiFlush === flush) delete window.origamiFlush;
      void flush().catch(err => toast.error("Couldn’t save changes. " + message(err)));
    };
  }, [flush]);

  /** What the user does in the app is saved a moment after they stop. */
  const save = useCallback(
    (key: string, value: unknown) => {
      const state = { ...latest.current!.state, [key]: value };
      latest.current = { ...latest.current!, state };
      setApp(latest.current);
      writes.queue(id, state);
    },
    [writes, id],
  );

  function saveDecision(next: Decision) {
    save(decisionKey, next);
    if (undo && "added" in undo && !next.columns.some(col => col.label === undo.added)) setUndo(null);
  }

  async function change(request: string) {
    const current = latest.current!;
    setBusy("Changing the app");
    try {
      await flush();
      const label = requestedColumn(current.data!, request);
      if (label) {
        saveDecision(addColumn(readDecision(latest.current!.state), label));
        await flush();
        setUndo({ added: label, id: current.id });
        return true;
      }
      const me = await json<{ about: string }>("me");
      const program = await changeApp(current.data!, current.program!, request, me.about);
      await patch({ program });
      setUndo({ program: current.program!, id: current.id });
      toast.success("Updated");
      return true;
    } catch (err) {
      toast.error(message(err), err instanceof ApiError && err.status === 429 ? { description: "See your allowance in the sidebar." } : undefined);
      return false;
    } finally {
      setBusy(null);
      announce();
    }
  }

  async function undoEdit() {
    if (!undo || undo.id !== id || busy) return;
    setBusy("Restoring previous version");
    try {
      await flush();
      if ("added" in undo) {
        saveDecision(removeColumn(readDecision(latest.current!.state), undo.added));
        await flush();
        toast.success("Removed " + undo.added);
      } else {
        await patch({ program: undo.program });
        toast.success("Previous layout restored");
      }
      setUndo(null);
    } catch (err) { toast.error(message(err)); }
    finally { setBusy(null); }
  }

  async function refresh() {
    const current = latest.current!;
    setBusy("Reading the pages again");
    try {
      const { data, changed, problems } = await refreshApp(current.data!);
      await patch(problems.length ? { data } : { data, readAt: new Date().toISOString() }, current.updatedAt);
      if (problems.length) toast.warning("Some values could not be updated", { description: problems.join(" · ") });
      else toast.success(changed ? String(changed) + " values changed since last time" : "Nothing has changed");
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(null);
      announce();
    }
  }

  async function addPage() {
    if (busy || !latest.current?.data) return;
    setBusy("Reading the new page");
    try {
      const version = latest.current.updatedAt;
      const { data, added } = await addSource(latest.current.data, url);
      await patch({ data }, version);
      setAdding(false);
      setUrl("");
      toast.success("Added " + added.length + (added.length === 1 ? " item" : " items"));
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(null);
      announce();
    }
  }

  async function openOnMac(destination: "widget" | "review" | "floating") {
    const host = workspace();
    if (!host || busy) return;
    setBusy("Opening on Mac");
    try {
      await flush();
      const current = latest.current;
      if (!current?.data || current.id !== id) throw new Error("Open the app again.");
      const card = linkedCard(id, current.title, current.data, undefined, current.shareId ? undefined : current.state);
      if (await host.postMessage({ type: "card", destination, card }) !== true)
        throw new Error("Origami couldn’t open this destination.");
    } catch (err) {
      toast.error(message(err));
    } finally { setBusy(null); }
  }

  async function remove() {
    await call(`apps/${id}`, { method: "DELETE" });
    announce();
    router.replace("/app");
  }

  useEffect(() => {
    notifyWorkspace({ type: "state", title: app?.title ?? "Opening app",
      busy: !!busy || (!!app && !app.program && !buildError), built: !!app?.program && !!app.data,
      widget: !!app?.data?.items.length });
  }, [id, app?.title, app?.program, app?.data, busy, buildError]);

  if (loadError) return <p className="p-8 text-sm text-destructive">{loadError}</p>;
  const decision = app?.data?.idea.kind === "decide" && app.data.items.length ? readDecision(app.state) : null;
  const built = app?.program !== null && app?.data !== null && app !== null;
  const lines = progress?.program ? progress.program.split("\n").length : 0;

  return (
    <div className="flex h-dvh min-w-0 flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background px-3">
        <SidebarTrigger />
        {app ? <h1 className="truncate text-sm">{app.title}</h1> : <Skeleton className="h-4 w-48" />}
        {built && app.readAt && <span className="hidden text-xs text-muted-foreground sm:inline">Read {ago(app.readAt)}</span>}
        {built && (
          <div className="ml-auto flex items-center gap-1">
            {app.data!.tabs.length < 12 && (
              <Button variant="ghost" size="sm" aria-label="Add a page" onClick={() => setAdding(true)} disabled={!!busy}>
                <Plus /> <span className="hidden sm:inline">Add page</span>
              </Button>
            )}
            {app.data!.tabs.some((tab) => !windowOf(tab.url)) && (
              <Button variant="ghost" size="sm" aria-label="Refresh web pages" onClick={refresh} disabled={busy !== null}>
                <RotateCw className={busy === "Reading the pages again" ? "motion-safe:animate-spin" : undefined} /> <span className="hidden sm:inline">Refresh</span>
              </Button>
            )}
            <div className={desktop ? "hidden" : "flex items-center gap-1"}>
              {desktop
                ? <button data-workspace-action="widget" disabled={!!busy} onClick={() => openOnMac("widget")}>Desktop widget</button>
                : <DesktopWidget app={app} disabled={!!busy} />}
              <SourcesSheet readAt={app.readAt} data={app.data!} openSource={openWebSource} />
              <Button variant="outline" size="sm" data-workspace-action="share" onClick={() => setSharing(true)}>
                <Share2 /> {app.shareId ? "Shared" : "Share"}
              </Button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {desktop && !!app.data?.items.length && <>
                  <DropdownMenuItem disabled={!!busy} onSelect={() => openOnMac("widget")}>Desktop widget…</DropdownMenuItem>
                  <DropdownMenuItem disabled={!!busy} onSelect={() => openOnMac("floating")}>Open floating window</DropdownMenuItem>
                  <DropdownMenuItem disabled={!!busy} onSelect={() => openOnMac("review")}>Review and export…</DropdownMenuItem>
                </>}
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                  <Trash2 /> Delete app
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </header>

      <div role="region" aria-label="App workspace" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        {!app && (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
            <Skeleton className="h-64 md:col-span-2" />
          </div>
        )}
        {app && !built && !buildError && (
          <Building
            title={app.title}
            study={progress?.study}
            stage={progress?.phase === "saving" ? "Saving" : progress?.phase === "writing" ? "Writing the app" : "Reading the pages"}
            preview={progress?.data ?? undefined}
            lines={progress?.phase === "writing" ? lines : undefined}
            sources={app.docs.map((d) => {
              const p = progress?.pages[d.id];
              return {
                id: d.id,
                label: siteOf(d.url),
                state: p?.status === "done" ? "done" : p?.status === "failed" ? "failed" : "reading",
                note: p?.note || d.title,
              };
            })}
            onStop={progress?.phase === "saving" ? undefined : () => stopper.current?.abort()}
          />
        )}
        {app && !built && buildError && (
          <div className="mx-auto max-w-md space-y-4 py-16 text-center">
            <p className="text-sm text-destructive">{buildError}</p>
            {app.docs.length > 0 && (
              <Button onClick={() => build(app)}>
                <Sparkles /> Build it again
              </Button>
            )}
          </div>
        )}
        {app && built && (
          <>
          <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
            {decision && <ResultPin decision={decision} data={app.data!} update={saveDecision} disabled={!!busy} />}
            {undo?.id === id && <div role="status" className="flex items-center gap-1 text-sm motion-safe:animate-in motion-safe:fade-in">
              {"added" in undo && <span className="text-muted-foreground">Added: {undo.added}</span>}
              <Button variant="ghost" size="sm" disabled={!!busy} onClick={undoEdit}>Undo</Button>
            </div>}
            <Button variant="outline" size="sm" aria-expanded={showResults} onClick={() => { if (fragment.startsWith("#field=")) clearField(); setShowResults(!showResults); }}>
              {showResults ? "Hide source results" : "Review & copy results"}
            </Button>
          </div>
          {showResults && <div className="mb-6">
            {fragment.startsWith("#field=") && <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-lg tracking-tight wrap-anywhere">{focused?.label ?? "This field is no longer available"}</h2>
              {focused && <Button variant="ghost" size="sm" onClick={clearField}>Show all fields</Button>}
            </div>}
            <LiveWorkspace key={focused?.key} data={app.data!} focusField={focused?.key} />
          </div>}
          {decision && <ComparisonColumns data={app.data!} decision={decision} update={saveDecision} disabled={!!busy} />}
          <SandboxApp controlRevision={controlRevision} code={app.program!} data={app.data!} saved={app.state} save={save} openSource={openWebSource} onError={(m) => { setShowResults(true); toast.error(m); }} />
          </>
        )}
      </div>
      </div>

      {built && (
        <footer className="shrink-0 border-t bg-background px-3 py-3 sm:px-6">
          <Composer compact placeholder="What would you like to change?" busy={busy}
            suggestions={app.idea.suggestions} onSend={change} />
        </footer>
      )}
      {app && built && (
        <ShareDialog
          app={app}
          open={sharing}
          onOpenChange={setSharing}
          onChange={(shareId) => {
            latest.current = { ...latest.current!, shareId };
            setApp(latest.current);
          }}
        />
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a public page</DialogTitle>
            <DialogDescription>
              Find more items using the same fields and keep your settings. {app?.shareId && "Anyone with the share link will see the changes."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addPage();
            }}
          >
            <Input
              type="url"
              required
              aria-label="Public page URL"
              placeholder="https://…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={!!busy}
            />
            <Button disabled={!url.trim() || !!busy}>{busy && <LoaderCircle className="motion-safe:animate-spin" />}Add page</Button>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this app?</AlertDialogTitle>
            <AlertDialogDescription>It goes for good, and its share link stops working.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
