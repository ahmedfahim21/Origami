"use client";

import { tabOfFact, type AppData, type Field, type Idea } from "@origami/core";
import { createContext, useCallback, useContext, useState } from "react";

import { Check, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { counts, taskKey, type StudyDraft } from "@/lib/client/study";
import { comparisonScale } from "@origami/core";
import { artFor } from "@/lib/art";
import { cn } from "@/lib/utils";

/**
 * The "origami" module a generated app imports: its data, values that link to their sources,
 * and state that is kept with the app. Runs inside the sandbox; everything that leaves it goes
 * to the page around it as a message.
 */

export interface SandboxFact {
  text: string;
  num: number | null;
  confirmed: boolean;
  disputed?: boolean;
  url: string;
  site: string;
  was?: string;
  quote: string | null;
}

export interface SandboxItem {
  id: string;
  name: string;
  image: string | null;
  site: string;
  url: string;
  facts: Record<string, SandboxFact>;
}

export interface Runtime {
  idea: Idea;
  fields: Field[];
  items: SandboxItem[];
  saved: Record<string, unknown>;
  save: (key: string, value: unknown) => void;
  open: (source: { url: string; quote: string | null; value: string | null }) => void;
}

export const RuntimeContext = createContext<Runtime | null>(null);

/** The app's runtime outside React (for openSource); set by the sandbox before it renders. */
let current: Runtime | null = null;
export function setRuntime(runtime: Runtime) {
  current = runtime;
}

function useRuntime(): Runtime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error("The app ran without its data.");
  return runtime;
}

export function toRuntimeItems(data: AppData, siteOf: (url: string) => string): SandboxItem[] {
  const urls = new Map(data.tabs.map((t) => [t.id, t.url]));
  return data.items.map((item) => {
    const url = data.tabs.find((t) => t.id === item.tabId)?.url ?? "";
    return {
      id: item.id,
      name: item.name,
      image: item.image ?? null,
      site: url ? siteOf(url) : "",
      url,
      facts: Object.fromEntries(Object.entries(item.facts).map(([k, f]) => {
        const source = urls.get(tabOfFact(f) ?? item.tabId);
        if (!source) throw new Error("Missing source for " + item.name + " / " + k);
        return [k, { text: f.text, num: f.num, confirmed: f.confirmed, disputed: Boolean(f.alternatives?.length), quote: f.quote, was: f.was, url: source, site: siteOf(source) }];
      })),
    };
  });
}

export function useApp() {
  const { idea, fields, items } = useRuntime();
  return { idea, fields, items };
}

export const num = (item: SandboxItem, key: string): number | null => item.facts[key]?.num ?? null;
export const text = (item: SandboxItem, key: string): string | null => item.facts[key]?.text ?? null;
export const has = (item: SandboxItem, key: string): boolean => Boolean(item.facts[key]);

/** Opens where an item, or one of its values, came from. */
export function openSource(item: SandboxItem, key?: string) {
  const fact = key ? item.facts[key] : undefined;
  current?.open({ url: fact?.url ?? item.url, quote: fact?.quote ?? null, value: fact?.text ?? null });
}

