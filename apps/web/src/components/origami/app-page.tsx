"use client";

import "./maps";
import { siteOf, windowOf } from "@origami/core";
import { PanelsTopLeft, Link2, LoaderCircle, MoreHorizontal, Plus, RotateCw, Share2, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { announce } from "@/lib/client/useApi";
import type { ApiApp } from "@/lib/rows";

import { ago } from "@/lib/time";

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
  const link = app.shareId ? `${location.origin}/s/${app.shareId}` : null;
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
        {link ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Input readOnly value={link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
              <CopyButton value={link} variant="outline" tooltip="Copy link" />
            </div>
            <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => run("DELETE")}>
              Stop sharing
            </Button>
          </div>
        ) : (
          <Button disabled={busy} onClick={() => run("POST")}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Link2 />} Make a link
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One app: built here the first time it's opened, then used, changed, refreshed and shared. */
function DesktopWidget({ app, disabled }: { app: ApiApp; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2), []);
  const data = app.data;
  if (!mac || !data?.items.length) return null;

  async function add() {
    setSending(true);
    try {
      const { ticket } = await json<{ ticket: string }>("transfer", { body: { kind: "widget", appId: app.id, title: title.trim(), items } });
      window.location.assign("origami-widget://add/" + ticket);
      setOpen(false);
      toast("Open Origami when prompted", { description: "If nothing opens, launch the latest Origami Mac app and sign in with this account." });
    } catch (err) {
      toast.error(message(err));
    } finally {
      setSending(false);
    }
  }

  return <>
    <Button variant="outline" size="sm" disabled={disabled} aria-label="Create desktop widget" onClick={() => {
      setTitle(app.title.slice(0, 100));
      setItems(data.items.map(item => item.id));
      setOpen(true);
    }}>
      <PanelsTopLeft /> <span className="hidden sm:inline">Widget</span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Make a desktop widget</DialogTitle>
          <DialogDescription>Choose the source items for a {data.idea.kind === "plan" ? "checklist" : data.idea.kind === "learn" ? "study deck" : "comparison"}. This snapshot runs in Origami for Mac. Changes stay on this Mac.</DialogDescription>
        </DialogHeader>
        <label className="space-y-2 text-sm">Widget name
          <Input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} />
        </label>
        <div className="flex items-center justify-between text-sm">
          <span>{items.length} of {data.items.length} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setItems(items.length === data.items.length ? [] : data.items.map(i => i.id))}>
            {items.length === data.items.length ? "Clear" : "Select all"}
          </Button>
        </div>
        <div className="max-h-[38vh] divide-y overflow-auto rounded-xl border">
          {data.items.map(item => <label key={item.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <input type="checkbox" className="size-4 shrink-0" checked={items.includes(item.id)}
              onChange={e => setItems(e.target.checked ? [...items, item.id] : items.filter(id => id !== item.id))} />
            {item.name}
          </label>)}
        </div>
        <Button disabled={sending || !items.length || !title.trim()} onClick={add}>
          {sending ? <LoaderCircle className="animate-spin" /> : <PanelsTopLeft />} Add to Mac desktop
        </Button>
      </DialogContent>
    </Dialog>
  </>;
}

export function AppPage({ id }: { id: string }) {
  const router = useRouter();
  const [app, setApp] = useState<ApiApp | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const latest = useRef<ApiApp | null>(null);
  const stopper = useRef<AbortController | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const patch = useCallback(
    async (change: Partial<Pick<ApiApp, "program" | "data" | "state" | "readAt" | "docs" | "title">>) => {
      const next = await json<ApiApp>(`apps/${id}`, { method: "PATCH", body: change });
      // Keep stable data and program references during control saves, even if a newer edit is pending.
      if (latest.current?.id === id && (!change.state || change.state === latest.current.state)) {
        latest.current = { ...latest.current, ...change, updatedAt: next.updatedAt };
        setApp(latest.current);
      }
      return next;
    },
    [id],
  );

  const build = useCallback(
    async (target: ApiApp) => {
      setBuildError(null);
      const stop = new AbortController();
      stopper.current = stop;
      try {
        const me = await json<{ about: string }>("me");
        const { data, program } = await buildApp(target.idea, target.docs, me.about, setProgress, stop.signal);
        await patch({ data, program, readAt: new Date().toISOString(), docs: [] });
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

  /** What the user does in the app is saved a moment after they stop. */
  const save = useCallback(
    (key: string, value: unknown) => {
      const state = { ...latest.current!.state, [key]: value };
      latest.current = { ...latest.current!, state };
      setApp(latest.current);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void patch({ state }).catch((err) => toast.error(`Couldn't save: ${message(err)}`)), 600);
    },
    [patch],
  );

  async function change(request: string) {
    const current = latest.current!;
    setBusy("Changing the app");
    try {
      const me = await json<{ about: string }>("me");
      const program = await changeApp(current.data!, current.program!, request, me.about);
      await patch({ program });
      toast.success("Changed");
    } catch (err) {
      toast.error(message(err), err instanceof ApiError && err.status === 429 ? { description: "See your allowance in the sidebar." } : undefined);
    } finally {
      setBusy(null);
      announce();
    }
  }

  async function refresh() {
    const current = latest.current!;
    setBusy("Reading the pages again");
    try {
      const { data, changed, problems } = await refreshApp(current.data!);
      await patch(problems.length ? { data } : { data, readAt: new Date().toISOString() });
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
      const { data, added } = await addSource(latest.current.data, url);
      await patch({ data });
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

  async function remove() {
    await call(`apps/${id}`, { method: "DELETE" });
    announce();
    router.replace("/app");
  }

  if (loadError) return <p className="p-8 text-sm text-destructive">{loadError}</p>;
  const built = app?.program !== null && app?.data !== null && app !== null;
  const lines = progress?.program ? progress.program.split("\n").length : 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur">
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
                <RotateCw className={busy === "Reading the pages again" ? "animate-spin" : undefined} /> <span className="hidden sm:inline">Refresh</span>
              </Button>
            )}
            <DesktopWidget app={app} disabled={!!busy} />
            <SourcesSheet data={app.data!} openSource={openWebSource} />
            <Button variant="outline" size="sm" onClick={() => setSharing(true)}>
              <Share2 /> {app.shareId ? "Shared" : "Share"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                  <Trash2 /> Delete app
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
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
            stage={progress?.phase === "writing" ? "Writing the app" : "Reading the pages"}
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
            onStop={() => stopper.current?.abort()}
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
          <SandboxApp code={app.program!} data={app.data!} saved={app.state} save={save} openSource={openWebSource} onError={(m) => toast.error(m)} />
        )}
      </main>

      {built && (
        <div className="sticky bottom-0 bg-gradient-to-t from-background via-background to-transparent px-6 pt-6 pb-6">
          <div className="mx-auto max-w-2xl">
            <Composer
              compact
              placeholder={app.idea.suggestions?.length ? `Change it: "${app.idea.suggestions.slice(0, 2).join('", "')}"` : "Say what to change"}
              busy={busy}
              onSend={change}
            />
          </div>
        </div>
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
            <Button disabled={!url.trim() || !!busy}>{busy && <LoaderCircle className="animate-spin" />}Add page</Button>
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
