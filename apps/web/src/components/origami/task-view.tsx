"use client";

import { type FoundPages, type Idea, siteOf, type TabDoc } from "@origami/core";
import { SiteIcon } from "@origami/core/kit";
import { ArrowRight, CircleAlert, ExternalLink, LoaderCircle, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import AITextLoading from "@/components/kokonutui/ai-text-loading";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AnimatedGroup } from "@/components/ui/motion-primitives/animated-group";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, call, json } from "@/lib/client/api";
import { readPages } from "@/lib/client/build";
import { pendingKey } from "@/lib/client/pending";
import { announce } from "@/lib/client/useApi";
import type { ApiApp, ApiTask, FoundPageEntry, TaskItem } from "@/lib/rows";
import { cn } from "@/lib/utils";

import { KIND_ICON } from "./app-sidebar";
import { Composer } from "./composer";

const KIND_WORD = { decide: "Decide", plan: "Plan", learn: "Learn" } as const;
/** What one app can be made from. */
const MAX_DOCS = 12;

interface ReadState {
  status: "reading" | "read" | "failed";
  note: string;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function SourceCard({ page, state }: { page: FoundPageEntry; state?: ReadState }) {
  return (
    <a
      href={page.url}
      target="_blank"
      rel="noreferrer"
      data-source={page.url}
      className="group flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/60"
    >
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <SiteIcon url={page.url} />
        <span className="truncate">{siteOf(page.url)}</span>
        <span className="ml-auto flex items-center gap-1">
          {state?.status === "reading" && <LoaderCircle className="size-3 animate-spin" aria-label="Reading" />}
          {state?.status === "failed" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <CircleAlert className="size-3 text-destructive" aria-label={state.note} />
              </TooltipTrigger>
              <TooltipContent>{state.note}</TooltipContent>
            </Tooltip>
          )}
          <ExternalLink className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
        </span>
      </span>
      <span className="line-clamp-2 text-sm">{page.title}</span>
      {page.why && <span className="line-clamp-2 text-xs text-muted-foreground">{page.why}</span>}
    </a>
  );
}

function IdeaCard({ idea, first, disabled, onPick }: { idea: Idea; first: boolean; disabled: boolean; onPick: () => void }) {
  const Icon = KIND_ICON[idea.kind];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      data-idea={idea.title}
      className={cn(
        "group flex flex-col gap-2 rounded-xl border bg-card p-4 text-left transition-[background-color,box-shadow] hover:bg-muted/50 hover:shadow-sm disabled:pointer-events-none disabled:opacity-60",
        first && "border-brand/40 ring-1 ring-brand/20",
      )}
    >
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="size-3.5 text-brand" /> {KIND_WORD[idea.kind]}
        {first && (
          <Badge variant="secondary" className="ml-auto text-[10px]">
            Best fit
          </Badge>
        )}
      </span>
      <span className="text-base tracking-tight">{idea.title}</span>
      <span className="text-sm text-muted-foreground">{idea.pitch}</span>
      <span className="mt-auto flex flex-wrap gap-1 pt-1">
        {idea.fields.slice(0, 5).map((f) => (
          <span key={f.key} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {f.label}
          </span>
        ))}
      </span>
      <span className="flex items-center gap-1 text-sm text-brand opacity-0 transition-opacity group-hover:opacity-100">
        Build it <ArrowRight className="size-3.5" />
      </span>
    </button>
  );
}