/** A calendar row stays aligned across weeks and full-width even with single-digit labels. */
export function WeekStrip({ start = 1, selected, onSelect, completed = [], end = start + 6, ready = end, disabled = false, navigation, fractions }: {
  start?: number; selected: number; onSelect: (day: number) => void; completed?: number[];
  end?: number; ready?: number; disabled?: boolean; navigation?: React.ReactNode; fractions?: number[];
}) {
  const label = "Week " + (Math.floor((start - 1) / 7) + 1);
  return (
    <div role="group" aria-label={label} className="w-full min-w-0 space-y-2">
      <div className="flex items-center justify-between text-sm text-muted-foreground">{label}{navigation}</div>
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {Array.from({ length: Math.min(7, end - start + 1) }, (_, i) => start + i).map(day => (
          <button key={day} type="button" aria-pressed={day === selected} disabled={disabled || !onSelect || day > ready}
            aria-label={"Day " + day + (day > ready ? ", upcoming" : completed.includes(day) ? ", complete" : "")} onClick={() => onSelect(day)}
            className="flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-xl bg-muted text-sm tabular-nums transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-lavender aria-pressed:text-lavender-ink disabled:opacity-40">
            {day}
            <span aria-hidden className="h-1 w-1/2 max-w-7 overflow-hidden rounded-full bg-current/15">
              <span className="block size-full origin-left bg-current" style={{ transform: "scaleX(" + (completed.includes(day) ? 1 : fractions?.[day - 1] ?? 0) + ")" }} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Filter by ID, then read original facts so edited assumptions never acquire citations. */
export function CompareBars({ items, field }: { items?: SandboxItem[]; field?: string }) {
  const { fields, items: all } = useApp();
  const [choice, setChoice] = useState<string>();
  const ids = new Set((items ?? all).map(item => item.id));
  const rows = all.filter(item => ids.has(item.id));
  const axes = fields.flatMap(metric => {
    const scale = metric.kind === "number" && comparisonScale(rows, metric.key);
    return scale ? [{ ...metric, ...scale }] : [];
  });
  const axis = axes.find(a => a.key === (choice ?? field)) ?? axes[0];
  if (!axis) return null;
  return (
    <figure className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 text-sm text-card-foreground">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        {axes.length === 1 ? axis.label : (
          <select className="min-h-11 max-w-full rounded-xl border bg-background px-3 text-base text-foreground"
            aria-label="Compare by" value={axis.key} onChange={e => setChoice(e.target.value)}>
            {axes.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select>
        )}
        <span className="text-muted-foreground">{axis.values.size} of {rows.length} comparable</span>
      </figcaption>
      {rows.map(item => {
        const value = axis.values.get(item.id);
        return (
          <div key={item.id} className="space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 wrap-anywhere">
              <span>{item.name}</span>
              {value === undefined ? <span className="text-muted-foreground">Unavailable</span>
                : <Fact item={item} field={axis.key} className="min-h-8 underline" />}
            </div>
            {value !== undefined && <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full origin-left rounded-full bg-chart-1 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
                style={{ transform: "scaleX(" + value / axis.maximum + ")" }} />
            </div>}
          </div>
        );
      })}
    </figure>
  );
}

/** A source picture opens its page. An illustration is decoration and can never become a citation. */
export function AppVisual({ className }: { className?: string }) {
  const { idea, items } = useRuntime();
  const [failed, setFailed] = useState<string[]>([]);
  const seen = new Set(failed);
  const pictures = items.filter(({ image }) => {
    if (!image || !image.startsWith("https://") || seen.has(image)) return false;
    seen.add(image);
    return true;
  }).slice(0, 4);
  const art = artFor(idea);
  if (!pictures.length && (!art || seen.has(art))) return null;
  const hide = (src: string) => {
    console.warn("Origami could not display a picture from", new URL(src, window.location.href).hostname);
    setFailed((prev) => [...prev, src]);
  };
  // Wide slots would crop a paper object to a thin horizontal slice.
  const sources = new Set(items.map(item => item.url).filter(Boolean)).size;
  return (
    <figure className={cn("flex h-24 gap-1 overflow-hidden rounded-2xl bg-muted", className)}>
      {pictures.length ? pictures.map((item) => (
        <button type="button" key={item.id} className="group relative flex-1 overflow-hidden focus-visible:ring-2 focus-visible:ring-inset"
          onClick={() => openSource(item)} aria-label={"Open source for " + item.name} title={item.name + " · " + item.site}>
          <img src={item.image!} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => hide(item.image!)} />
          <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-3 pt-6 pb-2 text-left text-xs text-white group-hover:underline">
            {item.name}
          </span>
        </button>
      )) : (
        <div className="paper-visual flex size-full items-center">
          <img src={art!} alt="" className="size-full rounded-2xl object-cover" onError={() => hide(art!)} />
          <div className="min-w-0 flex-1 px-4 text-sm">
            <span className="block text-base tracking-tight">{{ decide: "Comparison", plan: "Plan", learn: "Study" }[idea.kind]}</span>
            <span className="text-muted-foreground">{items.length} {idea.kind === "plan" ? (items.length === 1 ? "input" : "inputs") : (items.length === 1 ? "item" : "items")}
              {sources > 0 && <> · {sources} {sources === 1 ? "source" : "sources"}</>}
            </span>
          </div>
        </div>
      )}
    </figure>
  );
}

/** A value as its page words it; clicking it shows the page at that line. */
export function Fact({ item, field, className }: { item: SandboxItem; field: string; className?: string }) {
  const fact = item.facts[field];
  if (!fact) return <span className={cn("text-muted-foreground", className)}>Unknown</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openSource(item, field);
      }}
      title={fact.confirmed ? `From ${fact.site}${fact.quote ? `: “${fact.quote}”` : ""}` : `${fact.site} may not say this; it couldn't be confirmed`}
      className={cn(
        "cursor-pointer rounded-sm text-left tabular-nums decoration-dotted underline-offset-4 transition-colors duration-150 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        fact.confirmed ? "decoration-muted-foreground/50" : "text-muted-foreground underline",
        className,
      )}
    >
      {fact.was !== undefined && <span className="mr-1.5 line-through opacity-70"><span className="sr-only">Previously </span>{fact.was}</span>}
      {fact.was !== undefined ? <span className="rounded bg-mint px-1 text-mint-ink"><span className="sr-only">Now </span>{fact.text}</span> : fact.text}
    </button>
  );
}

