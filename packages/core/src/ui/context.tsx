"use client";

import { type FilterState, isActive, NO_FILTERS, passes } from "./filters";
import { isElementNode } from "@openuidev/lang-core";
import { cn } from "cn";
import { createContext, type ReactNode, useContext } from "react";

import { siteOf, tabOfFact } from "../pipeline/appData";
import type { AppData, Field, Item } from "../types";
import { shown } from "./format";
import { SiteIcon } from "./kit/site-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "./kit/tooltip";

/** A place on a page. Without a quote, just the page. */
export interface Source {
  url: string;
  quote: string | null;
  value: string | null;
}

/** What a generated app needs from wherever it's shown. */
export interface AppHost {
  data: AppData;
  /** What the user has changed: ticks, weights, order. */
  saved: Record<string, unknown>;
  save: (key: string, value: unknown) => void;
  openSource: (source: Source) => void;
}

export const AppContext = createContext<AppHost | null>(null);

export function useApp() {
  const host = useContext(AppContext);
  if (!host) throw new Error("A component was rendered outside AppView.");
  const { data } = host;
  return {
    ...host,
    item: (id: unknown) => data.items.find((i) => i.id === id),
    items: (ids: unknown) => (Array.isArray(ids) ? ids.flatMap((id) => data.items.find((i) => i.id === id) ?? []) : []),
    field: (key: unknown) => data.idea.fields.find((f) => f.key === key),
    urlOf: (item: Item) => data.tabs.find((t) => t.id === item.tabId)!.url,
    /** Where a value was read: its own page, which for a merged item may not be the item's. */
    sourceOf: (item: Item, key: string) => {
      const fact = item.facts[key];
      const tab = fact && data.tabs.find((t) => t.id === tabOfFact(fact));
      return (tab ?? data.tabs.find((t) => t.id === item.tabId)!).url;
    },
  };
}

/** State that's still there when the app is next opened. */
export function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const { saved, save } = useApp();
  return [key in saved ? (saved[key] as T) : initial, (value) => save(key, value)];
}

/**
 * The app's shared filters, which every collection follows. `keeps` says
 * whether an item is still in view.
 */
export function useFilters() {
  const [state, setState] = useSaved<FilterState>("Filters", NO_FILTERS);
  return { state, setState, active: isActive(state), keeps: (item: Item) => passes(item, state) };
}

/** The name the program gave a part, which stays the same when the app is edited. */
export function idOf(node: unknown): string | undefined {
  return isElementNode(node) ? node.statementId : undefined;
}

/** A value from a page. Hovering shows the line it came from; clicking opens that line. */
export function Value({ item, field }: { item: Item; field: Field }) {
  const { sourceOf, openSource } = useApp();
  const fact = item.facts[field.key];
  if (!fact) return <span className="text-muted-foreground">Not stated</span>;
  const url = sourceOf(item, field.key);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-unsure={fact.confirmed ? undefined : ""}
          className={cn(
            "rounded-sm text-left underline decoration-border decoration-dotted underline-offset-4 transition-colors hover:decoration-brand focus-visible:outline-2",
            !fact.confirmed && "text-muted-foreground decoration-destructive/60",
          )}
          onClick={() => openSource({ url, quote: fact.quote, value: fact.text })}
        >
          {shown(fact, field)}
          {!fact.confirmed && " (unconfirmed)"}
          {fact.was !== undefined && <span className="text-xs text-muted-foreground line-through decoration-muted-foreground/60"> was {fact.was}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {fact.confirmed ? <span className="block">“{fact.quote}”</span> : <span className="block">Couldn't confirm this on the page. Click to check.</span>}
        <span className="mt-1 block opacity-70">{siteOf(url)}</span>
      </TooltipContent>
    </Tooltip>
  );
}

/** An item's name. Clicking it opens its page. */
export function ItemName({ item, icon = false }: { item: Item; icon?: boolean }) {
  const { urlOf, openSource } = useApp();
  const url = urlOf(item);
  return (
    <button
      type="button"
      title={`Open ${siteOf(url)}`}
      className="inline-flex items-center gap-1.5 rounded-sm text-left hover:text-brand focus-visible:outline-2"
      onClick={() => openSource({ url, quote: null, value: null })}
    >
      {icon && <SiteIcon url={url} />}
      {item.name}
    </button>
  );
}

/** Text from the model, with {i1.price} and {i1} filled in. */
export function RichText({ text }: { text: unknown }): ReactNode {
  const { item, field } = useApp();
  if (typeof text !== "string") return null;
  // A token still being streamed is hidden until it's whole.
  const parts = text.replace(/\{[^}]*$/, "").split(/(\{\w+(?:\.\w+)?\})/);
  return parts.map((part, n) => {
    const token = /^\{(\w+)(?:\.(\w+))?\}$/.exec(part);
    if (!token) return part;
    const it = item(token[1]);
    if (!it) return null;
    if (token[2] === undefined) return <ItemName key={n} item={it} />;
    const f = field(token[2]);
    return f ? <Value key={n} item={it} field={f} /> : null;
  });
}

/** The frame every part of an app sits in. */
export function Part({ title, aside, children, className, ...rest }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string } & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  return (
    <section className={cn("rounded-2xl p-5 text-card-foreground surface sm:p-6", className)} {...rest}>
      {(title || aside) && (
        <header className="mb-5 flex min-h-7 items-center justify-between gap-3">
          {title && <h3 className="text-[1.05rem] tracking-[-0.01em]">{title}</h3>}
          {aside && <span className="text-sm text-muted-foreground">{aside}</span>}
        </header>
      )}
      {children}
    </section>
  );
}
