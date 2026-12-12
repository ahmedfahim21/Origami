import "../../lib/app.css";
import "../../lib/maps";

import { type Idea, siteOf, type TabDoc } from "@burned/core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  PromptComposer,
  SiteIcon,
  type Source,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@burned/core/ui";
import { ExternalLink, Flame, LoaderCircle, MoreVertical, Plus, RotateCw, Sparkles, SquareArrowOutUpRight, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import { fetchIdeas, findPages } from "../../lib/api";
import { highlightFrame, readFrame } from "../../lib/frames";
import { GenTab } from "../../lib/gentab";
import { IdeaCards } from "../../lib/ideas";
import { createApp, getApp, type SavedApp } from "../../lib/store";
import { readFresh, showSource } from "../../lib/tabs";
import { type ChatItem, deleteWorkspace, listWorkspaces, newWorkspace, onAsk, type PageEntry, saveWorkspace, takeAsk, withPages, type Workspace } from "../../lib/workspaces";

const EXAMPLES = ["Compare the Pixel 10 Pro and iPhone 17 Pro", "Plan 3 days in Hampi", "Learn how mRNA vaccines work", "Best robot vacuum under ₹30,000"];
const MAX_DOCS = 12;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const titleFrom = (text: string) => (text.length > 48 ? `${text.slice(0, 47).trimEnd()}…` : text);

type TabKey = `page:${string}` | `app:${string}`;
const pageKey = (url: string): TabKey => `page:${url}`;
const appKey = (id: string): TabKey => `app:${id}`;

interface ReadState {
  status: "reading" | "read" | "failed";
  note: string;
  /** The page refused to be shown inside Burned, so it was read in a hidden tab instead. */
  outside?: boolean;
}

function useWorkspaces() {
  const [list, setList] = useState<Workspace[]>([]);
  useEffect(() => {
    const update = () => void listWorkspaces().then(setList);
    update();
    browser.storage.local.onChanged.addListener(update);
    return () => browser.storage.local.onChanged.removeListener(update);
  }, []);
  return list;
}

function Rail({ list, current, onPick, onNew }: { list: Workspace[]; current: string | null; onPick: (ws: Workspace) => void; onNew: () => void }) {
  return (
    <nav className="flex w-14 shrink-0 flex-col items-center gap-2 py-2" aria-label="Your tasks">
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={onNew} aria-label="New task" className="grid size-10 place-items-center rounded-xl border-2 border-dashed border-brand/50 text-brand transition-colors hover:bg-brand/10">
            <Plus className="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">New task</TooltipContent>
      </Tooltip>
      <div className="my-1 h-px w-6 bg-border" />
      <div className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto">
        {list.map((ws) => (
          <Tooltip key={ws.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onPick(ws)}
                aria-label={ws.title}
                aria-current={ws.id === current ? "page" : undefined}
                className={cn("grid size-10 shrink-0 place-items-center rounded-xl border bg-card text-sm transition-[box-shadow,border-color] hover:border-brand/40", ws.id === current && "border-brand ring-2 ring-brand/30")}
              >
                {ws.pages[0] ? <SiteIcon url={ws.pages[0].url} className="size-5" /> : ws.title.slice(0, 1).toUpperCase()}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{ws.title}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </nav>
  );
}

function LinkCard({ page, state, onOpen }: { page: PageEntry; state?: ReadState; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="group flex w-full gap-3 rounded-xl bg-muted/50 p-3 text-left transition-colors hover:bg-muted">
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <SiteIcon url={page.url} className="size-3.5" />
          <span className="truncate">{siteOf(page.url)}</span>
          {state?.status === "reading" && <LoaderCircle className="size-3 animate-spin" aria-label="Reading" />}
        </span>
        <span className="line-clamp-1 block text-sm text-brand group-hover:underline">{page.title}</span>
        <span className={cn("line-clamp-2 block text-xs", state?.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{state?.status === "failed" ? state.note : page.description ?? page.why}</span>
      </span>
      {page.image && <img src={page.image} alt="" className="size-16 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" />}
    </button>
  );
}

function Chat({
  ws,
  reads,
  busy,
  onAsk,
  onOpenPage,
  onOpenAll,
  onMake,
  onOpenApp,
  onDelete,
}: {
  ws: Workspace;
  reads: Map<string, ReadState>;
  busy: string | null;
  onAsk: (text: string) => void;
  onOpenPage: (url: string) => void;
  onOpenAll: (urls: string[]) => void;
  onMake: (idea: Idea) => void;
  onOpenApp: (id: string) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: Chrome's scrollIntoView now returns a promise, which React would take for a cleanup.
    void end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [ws.items.length, busy]);
  const send = () => {
    if (!draft.trim() || busy) return;
    onAsk(draft.trim());
    setDraft("");
  };
  const pageOf = (url: string) => ws.pages.find((p) => p.url === url)!;
  return (
    <section className="flex w-[400px] shrink-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-xs" aria-label="Conversation">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <Sparkles className="size-4 text-brand" aria-hidden />
        <h1 className="min-w-0 flex-1 truncate text-[0.95rem]">{ws.title}</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label="Task options">
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
              <Trash2 /> Delete task
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{ws.title}”?</AlertDialogTitle>
              <AlertDialogDescription>The conversation and the GenTabs made in it are gone for good.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onDelete}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {ws.items.map((item, n) => (
          <ChatEntry key={n} item={item} pageOf={pageOf} reads={reads} onOpenPage={onOpenPage} onOpenAll={onOpenAll} onMake={onMake} onOpenApp={onOpenApp} disabled={busy !== null} />
        ))}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground animate-in fade-in">
            <LoaderCircle className="size-4 animate-spin text-brand" /> {busy}
          </p>
        )}
        <div ref={end} />
      </div>
      <div className="border-t p-3">
        <PromptComposer
          value={draft}
          maxLength={500}
          rows={2}
          maxAutoGrowPx={160}
          isLoading={busy !== null}
          loadingText={busy ?? ""}
          placeholder="Ask a follow-up…"
          aria-label="Ask a follow-up"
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
    </section>
  );
}

function ChatEntry({
  item,
  pageOf,
  reads,
  onOpenPage,
  onOpenAll,
  onMake,
  onOpenApp,
  disabled,
}: {
  item: ChatItem;
  pageOf: (url: string) => PageEntry;
  reads: Map<string, ReadState>;
  onOpenPage: (url: string) => void;
  onOpenAll: (urls: string[]) => void;
  onMake: (idea: Idea) => void;
  onOpenApp: (id: string) => void;
  disabled: boolean;
}) {
  switch (item.kind) {
    case "user":
      return <p className="ml-10 w-fit max-w-full justify-self-end rounded-2xl rounded-br-md bg-brand/10 px-3.5 py-2 text-sm ml-auto">{item.text}</p>;
    case "reply":
      return (
        <div className="space-y-2.5 animate-in fade-in">
          <p className="text-sm leading-relaxed">{item.text}</p>
          <div className="space-y-1.5">
            {item.urls.map((url) => (
              <LinkCard key={url} page={pageOf(url)} state={reads.get(url)} onOpen={() => onOpenPage(url)} />
            ))}
          </div>
          <Button variant="secondary" className="w-full bg-brand/10 text-brand hover:bg-brand/15" onClick={() => onOpenAll(item.urls)}>
            <SquareArrowOutUpRight /> Open all links
          </Button>
        </div>
      );
    case "ideas":
      return item.ideas.length === 0 ? (
        <p className="text-sm text-muted-foreground">These pages don't give enough to build an app. Try asking differently.</p>
      ) : (
        <div className="space-y-2 animate-in fade-in">
          <p className="text-sm">I can turn these into an app:</p>
          <IdeaCards ideas={item.ideas} onPick={onMake} disabled={disabled} />
        </div>
      );
    case "made":
      return (
        <button type="button" onClick={() => onOpenApp(item.appId)} className="flex w-full items-center gap-2 rounded-xl border border-brand/30 bg-brand/[0.05] px-3 py-2 text-left text-sm hover:border-brand/60">
          <Sparkles className="size-4 shrink-0 text-brand" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
          <span className="text-xs text-muted-foreground">GenTab</span>
        </button>
      );
    case "error":
      return (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {item.text}
        </p>
      );
  }
}

function Home({ onAsk }: { onAsk: (text: string) => void }) {
  const fromTabs = () => {
    // Needs the click itself, so nothing is awaited first.
    browser.windows.getCurrent().then((w) => browser.sidePanel.open({ windowId: w.id! }), (err: unknown) => console.error("Couldn't open the side panel:", err));
  };
  const [draft, setDraft] = useState("");
  const send = (text: string) => text.trim().length >= 3 && onAsk(text.trim());
  return (
    <div className="flex flex-1 items-center justify-center rounded-2xl border bg-card shadow-xs">
      <div className="w-full max-w-xl space-y-8 px-6">
        <div className="flex flex-col items-center gap-3">
          <span className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand to-orange-400 text-brand-foreground shadow-lg shadow-brand/25">
            <Flame className="size-8" aria-hidden />
          </span>
          <h1 className="text-4xl tracking-tight">Burned</h1>
          <p className="text-sm text-muted-foreground">Say what you want to do. Burned finds the pages and turns them into an app.</p>
        </div>
        <PromptComposer
          value={draft}
          maxLength={500}
          rows={2}
          autoFocus
          placeholder="What do you want to do?"
          aria-label="What do you want to do?"
          onChange={(e) => setDraft(e.target.value)}
          onSend={() => send(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              send(draft);
            }
          }}
        />
        <div className="flex flex-wrap justify-center gap-1.5">
          {EXAMPLES.map((e) => (
            <Button key={e} variant="outline" size="sm" className="rounded-full font-normal" onClick={() => send(e)}>
              {e}
            </Button>
          ))}
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Already have the pages open?{" "}
          <button type="button" className="text-brand underline-offset-2 hover:underline" onClick={fromTabs}>
            Make an app from your tabs
          </button>
        </p>
      </div>
    </div>
  );
}

function Workspaces() {
  const list = useWorkspaces();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [open, setOpen] = useState<TabKey[]>([]);
  const [active, setActive] = useState<TabKey | null>(null);
  const [apps, setApps] = useState<Map<string, SavedApp>>(new Map());
  const [reads, setReads] = useState<Map<string, ReadState>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const docs = useRef(new Map<string, TabDoc>());
  const latest = useRef<Workspace | null>(null);

  const commit = useCallback((next: Workspace) => {
    latest.current = next;
    setWs(next);
    saveWorkspace(next).catch((err: unknown) => setNotice(`Couldn't save: ${message(err)}`));
  }, []);
  const setRead = (url: string, state: ReadState) => setReads((m) => new Map(m).set(url, state));

  const openTab = useCallback((key: TabKey, focus = true) => {
    setOpen((o) => (o.includes(key) ? o : [...o, key]));
    if (focus) setActive(key);
  }, []);
  const closeTab = (key: TabKey) => {
    setOpen((o) => {
      const next = o.filter((k) => k !== key);
      if (active === key) setActive(next.at(-1) ?? null);
      return next;
    });
    if (key.startsWith("page:")) frames.current.delete(key.slice(5));
  };

  const loadApp = useCallback(async (id: string) => {
    const app = await getApp(id);
    if (!app) throw new Error("That GenTab was deleted.");
    setApps((m) => new Map(m).set(id, app));
    return app;
  }, []);

  function pick(next: Workspace | null) {
    latest.current = next;
    setWs(next);
    setReads(new Map());
    docs.current.clear();
    frames.current.clear();
    setNotice(null);
    const made = next?.items.flatMap((i) => (i.kind === "made" ? [i.appId] : [])) ?? [];
    setOpen(made.map(appKey));
    setActive(made[0] ? appKey(made[0]) : null);
    for (const id of made) loadApp(id).catch((err: unknown) => setNotice(message(err)));
  }

  /** The frame for a page, once it has rendered. */
  async function frameFor(url: string): Promise<HTMLIFrameElement> {
    for (let n = 0; n < 40; n++) {
      const f = frames.current.get(url);
      if (f) return f;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("The page's tab didn't open.");
  }

  /** Read pages from their frames; a page that won't show inside Burned is read in a hidden tab instead. */
  async function readPages(urls: string[]): Promise<TabDoc[]> {
    const all = latest.current!.pages.map((p) => p.url);
    const out = await Promise.all(
      urls.map(async (url) => {
        const have = docs.current.get(url);
        if (have) return have;
        const docId = `t${all.indexOf(url) + 1}`;
        setRead(url, { status: "reading", note: "" });
        try {
          let doc: TabDoc;
          try {
            const got = await readFrame(await frameFor(url), docId);
            doc = got.doc;
            const ws_ = latest.current!;
            commit({ ...ws_, pages: ws_.pages.map((p) => (p.url === url ? { ...p, image: got.preview.image, description: got.preview.description } : p)) });
            setRead(url, { status: "read", note: "" });
          } catch (framed) {
            console.warn(`Reading ${url} in a hidden tab:`, message(framed));
            doc = await readFresh(url, docId);
            setRead(url, { status: "read", note: "", outside: true });
          }
          docs.current.set(url, doc);
          return doc;
        } catch (err) {
          setRead(url, { status: "failed", note: message(err) });
          return null;
        }
      }),
    );
    return out.filter((d): d is TabDoc => d !== null);
  }

  async function ask(text: string) {
    let next = latest.current ?? newWorkspace(titleFrom(text));
    const earlier = next.items.flatMap((i) => (i.kind === "user" ? [i.text] : []));
    if (!latest.current) pick(next);
    next = { ...next, items: [...next.items, { kind: "user", text }] };
    commit(next);
    try {
      setBusy("Searching the web…");
      const { reply, pages } = await findPages(text, earlier);
      next = withPages(latest.current!, pages);
      next = { ...next, items: [...next.items, { kind: "reply", text: reply, urls: pages.map((p) => p.url) }] };
      commit(next);
      pages.forEach((p, n) => openTab(pageKey(p.url), n === 0));
      setBusy(`Reading ${pages.length} pages…`);
      const fresh = await readPages(pages.map((p) => p.url));
      if (fresh.length === 0) throw new Error("None of the pages could be read.");
      setBusy("Thinking of apps…");
      const context = [...fresh, ...[...docs.current.values()].filter((d) => !fresh.includes(d))].slice(0, MAX_DOCS);
      const ideas = await fetchIdeas(context, text);
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "ideas", ideas }] });
    } catch (err) {
      console.error("Couldn't finish:", err);
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "error", text: message(err) }] });
    } finally {
      setBusy(null);
    }
  }

  async function make(idea: Idea) {
    const current = latest.current!;
    try {
      setBusy("Getting the pages ready…");
      const urls = current.pages.map((p) => p.url).slice(-MAX_DOCS);
      for (const url of urls) if (!docs.current.has(url)) openTab(pageKey(url), false);
      const used = await readPages(urls);
      if (used.length === 0) throw new Error("None of the pages could be read.");
      const goal = [...current.items].reverse().find((i) => i.kind === "user");
      const app = await createApp(idea, used, { goal: goal?.kind === "user" ? goal.text : null });
      setApps((m) => new Map(m).set(app.id, app));
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "made", appId: app.id, title: idea.title }] });
      setOpen((o) => [appKey(app.id), ...o.filter((k) => k !== appKey(app.id))]);
      setActive(appKey(app.id));
    } catch (err) {
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "error", text: message(err) }] });
    } finally {
      setBusy(null);
    }
  }

  /** A value clicked in a GenTab: show its page here, highlighted. */
  const openSource = useCallback(
    async (source: Source) => {
      const key = pageKey(source.url);
      const known = latest.current?.pages.some((p) => p.url === source.url);
      if (!known && latest.current) commit(withPages(latest.current, [{ url: source.url, title: siteOf(source.url), why: "" }]));
      openTab(key);
      if (source.quote === null) return;
      setNotice(null);
      try {
        if (reads.get(source.url)?.outside) {
          if (!(await showSource(source))) setNotice(`Couldn't find “${source.value ?? source.quote}” on ${siteOf(source.url)}.`);
          return;
        }
        if (!(await highlightFrame(await frameFor(source.url), source.quote, source.value))) setNotice(`Couldn't find “${source.value ?? source.quote}” on ${siteOf(source.url)} any more.`);
      } catch (err) {
        setNotice(message(err));
      }
    },
    [commit, openTab, reads],
  );

  // A question sent from the side panel starts a new task here.
  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    const take = () =>
      void takeAsk().then((text) => {
        if (!text) return;
        pick(null);
        latest.current = null;
        void askRef.current(text);
      });
    take();
    return onAsk(take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageTitle = (url: string) => ws?.pages.find((p) => p.url === url)?.title ?? siteOf(url);
  const activeUrl = active?.startsWith("page:") ? active.slice(5) : null;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-screen gap-2 bg-muted/60 p-2 pl-0">
        <Rail list={list} current={ws?.id ?? null} onPick={pick} onNew={() => pick(null)} />
        {!ws ? (
          <Home onAsk={(t) => void ask(t)} />
        ) : (
          <>
            <Chat
              ws={ws}
              reads={reads}
              busy={busy}
              onAsk={(t) => void ask(t)}
              onOpenPage={(url) => openTab(pageKey(url))}
              onOpenAll={(urls) => urls.forEach((u, n) => openTab(pageKey(u), n === 0))}
              onMake={(idea) => void make(idea)}
              onOpenApp={(id) => {
                if (!apps.has(id)) loadApp(id).catch((err: unknown) => setNotice(message(err)));
                openTab(appKey(id));
              }}
              onDelete={() => {
                void deleteWorkspace(ws);
                pick(null);
              }}
            />
            <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card shadow-xs" aria-label="Pages">
              <div role="tablist" className="flex items-center gap-1 overflow-x-auto border-b bg-muted/40 px-2 pt-2">
                {open.map((key) => {
                  const isApp = key.startsWith("app:");
                  const label = isApp ? (apps.get(key.slice(4))?.idea.title ?? "GenTab") : pageTitle(key.slice(5));
                  return (
                    <div
                      key={key}
                      role="tab"
                      aria-selected={active === key}
                      className={cn("group flex max-w-52 min-w-0 shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1.5 text-xs transition-colors", active === key ? "border-border bg-card" : "border-transparent text-muted-foreground hover:bg-card/60")}
                    >
                      <button type="button" className="flex min-w-0 items-center gap-1.5" onClick={() => setActive(key)}>
                        {isApp ? <Sparkles className="size-3.5 shrink-0 text-brand" /> : <SiteIcon url={key.slice(5)} className="size-3.5" />}
                        <span className="truncate">{label}</span>
                        {!isApp && reads.get(key.slice(5))?.status === "reading" && <LoaderCircle className="size-3 shrink-0 animate-spin" />}
                      </button>
                      <button type="button" aria-label={`Close ${label}`} className="rounded-sm p-0.5 opacity-60 hover:bg-muted hover:opacity-100" onClick={() => closeTab(key)}>
                        <X className="size-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
              {activeUrl && (
                <div className="flex items-center gap-2 border-b px-3 py-1.5">
                  <Button size="icon-xs" variant="ghost" aria-label="Reload" onClick={() => frames.current.get(activeUrl)?.setAttribute("src", activeUrl)}>
                    <RotateCw />
                  </Button>
                  <span className="min-w-0 flex-1 truncate rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{activeUrl}</span>
                  <Button size="xs" variant="ghost" onClick={() => void browser.tabs.create({ url: activeUrl, active: true })}>
                    <ExternalLink /> Open in tab
                  </Button>
                </div>
              )}
              {notice && (
                <p role="alert" className="flex items-center gap-2 border-b bg-destructive/5 px-3 py-1.5 text-xs text-destructive">
                  <span className="flex-1">{notice}</span>
                  <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={() => setNotice(null)}>
                    <X />
                  </Button>
                </p>
              )}
              <div className="relative min-h-0 flex-1">
                {open.length === 0 && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Pages and GenTabs open here.</p>}
                {open.map((key) => {
                  const shown = key === active;
                  if (key.startsWith("app:")) {
                    const app = apps.get(key.slice(4));
                    return (
                      <div key={key} role="tabpanel" hidden={!shown} className="absolute inset-0 overflow-y-auto bg-background">
                        {app ? <GenTab first={app} openSource={(s) => void openSource(s)} /> : <LoaderCircle className="m-10 size-5 animate-spin text-muted-foreground" />}
                      </div>
                    );
                  }
                  const url = key.slice(5);
                  const outside = reads.get(url)?.outside;
                  return (
                    <div key={key} role="tabpanel" hidden={!shown} className="absolute inset-0">
                      {outside && (
                        <p className="absolute inset-x-0 top-0 z-10 bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                          This site won't show inside Burned. It was read in the background; <button type="button" className="underline" onClick={() => void browser.tabs.create({ url, active: true })}>open it in a tab</button>.
                        </p>
                      )}
                      <iframe
                        ref={(el) => {
                          if (el) frames.current.set(url, el);
                        }}
                        src={url}
                        title={pageTitle(url)}
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="size-full bg-white"
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </TooltipProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Workspaces />);