/** A small chip naming the page an item came from. */
export function Source({ item, className }: { item: SandboxItem; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openSource(item);
      }}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background/60 px-2 py-0.5 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground",
        className,
      )}
    >
      <span aria-hidden className="grid size-3.5 place-items-center rounded-full bg-muted text-[9px] uppercase">
        {item.site.slice(0, 1)}
      </span>
      {item.site}
    </button>
  );
}

/** useState that is kept with the app. */
export function useSaved<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void] {
  const { saved, save } = useRuntime();
  const [value, setValue] = useState<T>(() => (key in saved ? (saved[key] as T) : initial));
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
        save(key, resolved);
        return resolved;
      });
    },
    [key, save],
  );
  return [value, set];
}

/** One continuous reading surface for the incoming days and the saved tool. */
type StudyProps = Omit<StudyDraft, "total"> & {
  total?: number | null; visual?: React.ReactNode; disabled?: boolean;
};

export function StudyPlan(props: StudyProps) {
  const { items, idea, open } = useRuntime();
  return <StudyView {...props} items={items} idea={idea} open={open} />;
}

export function StudyView({ days, total = days.length, value, onChange, visual, disabled, items, idea, open }:
  StudyProps & Pick<Runtime, "items" | "idea" | "open">) {
  const { day, checked, pace } = value;
  const start = 1 + 7 * Math.floor((day - 1) / 7);
  const current = days[day - 1];
  const progress = counts(days, checked);
  const fractions = days.map((tasks, d) =>
    tasks.filter(([id], i) => checked.includes(taskKey(d + 1, i, id))).length / tasks.length);
  const complete = fractions.flatMap((fraction, d) => fraction === 1 ? [d + 1] : []);
  const minutes = (n: number) => Math.max(1, Math.round(n * pace / 100));
  const select = (day: number) => onChange({ ...value, day });
  const nav = "grid size-10 place-items-center rounded-full hover:bg-muted disabled:opacity-30 motion-safe:active:scale-95";
  return <section aria-label="Study schedule" className="mx-auto w-full max-w-2xl space-y-4">
    {visual && <header className="flex items-center gap-4">
      <div className="shrink-0 max-sm:[&>figure]:h-14 max-sm:[&>figure]:w-16">{visual}</div>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg tracking-tight wrap-anywhere sm:text-2xl">{idea.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums" data-plan-completed={progress.current} data-plan-total={progress.total}>
          {progress.current} of {progress.total} tasks complete
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full origin-left bg-good motion-safe:transition-transform" style={{ transform: "scaleX(" + progress.current / Math.max(progress.total, 1) + ")" }} />
        </div>
      </div>
    </header>}
    <div className="space-y-4 rounded-3xl border bg-card p-4 sm:p-6">
      <WeekStrip start={start} selected={day} onSelect={select} completed={complete} fractions={fractions} ready={days.length}
        end={total ?? 7} disabled={disabled} navigation={<div className="flex gap-1">
          <button type="button" className={nav} aria-label="Previous week" disabled={disabled || start <= 1} onClick={() => select(start - 7)}><ChevronLeft size={18} /></button>
          <button type="button" className={nav} aria-label="Next week" disabled={disabled || start + 7 > days.length} onClick={() => select(start + 7)}><ChevronRight size={18} /></button>
        </div>} />
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <h3 className="text-3xl tracking-tight tabular-nums">Day {day}{total && <span className="text-muted-foreground"> of {total}</span>}</h3>
        {current && <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
          <Clock3 size={15} /> {current.reduce((sum, task) => sum + minutes(task[2]), 0)} min suggested
        </span>}
      </div>
      {current ? <ul key={day} className="divide-y">
        {current.map(([id, action, time], index) => {
          const key = taskKey(day, index, id);
          const done = checked.includes(key);
          const item = items.find(i => i.id === id);
          const fact = item && (Object.values(item.facts).find(f => f.confirmed && f.text === item.name) ?? Object.values(item.facts).find(f => f.confirmed));
          return <li key={key} className="flex gap-2 py-3">
            <button type="button" role="checkbox" aria-checked={done} aria-label={action} disabled={disabled}
              onClick={() => onChange({ ...value, checked: done ? checked.filter(k => k !== key) : [...checked, key] })}
              className="grid size-11 shrink-0 place-items-center rounded-xl motion-safe:active:scale-95">
              <span className={cn("grid size-6 place-items-center rounded-full border", done ? "border-mint bg-mint text-mint-ink" : "border-muted-foreground")}>{done && <Check size={16} />}</span>
            </button>
            <div className="min-w-0 flex-1 space-y-1 pt-2 wrap-anywhere">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                {item && fact ? <button type="button" className="text-left underline decoration-muted-foreground/60 decoration-dotted underline-offset-4"
                  onClick={() => open({ url: fact.url, value: fact.text, quote: fact.quote })}>{item.name}</button>
                  : <span className="text-muted-foreground">Source unavailable</span>}
                <span className="text-xs text-muted-foreground tabular-nums">{minutes(time)} min</span>
              </div>
              <p className={cn("text-sm leading-relaxed text-muted-foreground", done && "line-through")}>{action}</p>
            </div>
          </li>;
        })}
      </ul> : <div className="space-y-3 py-4" aria-label="Preparing the first session">
        <div className="h-5 w-1/3 rounded-md bg-muted" /><div className="h-4 w-4/5 rounded-md bg-muted" />
        <p className="text-sm text-muted-foreground">You can start as soon as Day 1 is ready.</p>
      </div>}
      {current && <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
          Session length · {pace}%
          <input type="range" aria-label="Session length for all days" aria-valuetext={pace + "%"} min={50} max={150} step={10} value={pace}
            disabled={disabled} className="h-6 w-32 max-w-full accent-foreground sm:w-40" onChange={e => onChange({ ...value, pace: +e.target.value })} />
        </label>
        <div className="flex gap-1">
          <button type="button" aria-label="Previous day" className={nav} disabled={disabled || day === 1} onClick={() => select(day - 1)}><ChevronLeft size={18} /></button>
          {day !== total && <button type="button" className="flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50 motion-safe:active:scale-95"
            disabled={disabled || day >= days.length} onClick={() => select(day + 1)}>Next day <ChevronRight size={16} /></button>}
        </div>
      </footer>}
    </div>
  </section>;
}
