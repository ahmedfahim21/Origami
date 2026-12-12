import "../../lib/app.css";
import "../../lib/maps";

import { type Idea, siteOf, type TabDoc } from "@origami/core";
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmberGlow,
  OrigamiMark,
  PromptComposer,
  SiteIcon,
  Skeleton,
  type Source,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@origami/core/ui";
import { BookOpen, ChevronDown, ExternalLink, LayoutPanelLeft, ListChecks, LoaderCircle, PanelRight, Plus, RotateCw, Scale, Sparkles, Trash2, UserRound, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ConnectBanner } from "../../lib/account";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import { ABOUT_MAX, getAbout, setAbout } from "../../lib/about";
import { fetchIdeas, findPages } from "../../lib/api";
import { highlightFrame, readFrame } from "../../lib/frames";
import { GenTab } from "../../lib/gentab";
import { createApp, getApp, type SavedApp } from "../../lib/store";
import { readFresh, showSource } from "../../lib/tabs";
import { type ChatItem, deleteWorkspace, listWorkspaces, newWorkspace, onAsk, type PageEntry, saveWorkspace, takeAsk, withPages, type Workspace } from "../../lib/workspaces";

const EXAMPLES = ["Compare the Pixel 10 Pro and iPhone 17 Pro", "Plan 3 days in Hampi", "A week of high-protein vegetarian dinners", "Learn how mRNA vaccines work"];
const MAX_DOCS = 12;
/** Critically damped: the sheet settles without bouncing (Apple's default for UI that wasn't flicked). */
const SHEET_SPRING = { type: "spring", bounce: 0, duration: 0.38 } as const;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const titleFrom = (text: string) => (text.length > 48 ? `${text.slice(0, 47).trimEnd()}…` : text);
const KIND_ICON = { decide: Scale, plan: ListChecks, learn: BookOpen } as const;
const KIND_WORD = { decide: "Decide", plan: "Plan", learn: "Learn" } as const;

type View = "thread" | `app:${string}`;

interface ReadState {
  status: "reading" | "read" | "failed";
  note: string;
  /** The page refused to be shown inside Origami, so it was read in a hidden tab instead. */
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

/** What Origami should keep in mind about you: shapes which apps are suggested and how they're laid out. Kept only in this browser. */
function AboutYou() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  useEffect(() => {
    void getAbout().then(setSaved);
  }, []);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setDraft(saved);
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label="About you" aria-pressed={saved !== ""} onClick={() => setOpen(true)} className={cn(saved && "text-brand")}>
            <UserRound />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{saved ? "What Origami knows about you" : "Tell Origami about you"}</TooltipContent>
      </Tooltip>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const text = (draft ?? "").trim().slice(0, ABOUT_MAX);
            void setAbout(text).then(() => {
              setSaved(text);
              setOpen(false);
            });
          }}
        >
          <div className="space-y-1.5">
            <DialogTitle>About you</DialogTitle>
            <DialogDescription>Anything Origami should keep in mind when it suggests and builds apps. It stays in this browser and is sent only with your requests.</DialogDescription>
          </div>
          <Textarea
            autoFocus
            rows={4}
            maxLength={ABOUT_MAX}
            value={draft ?? ""}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Vegetarian. Based in Bengaluru, no car. I care more about battery life than price."
            aria-label="About you"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              {(draft ?? "").length} / {ABOUT_MAX}
            </span>
            <span className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={(draft ?? "").trim() === saved}>
                Save
              </Button>
            </span>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Which task you're in, and every other one: the answer to "where am I?". */
