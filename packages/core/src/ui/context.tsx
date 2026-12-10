import { isElementNode } from "@openuidev/lang-core";
import { createContext, type ReactNode, useContext } from "react";

import { siteOf } from "../pipeline/appData";
import type { AppData, Field, Item } from "../types";
import { shown } from "./format";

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
  };
}

/** State that's still there when the app is next opened. */
export function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const { saved, save } = useApp();
  return [key in saved ? (saved[key] as T) : initial, (value) => save(key, value)];
}

/** The name the program gave a part, which stays the same when the app is edited. */
export function idOf(node: unknown): string | undefined {
  return isElementNode(node) ? node.statementId : undefined;
}

/** A value from a page. Clicking it shows where it came from. */
export function Value({ item, field }: { item: Item; field: Field }) {
  const { urlOf, openSource } = useApp();
  const fact = item.facts[field.key];
  if (!fact) return <span className="b-muted">Not stated</span>;
  const url = urlOf(item);
  const title = fact.confirmed ? `“${fact.quote}”\n${siteOf(url)}` : `Couldn't confirm this on ${siteOf(url)}. Click to check.`;
  return (
    <button type="button" className={fact.confirmed ? "b-value" : "b-value b-unsure"} title={title} onClick={() => openSource({ url, quote: fact.quote, value: fact.text })}>
      {shown(fact, field)}
      {!fact.confirmed && " (unconfirmed)"}
      {fact.was !== undefined && <span className="b-was"> was {fact.was}</span>}
    </button>
  );
}

/** An item's name. Clicking it opens its page. */
export function ItemName({ item }: { item: Item }) {
  const { urlOf, openSource } = useApp();
  const url = urlOf(item);
  return (
    <button type="button" className="b-item" title={`Open ${siteOf(url)}`} onClick={() => openSource({ url, quote: null, value: null })}>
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
