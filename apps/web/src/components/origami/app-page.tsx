"use client";

import "./maps";
import { siteOf } from "@origami/core";
import { AppView, type Source } from "@origami/core/ui";
import { Link2, LoaderCircle, MoreHorizontal, RotateCw, Share2, Sparkles, Square, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import AIPlan, { type PlanStep } from "@/components/kokonutui/ai-plan";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, call, json } from "@/lib/client/api";
import { type BuildProgress, buildApp, changeApp, refreshApp } from "@/lib/client/build";
import { announce } from "@/lib/client/useApi";
import type { ApiApp } from "@/lib/rows";
import { sourceLink } from "@/lib/sourceLink";

import { Composer } from "./composer";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const ago = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h ago` : new Date(iso).toLocaleDateString();
};

/** The pages being read, then the app being written, as a plan that ticks off. */
function Building({ app, progress, onStop }: { app: ApiApp; progress: BuildProgress | null; onStop: () => void }) {
  const steps: PlanStep[] = [
    ...app.docs.map((d) => {
      const p = progress?.pages[d.id];
      return {
        id: d.id,
        title: `Read ${siteOf(d.url)}`,
        detail: p?.note || d.title,
        status: (p?.status === "done" ? "done" : p?.status === "failed" ? "error" : "running") as PlanStep["status"],
      };
    }),
    { id: "write", title: "Write the app", detail: "Choosing the parts and laying them out", status: progress?.phase === "writing" ? "running" : "pending" },
  ];
  return (
    <div className="mx-auto w-full max-w-xl space-y-4 py-10">
      <AIPlan title={`Making ${app.title}`} steps={steps} />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={onStop}>
          <Square className="fill-current" /> Stop
        </Button>
      </div>
    </div>
  );
}

function ShareDialog({ app, open, onOpenChange, onChange }: { app: ApiApp; open: boolean; onOpenChange: (o: boolean) => void; onChange: (shareId: string | null) => void }) {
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
          <DialogDescription>Anyone with the link can use the app and see where each value came from. The pages it was read from and what you did in it stay private.</DialogDescription>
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
export function AppPage({ id }: { id: string }) {
  const router = useRouter();
  const [app, setApp] = useState<ApiApp | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const latest = useRef<ApiApp | null>(null);
  const stopper = useRef<AbortController | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const patch = useCallback(
    async (change: Partial<Pick<ApiApp, "program" | "data" | "state" | "readAt" | "docs" | "title">>) => {
      const next = await json<ApiApp>(`apps/${id}`, { method: "PATCH", body: change });
      latest.current = next;
      setApp(next);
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
      saveTimer.current = setTimeout(() => void patch({ state: latest.current!.state }).catch((err) => toast.error(`Couldn't save: ${message(err)}`)), 600);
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
      await patch({ data, readAt: new Date().toISOString() });
      toast.success(changed ? `${changed} value${changed === 1 ? "" : "s"} changed since last time` : "Nothing has changed", problems.length ? { description: problems.join(" · ") } : undefined);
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

  const openSource = useCallback((source: Source) => window.open(sourceLink(source), "_blank", "noopener"), []);

  if (loadError) return <p className="p-8 text-sm text-destructive">{loadError}</p>;
  const built = app?.program !== null && app?.data !== null && app !== null;
  const streaming = !built && progress?.program != null && progress.data != null;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur">
        <SidebarTrigger />
        {app ? <h1 className="truncate text-sm">{app.title}</h1> : <Skeleton className="h-4 w-48" />}
        {built && app.readAt && <span className="hidden text-xs text-muted-foreground sm:inline">Read {ago(app.readAt)}</span>}
        {built && (
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={refresh} disabled={busy !== null}>
              <RotateCw className={busy === "Reading the pages again" ? "animate-spin" : undefined} /> <span className="hidden sm:inline">Refresh</span>
            </Button>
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
                {app.taskId && <DropdownMenuItem onSelect={() => router.push(`/app/tasks/${app.taskId}`)}>Back to the task</DropdownMenuItem>}
                {app.taskId && <DropdownMenuSeparator />}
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
        {app && !built && !streaming && !buildError && <Building app={app} progress={progress} onStop={() => stopper.current?.abort()} />}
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
        {app && (built || streaming) && (
          <>
            {streaming && (
              <div className="mb-6 flex items-center justify-between text-xs text-muted-foreground" aria-live="polite">
                <span className="flex items-center gap-1.5">
                  <LoaderCircle className="size-3.5 animate-spin" /> Writing the app
                </span>
                <Button variant="outline" size="sm" onClick={() => stopper.current?.abort()}>
                  <Square className="fill-current" /> Stop
                </Button>
              </div>
            )}
            <AppView
              program={built ? app.program! : progress!.program!}
              streaming={!built}
              host={{ data: built ? app.data! : progress!.data!, saved: app.state, save, openSource }}
            />
          </>
        )}
      </main>

      {built && (
        <div className="sticky bottom-0 bg-gradient-to-t from-background via-background to-transparent px-6 pt-6 pb-6">
          <div className="mx-auto max-w-2xl">
            <Composer compact placeholder={app.idea.suggestions?.length ? `Change it: "${app.idea.suggestions.slice(0, 2).join('", "')}"` : "Say what to change"} busy={busy === "Changing the app" ? busy : null} onSend={change} />
          </div>
        </div>
      )}
      {app && built && <ShareDialog app={app} open={sharing} onOpenChange={setSharing} onChange={(shareId) => setApp((a) => a && { ...a, shareId })} />}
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

