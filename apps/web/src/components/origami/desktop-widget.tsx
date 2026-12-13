"use client";

import { taskProfile } from "@origami/core";
import { Check, Circle, ClipboardList, LoaderCircle, PanelsTopLeft, Pin, SquareArrowOutUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { json } from "@/lib/client/api";
import { workspace } from "@/lib/client/workspace";
import { initialWidgetItems, readDecision } from "@/lib/client/decision";
import { linkedCard, widgetCard, type MacDestination, type WidgetRequest } from "@/lib/notch";
import type { ApiApp } from "@/lib/rows";

type Delivery = "idle" | "sending" | "waiting" | "opening" | "added";
const destinations = {
  floating: { title: "Float card", icon: PanelsTopLeft, result: "Floating card opened." },
  checklist: { title: "Copy for Widget", icon: ClipboardList, result: "Copied. Choose Import list on your Origami Checklist widget." },
  review: { title: "Use on Mac", icon: SquareArrowOutUpRight, result: "Review opened in Origami. Choose Widget to preview your snapshot." },
};

export function DesktopWidget({ app, disabled }: { app: ApiApp; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(!!workspace() || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2), []);
  const data = app.data;
  if (!mac || !data?.items.length) return null;
  return <>
    <Button variant="outline" size="sm" disabled={disabled} aria-label="Prepare a Mac widget or floating card" data-workspace-action="widget" onClick={() => setOpen(true)}>
      <PanelsTopLeft /> <span className="hidden sm:inline">Widget</span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      {open && <WidgetSetup key={app.id} id={app.id} name={app.title} data={data} initialItems={initialWidgetItems(data, readDecision(app.state))} close={() => setOpen(false)} />}
    </Dialog>
  </>;
}

function WidgetSetup({ id, name, data, initialItems, close }: {
  initialItems: string[];
  id: string; name: string; data: NonNullable<ApiApp["data"]>; close: () => void;
}) {
  const [title, setTitle] = useState(name.slice(0, 100));
  const [items, setItems] = useState(initialItems);
  const [custom, setCustom] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<Delivery>("idle");
  const [target, setTarget] = useState<MacDestination>("review");
  const [problem, setProblem] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const tasks = text?.split(/\r?\n/).map(task => task.trim()).filter(Boolean);
  const invalid = custom && tasks && (tasks.length > 96 || tasks.some(line => line.length > 320));
  const request: WidgetRequest = {
    appId: id, title: title.trim(), ...(custom && tasks ? { tasks } : { items }),
  };
  const preview = (custom ? tasks?.length : items.length) ? widgetCard(request, data) : null;
  const kind = data.idea.kind === "plan" ? "Checklist" : data.idea.kind === "learn" ? "Study deck" : "Comparison";
  const titleValid = !!title.trim();
  const recommendation = custom ? "Checklist" : taskProfile(data).widget;
  const busy = state !== "idle";
  async function add(destination: MacDestination) {
    setTarget(destination);
    const ctl = new AbortController();
    active.current = ctl;
    const { signal } = ctl;
    setState("sending");
    setProblem("");
    try {
      const host = workspace();
      if (host) {
        const result = await host.postMessage({ type: "card", destination, card: linkedCard(id, name, data, request) });
        if (result !== true) throw new Error("Origami couldn’t open this destination.");
        setState("added");
        return;
      }
      const { ticket } = await json<{ ticket: string }>("transfer", { body: { kind: "widget", ...request, destination }, signal });
      signal.throwIfAborted();
      window.location.assign("origami-widget://add/" + ticket);
      setState("waiting");
      const until = Date.now() + 30_000;
      let delay = 450;
      while (Date.now() < until) {
        await new Promise(resolve => setTimeout(resolve, delay));
        signal.throwIfAborted();
        const { state } = await json<{ state: "opening" | "added" | "failed" | "waiting" }>("transfer", {
          body: { kind: "status", ticket }, signal,
        });
        if (state === "failed") throw new Error(destination === "checklist" ? "List wasn’t copied. Confirm the request on your Mac to try again." : "Origami couldn’t open this card. Check the message on your Mac.");
        setState(state);
        if (state === "added") return;
        delay = Math.min(delay * 1.35, 2500);
      }
      throw new Error("No confirmation yet. Check your desktop first, then open Origami for Mac with this account and try again.");
    } catch (err) {
      if (signal.aborted) return;
      setProblem(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  }

  return <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-3xl sm:max-w-3xl">
    <DialogHeader>
      <DialogTitle className="text-xl font-normal tracking-tight">Use on your Mac</DialogTitle>
      <DialogDescription>Choose Use on Mac to make a snapshot, save a PDF or spreadsheet, or schedule an item. Copy for Widget sends just the names to your checklist.</DialogDescription>
    </DialogHeader>
    <div className="grid min-w-0 gap-6 sm:grid-cols-2">
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
        <label className="block space-y-1.5">Title
          <Input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
          {[kind, "Edit as list"].map((label, i) => <button key={label} aria-pressed={custom === !!i}
            className="rounded-lg py-2 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            onClick={() => {
              if (i && text === null) setText(data.items.filter(item => items.includes(item.id)).map(item => item.name).join("\n"));
              setCustom(!!i);
            }}>{label}</button>)}
        </div>
        {custom ? <>
          <textarea aria-label="Checklist tasks" className="block h-48 w-full resize-y rounded-xl border p-3 leading-6"
            placeholder="One task per line" value={text ?? ""} onChange={e => setText(e.target.value)} />
          <p className={invalid ? "text-destructive" : "text-xs text-muted-foreground"}>
            {invalid ? "Use up to 96 tasks, each under 321 characters." : "One task per line. Your original app stays the same."}
          </p>
        </> : <>
          <div className="flex items-center justify-between text-xs">
            <span>{items.length} of {data.items.length} selected</span>
            <Button size="sm" variant="ghost" onClick={() => setItems(items.length === data.items.length ? [] : data.items.map(i => i.id))}>
              {items.length === data.items.length ? "Clear" : "Select all"}
            </Button>
          </div>
          <div className="max-h-48 divide-y overflow-auto rounded-xl border">
            {data.items.map(item => <label key={item.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 wrap-anywhere hover:bg-muted">
              <input type="checkbox" className="size-4 shrink-0" checked={items.includes(item.id)}
                onChange={e => setItems(e.target.checked ? [...items, item.id] : items.filter(id => id !== item.id))} />
              {item.name}
            </label>)}
          </div>
        </>}
      </fieldset>
      <div className="flex min-w-0 flex-col justify-center rounded-2xl bg-muted p-5">
        <div className="rounded-2xl border bg-background p-4 text-sm shadow-lg">
          <div className="mb-3 flex items-center gap-3">
            <span className="flex-1 truncate text-base">{title.trim() || "Untitled"}</span>
            <Pin className="size-4 text-muted-foreground" />
          </div>
          {preview ? <div className="max-h-52 divide-y overflow-auto">
            {preview.rows.slice(0, preview.kind === "learn" ? 1 : 4).map((row, i) => <div key={i} className="py-2">
              <div className="flex items-center gap-2 wrap-anywhere">{preview.kind === "plan" && <Circle className="size-4 shrink-0 text-muted-foreground" />}{row.name}</div>
              {preview.kind !== "learn" && row.details.map((detail, j) => <div className="mt-1 flex justify-between gap-2 text-xs wrap-anywhere" key={j}>
                <span className="text-muted-foreground">{detail.label}</span><span>{detail.value}</span>
              </div>)}
            </div>)}
          </div> : <p className="text-muted-foreground">Add an item to see it here.</p>}
          {preview && <p className="mt-2 text-xs text-muted-foreground">
            {preview.kind === "learn" ? "Card 1 of " + preview.rows.length : preview.rows.length === 1 ? "1 item" : preview.rows.length + " items"}
          </p>}
        </div>
        <div className="mt-4 space-y-1 text-sm">
          <p>Suggested widget · {recommendation}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {recommendation === "Checklist" ? "Copy for Widget sends the selected tasks to your desktop checklist." :
             recommendation === "Focus" ? "In Edit Widgets choose Origami Focus for a study timer. Use on Mac opens your study material." :
             "Choose Use on Mac → Widget. Feature one result or select multiple items to compare a shared metric. Pick a layout, preview the size and publish to a slot."}
          </p>
        </div>
      </div>
    </div>
    <div role="status" className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
      {problem && <p className="flex-1 basis-56 text-sm text-destructive">{problem}</p>}
      {state === "waiting" && <p className="flex-1 basis-56 text-sm text-muted-foreground">Choose Open Origami if asked. Use the same account on your Mac.</p>}
      {target === "checklist" && state === "opening" && <p className="flex-1 basis-56 text-sm">Confirm Copy for Widget in Origami on your Mac.</p>}
      {state === "added" ? <>
        <span className="flex items-center gap-2 text-sm"><Check className="size-4 shrink-0" /> {destinations[target].result}</span>
        <Button onClick={close}>Done</Button>
      </> : (["floating", "checklist", "review"] as const).map(key => {
        const { icon: Icon, title } = destinations[key];
        const sending = busy && target === key;
        return <Button key={key} variant={key === "review" ? "default" : "outline"}
          disabled={busy || !preview || !titleValid || !!invalid} onClick={() => add(key)}>
          {sending ? <LoaderCircle className="motion-safe:animate-spin" /> : <Icon />}
          {sending ? "Connecting…" : title}
        </Button>;
      })}
    </div>
  </DialogContent>;
}