function TaskSwitcher({ list, current, onPick, onNew, onDelete }: { list: Workspace[]; current: Workspace | null; onPick: (ws: Workspace) => void; onNew: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" data-press="" className="flex max-w-[22rem] min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-sm hover:bg-muted aria-expanded:bg-muted">
          <span className="truncate">{current?.title ?? "New task"}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuItem onSelect={onNew}>
          <Plus /> New task
        </DropdownMenuItem>
        {list.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Your tasks</DropdownMenuLabel>
            <div className="max-h-80 overflow-y-auto">
              {list.map((ws) => (
                <DropdownMenuItem key={ws.id} onSelect={() => onPick(ws)} className={cn(ws.id === current?.id && "bg-muted")}>
                  {ws.pages[0] ? <SiteIcon url={ws.pages[0].url} /> : <Sparkles className="text-brand" />}
                  <span className="truncate">{ws.title}</span>
                </DropdownMenuItem>
              ))}
            </div>
          </>
        )}
        {current && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 /> Delete this task
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Composer({ placeholder, busy, onSend, autoFocus, rows = 1, compact = false }: { placeholder: string; busy: string | null; onSend: (text: string) => void; autoFocus?: boolean; rows?: number; compact?: boolean }) {
  const [draft, setDraft] = useState("");
  const send = () => {
    const text = draft.trim();
    if (text.length < 3 || busy) return;
    onSend(text);
    setDraft("");
  };
  return (
    <PromptComposer
      compact={compact}
      value={busy ? "" : draft}
      maxLength={500}
      rows={rows}
      maxAutoGrowPx={160}
      autoFocus={autoFocus}
      isLoading={busy !== null}
      loadingText={busy ?? ""}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onSend={send}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          send();
        }
      }}
    />
  );
}

function Home({ onAsk }: { onAsk: (text: string) => void }) {
  const fromTabs = () => {
    // Needs the click itself, so nothing is awaited first.
    browser.windows.getCurrent().then((w) => browser.sidePanel.open({ windowId: w.id! }), (err: unknown) => console.error("Couldn't open the side panel:", err));
  };
  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden px-6 py-16">
      <EmberGlow className="absolute inset-x-0 top-0 h-[60%] opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)] dark:opacity-25" />
      <div className="relative w-full max-w-2xl space-y-8">
        <div className="space-y-3 text-center">
          <h1 className="text-4xl text-balance sm:text-5xl sm:tracking-[-0.03em]">What do you want to get done?</h1>
          <p className="text-muted-foreground">Origami reads the web for you and turns what it finds into an app you can use, with every fact linked to its page.</p>
        </div>
        <Composer placeholder="Compare, plan or learn anything…" busy={null} onSend={onAsk} autoFocus rows={2} />
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} type="button" data-press="" onClick={() => onAsk(e)} className="rounded-full bg-card/70 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur surface-inset hover:text-foreground">
              {e}
            </button>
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

