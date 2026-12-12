import "../../lib/app.css";

import { type FoundPage, type Idea, siteOf, type TabDoc, type Turn } from "@burned/core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Checkbox,
  cn,
  Input,
  Kbd,
  PromptComposer,
  SiteIcon,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@burned/core/ui";
import { ArrowUp, Check, Flame, Globe, LoaderCircle, PanelsTopLeft, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import { Thread } from "../../lib/answer";
import { ask, fetchIdeas, findPages } from "../../lib/api";
import { IdeaCards } from "../../lib/ideas";
import { quoteOf } from "../../lib/mark";
import { chatKey, type HandedChat } from "../../lib/messages";
import { openFirstInGroup, openInGroup } from "../../lib/search";
import { appPath, createApp, deleteApp, listApps, type SavedApp } from "../../lib/store";
import { listTabs, type OpenTab, readTab, showSource } from "../../lib/tabs";

const MAX_TABS = 12;
const EXAMPLES = ["Compare the Pixel 10 Pro and iPhone 17 Pro", "Plan 3 days in Hampi", "Learn how mRNA vaccines work", "Best robot vacuum under ₹30,000"];
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

interface PageRow {
  tabId: number;
  page: FoundPage;
  status: "reading" | "read" | "failed";
  note: string;
}

type Run =
  | { at: "idle" }
  | { at: "searching"; goal: string }
  | { at: "reading" | "thinking"; goal: string; rows: PageRow[]; groupId: number | null }
  | { at: "ideas"; goal: string; rows: PageRow[]; groupId: number | null; ideas: Idea[]; docs: TabDoc[] }
  | { at: "failed"; goal: string; rows: PageRow[]; error: string };

function useApps(): SavedApp[] | null {
  const [apps, setApps] = useState<SavedApp[] | null>(null);
  useEffect(() => {
    const update = () => void listApps().then(setApps);
    update();
    browser.storage.local.onChanged.addListener(update);
    return () => browser.storage.local.onChanged.removeListener(update);
  }, []);
  return apps;
}

/** The window's tabs, kept current. */
function useTabs(): OpenTab[] | null {
  const [tabs, setTabs] = useState<OpenTab[] | null>(null);
  useEffect(() => {
    const update = () => void listTabs().then(setTabs);
    update();
    const events = [browser.tabs.onCreated, browser.tabs.onRemoved, browser.tabs.onUpdated, browser.tabs.onMoved, browser.tabs.onActivated];
    for (const e of events) e.addListener(update);
    return () => {
      for (const e of events) e.removeListener(update);
    };
  }, []);
  return tabs;
}

async function make(idea: Idea, docs: TabDoc[], goal: string | null, groupId: number | null) {
  const app = await createApp(idea, docs, { goal, groupId });
  await openFirstInGroup(appPath(app.id), groupId);
}

/** Read pages, reporting each as it finishes. A page that fails is left out. */
async function readAll(rows: PageRow[], onRow: (rows: PageRow[]) => void): Promise<TabDoc[]> {
  const now = [...rows];
  const docs = await Promise.all(
    rows.map(async (row, n) => {
      try {
        const doc = await readTab(row.tabId, `t${n + 1}`);
        now[n] = { ...row, status: "read", note: "" };
        return doc;
      } catch (err) {
        now[n] = { ...row, status: "failed", note: message(err) };
        return null;
      } finally {
        onRow([...now]);
      }
    }),
  );
  return docs.filter((d): d is TabDoc => d !== null);
}

function Rows({ rows }: { rows: PageRow[] }) {
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={r.tabId} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm animate-in fade-in">
          <span className="mt-0.5 grid size-4 shrink-0 place-items-center">
            {r.status === "reading" ? <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" /> : r.status === "read" ? <Check className="size-3.5 text-good" /> : <X className="size-3.5 text-destructive" />}
          </span>
          <SiteIcon url={r.page.url} className="mt-0.5" />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{r.page.title}</span>
            <span className={cn("block truncate text-xs", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{r.status === "failed" ? r.note : `${siteOf(r.page.url)} · ${r.page.why}`}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Search() {
  const [goal, setGoal] = useState("");
  const [run, setRun] = useState<Run>({ at: "idle" });
  const busy = run.at === "searching" || run.at === "reading" || run.at === "thinking";

  async function go(text: string) {
    const g = text.trim();
    if (g.length < 3 || busy) return;
    setGoal(g);
    setRun({ at: "searching", goal: g });
    let rows: PageRow[] = [];
    try {
      const pages = await findPages(g);
      const windowId = (await browser.windows.getCurrent()).id;
      const { groupId, opened } = await openInGroup(pages, g, windowId);
      rows = opened.map((o) => ({ ...o, status: "reading", note: "" }));
      setRun({ at: "reading", goal: g, rows, groupId });
      const docs = await readAll(rows, (r) => {
        rows = r;
        setRun({ at: "reading", goal: g, rows: r, groupId });
      });
      if (docs.length === 0) throw new Error("None of the pages could be read.");
      setRun({ at: "thinking", goal: g, rows, groupId });
      const ideas = await fetchIdeas(docs, g);
      setRun({ at: "ideas", goal: g, rows, groupId, ideas, docs });
    } catch (err) {
      console.error("Search failed:", err);
      setRun({ at: "failed", goal: g, rows, error: message(err) });
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <PromptComposer
          value={goal}
          maxLength={500}
          rows={2}
          autoFocus
          isLoading={busy}
          loadingText={run.at === "searching" ? "Searching the web…" : run.at === "reading" ? "Reading the pages…" : "Thinking of apps…"}
          placeholder="What do you want to do?"
          aria-label="What do you want to do?"
          onChange={(e) => setGoal(e.target.value)}
          onSend={() => void go(goal)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              void go(goal);
            }
          }}
        />
        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <Globe className="size-3.5" aria-hidden /> Searches the web and opens the best pages in a tab group
        </p>
      </div>

      {run.at === "idle" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Try</p>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((e) => (
              <Button key={e} variant="outline" size="sm" className="h-auto rounded-full py-1 font-normal whitespace-normal" onClick={() => void go(e)}>
                {e}
              </Button>
            ))}
          </div>
        </div>
      )}

      {run.at === "searching" && (
        <Stage label="Searching the web">
          <div className="space-y-2 px-2">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-9" style={{ opacity: 1 - n * 0.2 }} />
            ))}
          </div>
        </Stage>
      )}

      {run.at !== "idle" && run.at !== "searching" && run.rows.length > 0 && (
        <Stage label={run.at === "reading" ? "Reading the pages" : `Read ${run.rows.filter((r) => r.status === "read").length} pages`} done={run.at !== "reading"}>
          <Rows rows={run.rows} />
        </Stage>
      )}

      {run.at === "thinking" && (
        <Stage label="Thinking of apps">
          <div className="space-y-2">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-20 rounded-xl opacity-60" />
          </div>
        </Stage>
      )}

      {run.at === "ideas" &&
        (run.ideas.length === 0 ? (
          <p className="text-sm text-muted-foreground">These pages didn't give enough to build an app. Try saying it differently.</p>
        ) : (
          <Stage label="Make a GenTab" done>
            <IdeaCards ideas={run.ideas} onPick={(idea) => void make(idea, run.docs, run.goal, run.groupId).then(() => setRun({ at: "idle" }), (err: unknown) => setRun({ ...run, at: "failed", error: message(err) }))} />
          </Stage>
        ))}

      {run.at === "failed" && (
        <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p className="text-destructive">{run.error}</p>
          <Button size="sm" variant="outline" onClick={() => void go(run.goal)}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}

function Stage({ label, done, children }: { label: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="space-y-2 animate-in fade-in">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {done ? <Check className="size-3.5 text-good" /> : <LoaderCircle className="size-3.5 animate-spin" />}
        {label}
      </p>
      {children}
    </section>
  );
}

function FromTabs() {
  const tabs = useTabs();
  const [picked, setPicked] = useState<number[]>([]);
  const [goal, setGoal] = useState("");
  const [run, setRun] = useState<Run>({ at: "idle" });
  const busy = run.at === "reading" || run.at === "thinking";
  const chosen = (tabs ?? []).filter((t) => picked.includes(t.id));
  const full = chosen.length >= MAX_TABS;
  const allPicked = tabs !== null && tabs.length > 0 && chosen.length === Math.min(tabs.length, MAX_TABS);
  const reset = () => setRun({ at: "idle" });

  async function think() {
    let rows: PageRow[] = chosen.map((t) => ({ tabId: t.id, page: { url: t.url, title: t.title, why: "" }, status: "reading", note: "" }));
    setRun({ at: "reading", goal, rows, groupId: null });
    try {
      const docs = await readAll(rows, (r) => {
        rows = r;
        setRun({ at: "reading", goal, rows: r, groupId: null });
      });
      if (docs.length === 0) throw new Error("None of these tabs could be read.");
      setRun({ at: "thinking", goal, rows, groupId: null });
      setRun({ at: "ideas", goal, rows, groupId: null, ideas: await fetchIdeas(docs, goal.trim() || undefined), docs });
    } catch (err) {
      setRun({ at: "failed", goal, rows, error: message(err) });
    }
  }

  const failed = run.at !== "idle" && run.at !== "searching" ? new Map(run.rows.filter((r) => r.status === "failed").map((r) => [r.tabId, r.note])) : new Map<number, string>();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {chosen.length} of {tabs?.length ?? 0} tabs{full && ", the most allowed"}
        </p>
        {tabs !== null && tabs.length > 0 && (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setPicked(allPicked ? [] : tabs.slice(0, MAX_TABS).map((t) => t.id));
              reset();
            }}
          >
            {allPicked ? "Clear" : "Select all"}
          </Button>
        )}
      </div>
      {tabs?.length === 0 && <p className="text-sm text-muted-foreground">Open a few websites, then come back here.</p>}
      <ul className="max-h-72 space-y-0.5 overflow-y-auto">
        {tabs?.map((t) => {
          const on = picked.includes(t.id);
          return (
            <li key={t.id}>
              <label className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent", on && "bg-accent/60")}>
                <Checkbox
                  checked={on}
                  disabled={busy || (!on && full)}
                  onCheckedChange={() => {
                    setPicked(on ? picked.filter((id) => id !== t.id) : [...picked, t.id]);
                    reset();
                  }}
                />
                {t.icon ? <img src={t.icon} alt="" className="size-4 rounded-sm" /> : <SiteIcon url={t.url} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{t.title}</span>
                  <span className={cn("block truncate text-xs", failed.has(t.id) ? "text-destructive" : "text-muted-foreground")}>{failed.get(t.id) ?? siteOf(t.url)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen.length > 0 && !busy) void think();
        }}
      >
        <Input
          value={goal}
          maxLength={500}
          disabled={busy}
          placeholder="What do you want to do? (optional)"
          aria-label="What do you want to do? Optional"
          onChange={(e) => {
            setGoal(e.target.value);
            reset();
          }}
        />
        <Button type="submit" className="w-full" disabled={chosen.length === 0 || busy}>
          {busy && <LoaderCircle className="animate-spin" />}
          {run.at === "reading" ? "Reading your tabs" : run.at === "thinking" ? "Thinking of apps" : "What can I make?"}
        </Button>
      </form>
      {run.at === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          {run.error}
        </p>
      )}
      {run.at === "ideas" &&
        (run.ideas.length === 0 ? (
          <p className="text-sm text-muted-foreground">These tabs don't seem to share a task. Pick different ones, or say what you want to do.</p>
        ) : (
          <IdeaCards
            ideas={run.ideas}
            onPick={(idea) =>
              void make(idea, run.docs, goal.trim() || null, null).then(
                () => {
                  setPicked([]);
                  setGoal("");
                  reset();
                },
                (err: unknown) => setRun({ ...run, at: "failed", error: message(err) }),
              )
            }
          />
        ))}
    </div>
  );
}

function Apps() {
  const apps = useApps();
  if (apps === null) return <Skeleton className="h-12" />;
  if (apps.length === 0) return null;
  return (
    <section className="space-y-2">
      <p className="text-xs text-muted-foreground">Your GenTabs</p>
      <ul className="space-y-0.5">
        {apps.map((app) => (
          <li key={app.id} className="group flex items-center gap-1 rounded-lg hover:bg-accent">
            <button type="button" className="min-w-0 flex-1 px-2 py-1.5 text-left" onClick={() => void openFirstInGroup(appPath(app.id), null)}>
              <span className="block truncate text-sm">{app.idea.title}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {app.built ? `${new Set(app.built.data.tabs.map((t) => siteOf(t.url))).size} sources` : "Not finished"} · {new Date(app.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
              </span>
            </button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Delete ${app.idea.title}`}>
                  <Trash2 />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent size="sm">
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete “{app.idea.title}”?</AlertDialogTitle>
                  <AlertDialogDescription>The app and your changes to it are gone for good. The pages it came from stay open.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void deleteApp(app.id)}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The tab in front of this window, kept current. */
function useActiveTab() {
  const [tab, setTab] = useState<{ id: number; url: string; title: string } | null>(null);
  useEffect(() => {
    const update = async () => {
      const [t] = await browser.tabs.query({ active: true, currentWindow: true });
      setTab(t?.id !== undefined && t.url ? { id: t.id, url: t.url, title: t.title || t.url } : null);
    };
    void update();
    const onUpdated = (_: number, change: { url?: string; title?: string }) => {
      if (change.url || change.title) void update();
    };
    browser.tabs.onActivated.addListener(update);
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => {
      browser.tabs.onActivated.removeListener(update);
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);
  return tab;
}

/** A conversation about the page in front, handed over from the pointer or started here. */
function Ask({ onHanded }: { onHanded: () => void }) {
  const tab = useActiveTab();
  const [chats, setChats] = useState<Record<string, Turn[]>>({});
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const docs = useRef(new Map<string, TabDoc>());
  const stop = useRef<AbortController | null>(null);
  const readable = tab !== null && /^https?:/.test(tab.url);
  const turns = (tab && chats[tab.url]) ?? [];

  const pickUp = useCallback(async () => {
    if (!tab) return;
    const key = chatKey(tab.id);
    const handed = (await browser.storage.session.get(key))[key] as HandedChat | undefined;
    if (!handed) return;
    await browser.storage.session.remove(key);
    setChats((c) => ({ ...c, [handed.url]: handed.history }));
    onHanded();
  }, [tab, onHanded]);

  useEffect(() => {
    void pickUp();
    browser.storage.session.onChanged.addListener(pickUp);
    return () => browser.storage.session.onChanged.removeListener(pickUp);
  }, [pickUp]);

  async function send(question: string) {
    const q = question.trim();
    if (!q || !tab || streaming !== null) return;
    const url = tab.url;
    const history = chats[url] ?? [];
    setError(null);
    setDraft("");
    setChats((c) => ({ ...c, [url]: [...history, { role: "user", content: q }] }));
    setStreaming("");
    stop.current = new AbortController();
    let text = "";
    try {
      const page = await readTab(tab.id, "p");
      docs.current.set(url, page);
      for await (const e of ask({ page, question: q, history }, stop.current.signal)) {
        if (e.type === "delta") setStreaming((text += e.text));
        if (e.type === "error") throw new Error(e.message);
      }
      setChats((c) => ({ ...c, [url]: [...history, { role: "user", content: q }, { role: "assistant", content: text }] }));
    } catch (err) {
      if (stop.current.signal.aborted) return;
      setChats((c) => ({ ...c, [url]: history }));
      setDraft(q);
      setError(message(err));
    } finally {
      setStreaming(null);
    }
  }

  const cite = (line: number) => {
    const page = tab && docs.current.get(tab.url);
    const block = page?.blocks.find((b) => b.id === `p.${line}`);
    if (!page || !block) return;
    showSource({ url: page.url, quote: quoteOf(block.text), value: null }).then(
      (found) => found || setError(`Couldn't find line ${line} on the page any more.`),
      (err: unknown) => setError(message(err)),
    );
  };

  if (!readable)
    return (
      <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        Open a website to ask about it. On any page, select text or press <Kbd>Alt</Kbd> <Kbd>J</Kbd> to ask right there.
      </p>
    );
  return (
    <div className="flex min-h-[60vh] flex-col gap-3">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <SiteIcon url={tab.url} />
        <span className="truncate">{tab.title}</span>
      </p>
      {turns.length === 0 && streaming === null ? (
        <div className="flex flex-wrap gap-1.5">
          {["Summarize this page", "What are the key facts?", "What's missing from this page?"].map((q) => (
            <Button key={q} size="sm" variant="secondary" className="rounded-full font-normal" onClick={() => void send(q)}>
              {q}
            </Button>
          ))}
        </div>
      ) : (
        <Thread turns={turns} streaming={streaming} onCite={cite} className="flex flex-1 flex-col" />
      )}
      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      <form
        className="sticky bottom-0 mt-auto flex items-center gap-2 rounded-xl border bg-card p-1.5 shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <Input value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about this page…" aria-label="Your question" className="border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent" />
        <Button type="submit" size="icon-sm" className="rounded-full" aria-label="Ask" disabled={!draft.trim() || streaming !== null}>
          <ArrowUp />
        </Button>
      </form>
    </div>
  );
}

function Panel() {
  const [view, setView] = useState("make");
  const [source, setSource] = useState<"web" | "tabs">("web");
  const showAsk = useCallback(() => setView("ask"), []);
  return (
    <main className="mx-auto max-w-xl space-y-5 p-4">
      <header className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-lg bg-brand text-brand-foreground">
          <Flame className="size-4" aria-hidden />
        </span>
        <h1 className="text-lg tracking-tight">Burned</h1>
      </header>
      <Tabs value={view} onValueChange={setView}>
        <TabsList className="w-full">
          <TabsTrigger value="make">Make an app</TabsTrigger>
          <TabsTrigger value="ask">Ask this page</TabsTrigger>
        </TabsList>
        <TabsContent value="make" className="space-y-6 pt-3">
          <div className="flex gap-1 text-xs">
            <Button size="xs" variant={source === "web" ? "secondary" : "ghost"} onClick={() => setSource("web")}>
              <Globe /> From the web
            </Button>
            <Button size="xs" variant={source === "tabs" ? "secondary" : "ghost"} onClick={() => setSource("tabs")}>
              <PanelsTopLeft /> From my tabs
            </Button>
          </div>
          {source === "web" ? <Search /> : <FromTabs />}
          <Apps />
        </TabsContent>
        <TabsContent value="ask" forceMount className="pt-3 data-[state=inactive]:hidden">
          <Ask onHanded={showAsk} />
        </TabsContent>
      </Tabs>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Panel />);