/** One task: what was asked, what Origami found and said, the apps it could make, and the ones it made. */
export function TaskView({ id }: { id: string }) {
  const router = useRouter();
  const [task, setTask] = useState<ApiTask | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reads, setReads] = useState<Map<string, ReadState>>(new Map());
  /** Pages read this visit, by url. Not saved: they're re-read when needed. */
  const docs = useRef(new Map<string, TabDoc>());
  const latest = useRef<ApiTask | null>(null);
  const started = useRef(false);

  const save = useCallback(
    async (change: Partial<Pick<ApiTask, "items" | "pages" | "title">>) => {
      const next = { ...latest.current!, ...change };
      latest.current = next;
      setTask(next);
      await json<ApiTask>(`tasks/${id}`, { method: "PATCH", body: change });
    },
    [id],
  );
  const add = useCallback((item: TaskItem) => save({ items: [...latest.current!.items, item] }), [save]);

  /** Read the pages not yet read this visit, then the docs for these urls in order. */
  const read = useCallback(async (pages: FoundPageEntry[]): Promise<TabDoc[]> => {
    const todo = pages.filter((p) => !docs.current.has(p.url)).slice(0, MAX_DOCS);
    if (todo.length) {
      setReads((m) => new Map([...m, ...todo.map((p) => [p.url, { status: "reading", note: "" }] as const)]));
      const results = await readPages(todo.map((p, i) => ({ id: `t${i + 1}`, url: p.url })));
      setReads((m) => {
        const next = new Map(m);
        for (const [i, r] of results.entries()) {
          const url = todo[i]!.url;
          if (r.doc && r.doc.blocks.length) {
            docs.current.set(url, r.doc);
            next.set(url, { status: "read", note: `${r.doc.blocks.length} passages` });
          } else next.set(url, { status: "failed", note: r.error ?? "Nothing readable on this page" });
        }
        return next;
      });
    }
    // Ids follow the order the app will see them in.
    return pages.flatMap((p) => docs.current.get(p.url) ?? []).slice(0, MAX_DOCS).map((d, i) => ({ ...d, id: `t${i + 1}`, blocks: d.blocks.map((b) => ({ ...b, id: b.id.replace(/^t\d+/, `t${i + 1}`) })) }));
  }, []);

  const suggest = useCallback(
    async (pages: FoundPageEntry[], goal: string) => {
      setBusy("Reading the pages");
      const tabs = await read(pages);
      if (!tabs.length) {
        await add({ kind: "error", text: "None of those pages could be read. Try asking another way." });
        return;
      }
      setBusy("Thinking of apps");
      const me = await json<{ about: string }>("me");
      const { ideas } = await json<{ ideas: Idea[] }>("ideas", { body: { tabs, goal, about: me.about || undefined } });
      await add(ideas.length ? { kind: "ideas", ideas } : { kind: "error", text: "Those pages don't add up to one task. Try asking more specifically." });
    },
    [read, add],
  );

  const ask = useCallback(
    async (text: string) => {
      const earlier = latest.current!.items.flatMap((i) => (i.kind === "user" ? [i.text] : []));
      try {
        await add({ kind: "user", text });
        setBusy("Searching the web");
        const found = await json<FoundPages>("find", { body: { goal: text, earlier: earlier.slice(-10) } });
        announce();
        const seen = new Set(latest.current!.pages.map((p) => p.url));
        const fresh = found.pages.filter((p) => !seen.has(p.url));
        await save({ pages: [...latest.current!.pages, ...fresh] });
        await add({ kind: "reply", text: found.reply, urls: found.pages.map((p) => p.url) });
        if (found.pages.length) await suggest(found.pages, text);
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) toast.error(err.message, { description: "See your allowance in the sidebar." });
        await add({ kind: "error", text: message(err) });
      } finally {
        setBusy(null);
        announce();
      }
    },
    [add, save, suggest],
  );

  const build = useCallback(
    async (idea: Idea, urls: string[]) => {
      try {
        setBusy("Getting the pages ready");
        const pages = urls.map((u) => latest.current!.pages.find((p) => p.url === u) ?? { url: u, title: u });
        const tabs = await read(pages);
        if (!tabs.length) throw new Error("Those pages can't be read any more.");
        const app = await json<ApiApp>("apps", { body: { idea, docs: tabs, taskId: id } });
        await add({ kind: "made", appId: app.id, title: idea.title });
        announce();
        router.push(`/app/apps/${app.id}`);
      } catch (err) {
        toast.error(message(err));
        setBusy(null);
      }
    },
    [add, id, read, router],
  );

  useEffect(() => {
    let live = true;
    json<ApiTask>(`tasks/${id}`).then(
      (t) => {
        if (!live) return;
        latest.current = t;
        setTask(t);
        const pending = sessionStorage.getItem(pendingKey(id));
        if (pending && !started.current) {
          started.current = true;
          sessionStorage.removeItem(pendingKey(id));
          void ask(pending);
        }
      },
      (err: Error) => live && setLoadError(err.message),
    );
    return () => {
      live = false;
    };
  }, [id, ask]);

  async function remove() {
    await call(`tasks/${id}`, { method: "DELETE" });
    announce();
    router.replace("/app");
  }

  if (loadError) return <p className="p-8 text-sm text-destructive">{loadError}</p>;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background/80 px-3 backdrop-blur">
        <SidebarTrigger />
        {task ? <h1 className="truncate text-sm">{task.title}</h1> : <Skeleton className="h-4 w-48" />}
        {task && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Delete this task" disabled={busy !== null}>
                <Trash2 />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this task?</AlertDialogTitle>
                <AlertDialogDescription>The conversation and its pages go. Apps made from it stay in your list.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-6 py-8">
        {!task && (
          <div className="space-y-4">
            <Skeleton className="ml-auto h-9 w-2/3 rounded-2xl" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}
        {task?.items.map((item, i) => {
          if (item.kind === "user")
            return (
              <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2">
                {item.text}
              </p>
            );
          if (item.kind === "reply") {
            const pages = item.urls.flatMap((u) => task.pages.find((p) => p.url === u) ?? []);
            return (
              <section key={i} className="space-y-3">
                <p className="leading-relaxed">{item.text}</p>
                {pages.length > 0 && (
                  <AnimatedGroup preset="blur-slide" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {pages.map((p) => (
                      <SourceCard key={p.url} page={p} state={reads.get(p.url)} />
                    ))}
                  </AnimatedGroup>
                )}
              </section>
            );
          }
          if (item.kind === "ideas") {
            const urls = (task.items.slice(0, i).findLast((x) => x.kind === "reply") as Extract<TaskItem, { kind: "reply" }> | undefined)?.urls ?? task.pages.map((p) => p.url);
            return (
              <section key={i} className="space-y-3">
                <h2 className="text-sm text-muted-foreground">Apps Origami can make from these pages</h2>
                <AnimatedGroup preset="blur-slide" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {item.ideas.map((idea, n) => (
                    <IdeaCard key={idea.title} idea={idea} first={n === 0} disabled={busy !== null} onPick={() => build(idea, urls)} />
                  ))}
                </AnimatedGroup>
              </section>
            );
          }
          if (item.kind === "made")
            return (
              <Link key={i} href={`/app/apps/${item.appId}`} className="flex items-center gap-2 rounded-xl border border-dashed p-3 text-sm hover:bg-muted/50">
                <span className="text-muted-foreground">Made</span> {item.title} <ArrowRight className="ml-auto size-4" />
              </Link>
            );
          return (
            <p key={i} className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {item.text}
            </p>
          );
        })}
        {busy && <AITextLoading texts={[busy]} label={busy} showElapsed className="text-sm" />}
      </main>
      {task && (
        <div className="sticky bottom-0 bg-gradient-to-t from-background via-background to-transparent px-6 pt-6 pb-6">
          <div className="mx-auto max-w-3xl">
            <Composer compact placeholder={task.items.length ? "Ask a follow-up, or say what to change" : "What do you want to do?"} busy={busy} onSend={ask} />
          </div>
        </div>
      )}
    </div>
  );
}