/** A found page as a card: its own picture and summary, so you can judge it before opening it. */
function SourceCard({ page, state, onOpen }: { page: PageEntry; state?: ReadState; onOpen: () => void }) {
  return (
    <button type="button" data-press="" onClick={onOpen} className="group flex min-w-0 flex-col overflow-hidden rounded-xl text-left surface hover:shadow-md">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
        {page.image ? (
          <img src={page.image} alt="" referrerPolicy="no-referrer" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
        ) : (
          <div className="grid size-full place-items-center">
            <SiteIcon url={page.url} className="size-6 opacity-60" />
          </div>
        )}
        {state?.status === "reading" && (
          <span className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[0.7rem] backdrop-blur">
            <LoaderCircle className="size-3 animate-spin" /> Reading
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <SiteIcon url={page.url} className="size-3.5" />
          <span className="truncate">{siteOf(page.url)}</span>
        </span>
        <span className="line-clamp-2 text-sm leading-snug group-hover:text-brand">{page.title}</span>
        <span className={cn("line-clamp-2 text-xs leading-relaxed", state?.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
          {state?.status === "failed" ? state.note : (page.description ?? page.why)}
        </span>
      </div>
    </button>
  );
}

function IdeaCard({ idea, first, disabled, onPick }: { idea: Idea; first: boolean; disabled: boolean; onPick: () => void }) {
  const Icon = KIND_ICON[idea.kind];
  return (
    <button
      type="button"
      data-press=""
      disabled={disabled}
      onClick={onPick}
      className={cn(
        "group flex flex-col gap-2 rounded-xl p-4 text-left surface hover:shadow-md disabled:pointer-events-none disabled:opacity-60",
        first && "ring-1 ring-brand/40",
      )}
    >
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className={cn("grid size-6 place-items-center rounded-md", first ? "bg-brand text-brand-foreground" : "bg-muted")}>
          <Icon className="size-3.5" aria-hidden />
        </span>
        {KIND_WORD[idea.kind]}
        {first && <span className="ml-auto text-brand">Best fit</span>}
      </span>
      <span className="text-[0.95rem] leading-snug">{idea.title}</span>
      <span className="text-sm leading-relaxed text-muted-foreground">{idea.pitch}</span>
    </button>
  );
}

/** The thread: each question as a headline, what was found, and what it can become. */
function Thread({
  ws,
  reads,
  busy,
  apps,
  onOpenPage,
  onMake,
  onOpenApp,
}: {
  ws: Workspace;
  reads: Map<string, ReadState>;
  busy: string | null;
  apps: Map<string, SavedApp>;
  onOpenPage: (url: string) => void;
  onMake: (idea: Idea) => void;
  onOpenApp: (id: string) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: Chrome's scrollIntoView now returns a promise, which React would take for a cleanup.
    void end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [ws.items.length, busy]);
  const pageOf = (url: string) => ws.pages.find((p) => p.url === url);
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-6 pt-10 pb-40">
      {ws.items.map((item, n) => (
        <div key={n} className="animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out">
          {item.kind === "user" && <h2 className={cn("text-3xl text-balance", n > 0 && "border-t pt-10")}>{item.text}</h2>}
          {item.kind === "reply" && (
            <div className="space-y-4">
              <p className="max-w-2xl text-[1.05rem] leading-relaxed text-foreground/85">{item.text}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {item.urls.flatMap((url) => {
                  const page = pageOf(url);
                  return page ? [<SourceCard key={url} page={page} state={reads.get(url)} onOpen={() => onOpenPage(url)} />] : [];
                })}
              </div>
            </div>
          )}
          {item.kind === "ideas" &&
            (item.ideas.length === 0 ? (
              <p className="text-sm text-muted-foreground">These pages don't give enough to build an app. Try asking a different way.</p>
            ) : (
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Sparkles className="size-4 text-brand" aria-hidden /> Make it into an app
                </p>
                <div className="grid gap-3 md:grid-cols-3">
                  {item.ideas.map((idea, m) => (
                    <IdeaCard key={idea.title} idea={idea} first={m === 0} disabled={busy !== null} onPick={() => onMake(idea)} />
                  ))}
                </div>
              </div>
            ))}
          {item.kind === "made" && (
            <button type="button" data-press="" onClick={() => onOpenApp(item.appId)} className="group flex w-full items-center gap-4 overflow-hidden rounded-2xl p-2 pr-5 text-left surface hover:shadow-md">
              <span className="relative grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-xl">
                <EmberGlow className="absolute inset-0" />
                <Sparkles className="relative size-5 text-white drop-shadow" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted-foreground">{apps.get(item.appId)?.built ? "Your app is ready" : "Building your app"}</span>
                <span className="block truncate text-[1.05rem]">{item.title}</span>
              </span>
              <span className="text-sm text-brand transition-transform duration-200 ease-out group-hover:translate-x-0.5">Open →</span>
            </button>
          )}
          {item.kind === "error" && (
            <p role="alert" className="rounded-xl bg-destructive/5 px-4 py-3 text-sm text-destructive ring-1 ring-destructive/20">
              {item.text}
            </p>
          )}
        </div>
      ))}
      {busy && (
        <div className="space-y-3 animate-in fade-in" aria-live="polite">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin text-brand" /> {busy}
          </p>
          {busy.startsWith("Searching") && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[0, 1, 2].map((n) => (
                <Skeleton key={n} className="aspect-[4/3] rounded-xl" style={{ opacity: 1 - n * 0.25 }} />
              ))}
            </div>
          )}
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

/** Everything in the task at a glance: its apps, then its pages. */
function Shelf({ ws, apps, reads, view, sheetUrl, onOpenApp, onOpenPage }: { ws: Workspace; apps: Map<string, SavedApp>; reads: Map<string, ReadState>; view: View; sheetUrl: string | null; onOpenApp: (id: string) => void; onOpenPage: (url: string) => void }) {
  const made = ws.items.flatMap((i) => (i.kind === "made" ? [i] : []));
  return (
    <aside className="flex w-72 shrink-0 flex-col gap-5 overflow-y-auto border-l bg-muted/30 p-4" aria-label="In this task">
      {made.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="px-2 text-xs text-muted-foreground">Apps</h3>
          {made.map((m) => (
            <button key={m.appId} type="button" data-press="" onClick={() => onOpenApp(m.appId)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-background", view === `app:${m.appId}` && "bg-background surface-inset")}>
              <Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden />
              <span className="truncate">{m.title}</span>
              {!apps.get(m.appId)?.built && <LoaderCircle className="ml-auto size-3 shrink-0 animate-spin text-muted-foreground" />}
            </button>
          ))}
        </section>
      )}
      <section className="space-y-1.5">
        <h3 className="px-2 text-xs text-muted-foreground">Pages · {ws.pages.length}</h3>
        {ws.pages.map((p) => {
          const r = reads.get(p.url);
          return (
            <button key={p.url} type="button" data-press="" onClick={() => onOpenPage(p.url)} className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-background", sheetUrl === p.url && "bg-background surface-inset")}>
              <SiteIcon url={p.url} className="mt-0.5 size-3.5" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm leading-snug">{p.title}</span>
                <span className={cn("block text-xs", r?.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{r?.status === "failed" ? "Couldn't read" : r?.status === "reading" ? "Reading…" : siteOf(p.url)}</span>
              </span>
            </button>
          );
        })}
      </section>
    </aside>
  );
}

function Workspaces() {
  const list = useWorkspaces();
  const reduce = useReducedMotion();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [view, setView] = useState<View>("thread");
  const [apps, setApps] = useState<Map<string, SavedApp>>(new Map());
  const [reads, setReads] = useState<Map<string, ReadState>>(new Map());
  const [framed, setFramed] = useState<string[]>([]);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  // On a narrow window the shelf would squeeze the app; it starts closed there and opens from the bar.
  const [shelf, setShelf] = useState(() => innerWidth >= 1024);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const docs = useRef(new Map<string, TabDoc>());
  const latest = useRef<Workspace | null>(null);

  const commit = useCallback((next: Workspace) => {
    latest.current = next;
    setWs(next);
    saveWorkspace(next).catch((err: unknown) => setNotice(`Couldn't save: ${message(err)}`));
  }, []);
  const setRead = (url: string, state: ReadState) => setReads((m) => new Map(m).set(url, state));
  const mount = useCallback((urls: string[]) => setFramed((f) => [...f, ...urls.filter((u) => !f.includes(u))]), []);

  const loadApp = useCallback(async (id: string) => {
    const app = await getApp(id);
    if (!app) throw new Error("That app was deleted.");
    setApps((m) => new Map(m).set(id, app));
    return app;
  }, []);

  function pick(next: Workspace | null) {
    latest.current = next;
    setWs(next);
    setReads(new Map());
    setFramed([]);
    setSheetUrl(null);
    docs.current.clear();
    frames.current.clear();
    setNotice(null);
    const made = next?.items.flatMap((i) => (i.kind === "made" ? [i.appId] : [])) ?? [];
    setView(made[0] ? `app:${made.at(-1)}` : "thread");
    for (const id of made) loadApp(id).catch((err: unknown) => setNotice(message(err)));
  }

  /** The frame for a page, once it has rendered. */
  async function frameFor(url: string): Promise<HTMLIFrameElement> {
    mount([url]);
    for (let n = 0; n < 60; n++) {
      const f = frames.current.get(url);
      if (f) return f;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("The page didn't open.");
  }

  /** Read pages in Origami's own frames; a page that won't be shown inside Origami is read in a hidden tab instead. */
  async function readPages(urls: string[]): Promise<TabDoc[]> {
    const all = latest.current!.pages.map((p) => p.url);
    mount(urls);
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
            const now = latest.current!;
            commit({ ...now, pages: now.pages.map((p) => (p.url === url ? { ...p, image: got.preview.image, description: got.preview.description } : p)) });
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
    setView("thread");
    next = { ...next, items: [...next.items, { kind: "user", text }] };
    commit(next);
    try {
      setBusy("Searching the web…");
      const { reply, pages } = await findPages(text, earlier);
      next = withPages(latest.current!, pages);
      next = { ...next, items: [...next.items, { kind: "reply", text: reply, urls: pages.map((p) => p.url) }] };
      commit(next);
      setBusy(`Reading ${pages.length} pages…`);
      const fresh = await readPages(pages.map((p) => p.url));
      if (fresh.length === 0) throw new Error("None of the pages could be read.");
      setBusy("Thinking about what to make…");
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
      const used = await readPages(current.pages.map((p) => p.url).slice(-MAX_DOCS));
      if (used.length === 0) throw new Error("None of the pages could be read.");
      const goal = [...current.items].reverse().find((i) => i.kind === "user");
      const app = await createApp(idea, used, { goal: goal?.kind === "user" ? goal.text : null });
      setApps((m) => new Map(m).set(app.id, app));
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "made", appId: app.id, title: idea.title }] });
      setView(`app:${app.id}`);
    } catch (err) {
      commit({ ...latest.current!, items: [...latest.current!.items, { kind: "error", text: message(err) }] });
    } finally {
      setBusy(null);
    }
  }

  const openPage = useCallback(
    (url: string) => {
      mount([url]);
      setSheetUrl(url);
    },
    [mount],
  );

  /** A value clicked in an app: its page slides in, with the value highlighted. */
  const openSource = useCallback(
    async (source: Source) => {
      if (latest.current && !latest.current.pages.some((p) => p.url === source.url)) commit(withPages(latest.current, [{ url: source.url, title: siteOf(source.url), why: "" }]));
      openPage(source.url);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, openPage, reads],
  );

  // Apps save themselves as they build and change; keep the shelf and thread in step.
  useEffect(() => {
    const onChange = (changes: Record<string, { newValue?: unknown }>) => {
      const saved = Object.entries(changes).flatMap(([k, c]) => (k.startsWith("app:") && c.newValue ? [c.newValue as SavedApp] : []));
      if (saved.length) setApps((m) => new Map([...m, ...saved.filter((a) => m.has(a.id)).map((a) => [a.id, a] as const)]));
    };
    browser.storage.local.onChanged.addListener(onChange);
    return () => browser.storage.local.onChanged.removeListener(onChange);
  }, []);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sheetUrl) setSheetUrl(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [sheetUrl]);

  const made = ws?.items.flatMap((i) => (i.kind === "made" ? [i] : [])) ?? [];
  const appId = view.startsWith("app:") ? view.slice(4) : null;
  const sheetPage = sheetUrl ? ws?.pages.find((p) => p.url === sheetUrl) : undefined;
  document.title = ws ? `${ws.title} · Origami` : "Origami";

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-screen flex-col bg-background">
        <ConnectBanner className="m-3 mb-0" />
        <header className="z-30 flex h-12 shrink-0 items-center gap-2 px-3 glass scroll-edge">
          <button type="button" aria-label="Origami home" data-press="" className="rounded-[9px]" onClick={() => pick(null)}>
            <OrigamiMark className="transition-transform duration-500 ease-out hover:rotate-90" />
          </button>
          <TaskSwitcher list={list} current={ws} onPick={pick} onNew={() => pick(null)} onDelete={() => setConfirming(true)} />
          {ws && (
            <nav className="mx-auto flex min-w-0 items-center gap-0.5 rounded-xl bg-muted/70 p-0.5" aria-label="Views">
              {[{ key: "thread" as View, label: "Thread", icon: LayoutPanelLeft }, ...made.map((m) => ({ key: `app:${m.appId}` as View, label: m.title, icon: Sparkles }))].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-current={view === key ? "page" : undefined}
                  onClick={() => {
                    if (key.startsWith("app:") && !apps.has(key.slice(4))) loadApp(key.slice(4)).catch((err: unknown) => setNotice(message(err)));
                    setView(key);
                  }}
                  className="relative flex max-w-56 min-w-0 items-center gap-1.5 rounded-[10px] px-3 py-1 text-sm text-muted-foreground transition-colors aria-[current=page]:text-foreground"
                >
                  {view === key && <motion.span layoutId="view-pill" transition={reduce ? { duration: 0 } : SHEET_SPRING} className="absolute inset-0 rounded-[10px] bg-background shadow-xs" />}
                  <Icon className={cn("relative size-3.5 shrink-0", key !== "thread" && "text-brand")} aria-hidden />
                  <span className="relative truncate">{label}</span>
                </button>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <AboutYou />
            {ws && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label={shelf ? "Hide pages" : "Show pages"} aria-pressed={shelf} onClick={() => setShelf((s) => !s)}>
                    <PanelRight />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{shelf ? "Hide pages" : "Show pages"}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </header>

        {/* Clips the reading sheet, which waits just off the right edge while it's closed. clip, not hidden: a hidden box still scrolls to show whatever gets focus in the sheet. */}
        <div className="relative flex min-h-0 flex-1 overflow-clip">
          <main className="relative min-w-0 flex-1 overflow-y-auto">
            {notice && (
              <p role="alert" className="sticky top-0 z-20 flex items-center gap-2 bg-destructive/5 px-4 py-2 text-sm text-destructive glass">
                <span className="flex-1">{notice}</span>
                <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={() => setNotice(null)}>
                  <X />
                </Button>
              </p>
            )}
            {!ws ? (
              <Home onAsk={(t) => void ask(t)} />
            ) : appId ? (
              apps.get(appId) ? (
                <GenTab key={appId} first={apps.get(appId)!} openSource={(s) => void openSource(s)} />
              ) : (
                <div className="mx-auto max-w-5xl space-y-4 px-6 pt-10">
                  <Skeleton className="h-9 w-2/5" />
                  <Skeleton className="h-64 rounded-2xl" />
                </div>
              )
            ) : (
              <Thread ws={ws} reads={reads} busy={busy} apps={apps} onOpenPage={openPage} onMake={(idea) => void make(idea)} onOpenApp={(id) => setView(`app:${id}`)} />
            )}
          </main>

          {ws && view === "thread" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-background via-background/80 to-transparent px-6 pt-12 pb-5" style={{ right: shelf ? "18rem" : 0 }}>
              <div className="pointer-events-auto mx-auto max-w-2xl">
                <Composer compact placeholder="Ask a follow-up, or search for more…" busy={busy} onSend={(t) => void ask(t)} />
              </div>
            </div>
          )}

          {ws && shelf && <Shelf ws={ws} apps={apps} reads={reads} view={view} sheetUrl={sheetUrl} onOpenApp={(id) => setView(`app:${id}`)} onOpenPage={openPage} />}

          {/* The reading sheet. Its frames stay mounted while it's away so pages can be read and highlighted. */}
          <motion.section
            aria-label="Page"
            aria-hidden={!sheetUrl}
            inert={!sheetUrl}
            initial={false}
            animate={{ x: sheetUrl ? 0 : "104%" }}
            transition={reduce ? { duration: 0 } : SHEET_SPRING}
            className="absolute inset-y-2 right-2 z-20 flex w-[min(820px,calc(100%-1rem))] flex-col overflow-hidden rounded-2xl surface shadow-2xl lg:w-[min(820px,62%)]"
          >
            <div className="flex items-center gap-2 border-b px-3 py-2">
              {sheetUrl && <SiteIcon url={sheetUrl} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{sheetPage?.title ?? (sheetUrl ? siteOf(sheetUrl) : "")}</span>
                <span className="block truncate text-xs text-muted-foreground">{sheetUrl}</span>
              </span>
              <Button size="icon-sm" variant="ghost" aria-label="Reload" onClick={() => sheetUrl && frames.current.get(sheetUrl)?.setAttribute("src", sheetUrl)}>
                <RotateCw />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => sheetUrl && void browser.tabs.create({ url: sheetUrl, active: true })}>
                <ExternalLink /> Open in tab
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Close page" onClick={() => setSheetUrl(null)}>
                <X />
              </Button>
            </div>
            <div className="relative min-h-0 flex-1 bg-white">
              {framed.map((url) => (
                <div key={url} className="absolute inset-0" hidden={url !== sheetUrl}>
                  {reads.get(url)?.outside && (
                    <p className="absolute inset-x-0 top-0 z-10 bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                      This site won't show inside Origami, so it was read in the background.{" "}
                      <button type="button" className="underline" onClick={() => void browser.tabs.create({ url, active: true })}>
                        Open it in a tab
                      </button>
                    </p>
                  )}
                  <iframe
                    ref={(el) => {
                      if (el) frames.current.set(url, el);
                    }}
                    src={url}
                    title={ws?.pages.find((p) => p.url === url)?.title ?? siteOf(url)}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="size-full"
                  />
                </div>
              ))}
            </div>
          </motion.section>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{ws?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>The thread and the apps made in it are gone for good.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (ws) void deleteWorkspace(ws);
                pick(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Workspaces />);
