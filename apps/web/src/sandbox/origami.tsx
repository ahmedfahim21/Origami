"use client";

import { tabOfFact, type AppData, type Field, type Idea } from "@origami/core";
import { createContext, useCallback, useContext, useState } from "react";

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
export function WeekStrip({ start = 1, selected, onSelect, completed = [] }: {
  start?: number; selected: number; onSelect: (day: number) => void; completed?: number[];
}) {
  const label = "Week " + (Math.floor((start - 1) / 7) + 1);
  return (
    <div role="group" aria-label={label} className="w-full min-w-0 space-y-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {Array.from({ length: 7 }, (_, i) => start + i).map(day => (
          <button key={day} type="button" aria-pressed={day === selected} disabled={!onSelect}
            aria-label={"Day " + day + (completed.includes(day) ? ", complete" : "")} onClick={() => onSelect(day)}
            className="flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-xl bg-muted text-sm tabular-nums transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            {day}
            <span aria-hidden className={cn("h-1 w-3 rounded-full bg-current", !completed.includes(day) && "opacity-15")} />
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
            <span className="text-muted-foreground">{items.length} {items.length === 1 ? "item" : "items"}
              {sources > 0 && <> · {sources} {sources === 1 ? "source" : "sources"}</>}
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
  if (!fact) return <span className={cn("text-muted-foreground", className)}>Not listed</span>;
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
