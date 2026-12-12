import { readAnswer, readPage, type TabDoc, type Turn } from "@burned/core";
import { Button, cn, Input, Kbd } from "@burned/core/kit";
import { ArrowUp, Flame, Globe, LayoutGrid, PanelRight, Plus, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { browser, type Browser } from "wxt/browser";

import { Thread } from "../../lib/answer";
import { markBlock } from "../../lib/mark";
import type { AskEvent, AskMessage, FindMoreReply, Message, Reply } from "../../lib/messages";
import { isHidden } from "../../lib/page";
import type { SavedApp } from "../../lib/store";

interface Spot {
  x: number;
  y: number;
}

const CARD_WIDTH = 384;
const CARD_ROOM = 440;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const QUICK_WITH_SELECTION = ["Explain this", "Why does this matter?", "Summarize this"];
const QUICK_FOR_PAGE = ["Summarize this page", "What are the key facts?", "What should I check before deciding?"];

/** Where a selection sits, so the pill can sit just under its end. */
function selected(): { text: string; spot: Spot } | null {
  const sel = getSelection();
  const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
  if (!sel || sel.isCollapsed || sel.rangeCount === 0 || text.length < 2) return null;
  const at = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
  if (at?.closest("input, textarea, [contenteditable=''], [contenteditable='true']")) return null;
  const rects = sel.getRangeAt(0).getClientRects();
  const last = rects[rects.length - 1] ?? sel.getRangeAt(0).getBoundingClientRect();
  return { text: text.slice(0, 2000), spot: { x: last.right, y: last.bottom } };
}

async function builtApps(): Promise<SavedApp[]> {
  const all = await browser.storage.local.get(null);
  return Object.entries(all)
    .flatMap(([k, v]) => (k.startsWith("app:") && (v as SavedApp).built ? [v as SavedApp] : []))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function Pointer({ host }: { host: HTMLElement }) {
  const [pill, setPill] = useState<{ text: string; spot: Spot } | null>(null);
  const [card, setCard] = useState<{ spot: Spot; selection: string | null } | null>(null);
  /** A question to ask as soon as the card is open (the pill's Explain). */
  const [queued, setQueued] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [apps, setApps] = useState<SavedApp[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<"finding" | "adding" | null>(null);
  const mouse = useRef<Spot>({ x: innerWidth / 2, y: innerHeight / 3 });
  const port = useRef<Browser.runtime.Port | null>(null);
  const page = useRef<TabDoc | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const ours = useCallback((e: Event) => e.composedPath().includes(host), [host]);

  const open = useCallback((spot: Spot, selection: string | null) => {
    setPill(null);
    setPicking(false);
    setNotice(null);
    setError(null);
    setCard((was) => (was && was.selection === selection ? { ...was, spot } : { spot, selection }));
    void builtApps().then(setApps);
    requestAnimationFrame(() => input.current?.focus());
  }, []);

  const close = useCallback(() => {
    port.current?.disconnect();
    port.current = null;
    setStreaming(null);
    setCard(null);
    setPicking(false);
    CSS.highlights?.delete("burned");
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => void (mouse.current = { x: e.clientX, y: e.clientY });
    const onUp = (e: MouseEvent) => {
      if (ours(e)) return;
      // After the browser has settled the selection.
      setTimeout(() => setPill(selected()), 0);
    };
    const onDown = (e: MouseEvent) => {
      if (!ours(e)) setPill(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPill(null);
        close();
      }
    };
    const onScroll = () => setPill(null);
    const onMessage = (msg: Message) => {
      if (msg.type !== "open-pointer") return;
      const sel = selected();
      open(sel?.spot ?? mouse.current, sel?.text ?? null);
    };
    addEventListener("mousemove", onMove, { passive: true });
    addEventListener("mouseup", onUp);
    addEventListener("mousedown", onDown);
    addEventListener("keydown", onKey);
    addEventListener("scroll", onScroll, { passive: true });
    browser.runtime.onMessage.addListener(onMessage);
    return () => {
      removeEventListener("mousemove", onMove);
      removeEventListener("mouseup", onUp);
      removeEventListener("mousedown", onDown);
      removeEventListener("keydown", onKey);
      removeEventListener("scroll", onScroll);
      browser.runtime.onMessage.removeListener(onMessage);
    };
  }, [ours, open, close]);

  const cite = useCallback((line: number) => {
    const block = page.current?.blocks.find((b) => b.id === `p.${line}`);
    if (!block || !markBlock(block.text)) setNotice(`Couldn't find line ${line} on the page any more.`);
  }, []);

  function ask(question: string) {
    const q = question.trim();
    if (!q || !card || streaming !== null) return;
    setError(null);
    setNotice(null);
    setPicking(false);
    setDraft("");
    const doc = readPage(document, { id: "p", url: location.href }, { isHidden });
    page.current = doc;
    const history = turns;
    setTurns([...history, { role: "user", content: q }]);
    setStreaming("");

    const p = browser.runtime.connect({ name: "ask" });
    port.current = p;
    let text = "";
    p.onMessage.addListener((event: AskEvent) => {
      if (event.type === "delta") {
        text += event.text;
        setStreaming(text);
        return;
      }
      port.current = null;
      p.disconnect();
      setStreaming(null);
      if (event.type === "error") {
        setError(event.message);
        setTurns(history);
        setDraft(q);
        return;
      }
      setTurns([...history, { role: "user", content: q }, { role: "assistant", content: text }]);
      const first = readAnswer(text).cited[0];
      if (first !== undefined) cite(first);
    });
    p.onDisconnect.addListener(() => {
      if (port.current !== p) return;
      port.current = null;
      setStreaming(null);
      setTurns(history);
      setDraft(q);
      setError("Lost the connection to Burned. Try again.");
    });
    p.postMessage({ page: doc, selection: card.selection ?? undefined, question: q, history } satisfies AskMessage);
  }

  async function send<R extends Reply | FindMoreReply>(msg: Message): Promise<R> {
    return (await browser.runtime.sendMessage(msg)) as R;
  }

  useEffect(() => {
    if (card && queued) {
      setQueued(null);
      ask(queued);
    }
  });

  const last = [...turns].reverse().find((t) => t.role === "assistant");
  const lastQuestion = [...turns].reverse().find((t) => t.role === "user")?.content ?? "";
  const search = last ? readAnswer(last.content).search : null;

  async function findMore() {
    const query = search ?? `${card?.selection ? card.selection.slice(0, 120) : lastQuestion} ${document.title}`.trim();
    setBusy("finding");
    setNotice(null);
    try {
      const r = await send<FindMoreReply>({ type: "find-more", query });
      if (!r.ok) throw new Error(r.error);
      setNotice(`Opened ${r.opened} page${r.opened === 1 ? "" : "s"} in a new tab group.`);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  async function continueInPanel() {
    try {
      const r = await send<Reply>({ type: "continue-in-panel", url: location.href, title: document.title, history: turns });
      if (!r.ok) throw new Error(r.error);
      close();
    } catch (err) {
      setError(message(err));
    }
  }

  async function addTo(app: SavedApp) {
    setBusy("adding");
    try {
      const r = await send<Reply>({ type: "add-to-gentab", appId: app.id });
      if (!r.ok) throw new Error(r.error);
      setPicking(false);
      setNotice(`Adding this page to “${app.idea.title}”.`);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  const keepSelection = (e: React.MouseEvent) => e.preventDefault();

  return (
    <>
      {pill && !card && (
        <div
          className="pointer-events-auto fixed flex animate-in items-center gap-0.5 rounded-full border bg-popover p-0.5 text-popover-foreground shadow-lg fade-in zoom-in-95"
          style={{ left: Math.min(pill.spot.x, innerWidth - 220), top: Math.min(pill.spot.y + 8, innerHeight - 44) }}
          onMouseDown={keepSelection}
        >
          <Button size="sm" variant="ghost" className="rounded-full" onClick={() => open(pill.spot, pill.text)}>
            <Flame className="text-brand" />
            Ask
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            onClick={() => {
              open(pill.spot, pill.text);
              setQueued("Explain this");
            }}
          >
            <Sparkles />
            Explain
          </Button>
        </div>
      )}
      {card && (
        <Card
          spot={card.spot}
          onMouseDown={(e) => e.stopPropagation()}
          header={
            <>
              <Flame className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="flex-1 truncate text-xs text-muted-foreground">{card.selection ? `“${card.selection}”` : document.title}</span>
              {turns.length > 0 && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="New question"
                  title="New question"
                  disabled={streaming !== null}
                  onClick={() => {
                    setTurns([]);
                    setNotice(null);
                    CSS.highlights?.delete("burned");
                  }}
                >
                  <Plus />
                </Button>
              )}
              <Button size="icon-xs" variant="ghost" aria-label="Close" onClick={close}>
                <X />
              </Button>
            </>
          }
        >
          <QuickStart show={turns.length === 0 && streaming === null} options={card.selection ? QUICK_WITH_SELECTION : QUICK_FOR_PAGE} onPick={ask} />
          {(turns.length > 0 || streaming !== null) && <Thread turns={turns} streaming={streaming} onCite={cite} className="flex max-h-72 flex-col overflow-y-auto px-4 py-3" />}
          {error && <p className="mx-4 mb-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
          {notice && <p className="mx-4 mb-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{notice}</p>}
          {last && streaming === null && (
            <div className="flex flex-wrap gap-1.5 px-4 pb-3">
              <Button size="xs" variant={search ? "default" : "outline"} disabled={busy !== null} onClick={() => void findMore()}>
                <Globe />
                {busy === "finding" ? "Searching…" : "Find more on the web"}
              </Button>
              <Button size="xs" variant="outline" onClick={() => void continueInPanel()}>
                <PanelRight />
                Continue in side panel
              </Button>
              {apps.length > 0 && (
                <Button size="xs" variant="outline" aria-expanded={picking} disabled={busy !== null} onClick={() => setPicking(!picking)}>
                  <LayoutGrid />
                  {busy === "adding" ? "Adding…" : "Add to GenTab"}
                </Button>
              )}
            </div>
          )}
          {picking && (
            <ul className="mx-4 mb-3 max-h-40 overflow-y-auto rounded-md border p-1">
              {apps.map((app) => (
                <li key={app.id}>
                  <button type="button" className="w-full truncate rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void addTo(app)}>
                    {app.idea.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex items-center gap-2 border-t p-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <Input
              ref={input}
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={card.selection ? "Ask about this…" : "Ask about this page…"}
              className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
              aria-label="Your question"
            />
            <Button type="submit" size="icon-sm" className="rounded-full" aria-label="Ask" disabled={!draft.trim() || streaming !== null}>
              <ArrowUp />
            </Button>
          </form>
        </Card>
      )}
    </>
  );
}

function QuickStart({ show, options, onPick }: { show: boolean; options: string[]; onPick: (q: string) => void }) {
  if (!show) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-4 py-3">
      {options.map((o) => (
        <Button key={o} size="xs" variant="secondary" className="rounded-full font-normal" onClick={() => onPick(o)}>
          {o}
        </Button>
      ))}
      <p className="mt-1 w-full text-[11px] text-muted-foreground">
        Answers come from this page. Press <Kbd>Alt</Kbd> <Kbd>J</Kbd> to ask anywhere.
      </p>
    </div>
  );
}

function Card({ spot, header, children, onMouseDown }: { spot: Spot; header: React.ReactNode; children: React.ReactNode; onMouseDown: (e: React.MouseEvent) => void }) {
  const below = spot.y + 12 + CARD_ROOM < innerHeight;
  const left = Math.max(12, Math.min(spot.x - 24, innerWidth - CARD_WIDTH - 12));
  return (
    <div
      role="dialog"
      aria-label="Ask Burned"
      onMouseDown={onMouseDown}
      className={cn("pointer-events-auto fixed flex animate-in flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl ring-1 ring-black/5 fade-in zoom-in-95", below ? "slide-in-from-top-1" : "slide-in-from-bottom-1")}
      style={{ left, width: CARD_WIDTH, ...(below ? { top: spot.y + 12 } : { bottom: Math.max(12, innerHeight - spot.y + 12) }) }}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">{header}</div>
      {children}
    </div>
  );
}
