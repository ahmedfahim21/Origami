"use client";

import { defineComponent } from "@openuidev/react-lang";
import { cn } from "cn";
import { Check, Copy, ImageOff, MapPin, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { BarChartSpec, GallerySpec, ListSpec, MapSpec, ProsConsSpec, StatsSpec, TipsSpec } from "../openui/specs";
import { siteOf } from "../pipeline/appData";
import type { Item } from "../types";
import { ItemName, Part, RichText, useApp, useFilters, useSaved, Value } from "./context";
import { shown } from "./format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./kit/accordion";
import { Button } from "./kit/button";
import { Map as MapCanvas, MapControls, MapMarker, MarkerContent, MarkerTooltip, useMap } from "./kit/map";
import { SiteIcon } from "./kit/site-icon";

/** A picture from a page. Pages move their images; a broken one becomes a quiet placeholder. */
function Picture({ item, className }: { item: Item; className?: string }) {
  const { urlOf } = useApp();
  const [broken, setBroken] = useState(false);
  if (!item.image || broken) {
    return (
      <div className={cn("grid place-items-center bg-muted text-muted-foreground", className)}>
        {item.image ? <ImageOff className="size-5" aria-hidden /> : <SiteIcon url={urlOf(item)} className="size-6 opacity-70" />}
      </div>
    );
  }
  return <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={cn("bg-muted object-cover", className)} />;
}

export const Gallery = defineComponent({
  ...GallerySpec,
  component: function GalleryView({ props }) {
    const { item, field } = useApp();
    const { keeps } = useFilters();
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []);
    const tiles = (props.tiles ?? []).flatMap((t) => {
      const it = item(t.props.item);
      return it && keeps(it) ? [{ it, note: t.props.note }] : [];
    });
    return (
      <Part title={props.title} data-part="gallery">
        <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2 @4xl:grid-cols-3">
          {tiles.map(({ it, note }) => (
            <article key={it.id} data-tile="" className="group overflow-hidden rounded-xl surface-inset">
              <Picture item={it} className="aspect-[4/3] w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
              <div className="space-y-2 p-3.5">
                <h4 className="text-[0.95rem] leading-snug">
                  <ItemName item={it} />
                </h4>
                {fields.length > 0 && (
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {fields.map((f) => (
                      <div key={f.key} className="flex gap-1.5">
                        <dt className="text-muted-foreground">{f.label}</dt>
                        <dd>
                          <Value item={it} field={f} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {note && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    <RichText text={note} />
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      </Part>
    );
  },
});

type Spot = { id: string; lon: number; lat: number } | { id: string; missing: true };

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    });
  });

/** Photon is free and shared: it turns busy callers away with 429 or 503, so those wait and try again. */
const PLACE_RETRIES_MS = [800, 2000, 4500];

/** Finds a place by name with Photon (OpenStreetMap data; no key, nothing about the user is sent). */
export async function findPlace(query: string, signal: AbortSignal): Promise<{ lon: number; lat: number } | null> {
  let res = await fetch(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(query)}`, { signal });
  for (const wait of PLACE_RETRIES_MS) {
    if (res.status !== 429 && res.status < 500) break;
    await sleep(wait, signal);
    res = await fetch(`https://photon.komoot.io/api/?limit=1&q=${encodeURIComponent(query)}`, { signal });
  }
  if (!res.ok) throw new Error(`Couldn't look up places on the map (${res.status}). Reopen the app to try again.`);
  const body = (await res.json()) as { features?: { geometry?: { coordinates?: [number, number] } }[] };
  const c = body.features?.[0]?.geometry?.coordinates;
  return c ? { lon: c[0], lat: c[1] } : null;
}

function FitTo({ spots }: { spots: { lon: number; lat: number }[] }) {
  const { map, isLoaded } = useMap();
  const key = spots.map((s) => `${s.lon},${s.lat}`).join(";");
  useEffect(() => {
    if (!map || !isLoaded || spots.length === 0) return;
    if (spots.length === 1) {
      map.jumpTo({ center: [spots[0]!.lon, spots[0]!.lat], zoom: 13 });
      return;
    }
    const lons = spots.map((s) => s.lon);
    const lats = spots.map((s) => s.lat);
    map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 56, maxZoom: 14, duration: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, isLoaded, key]);
  return null;
}

export const MapPart = defineComponent({
  ...MapSpec,
  component: function MapView({ props, statementId }) {
    const { items, urlOf, openSource } = useApp();
    const places = items(props.items);
    const [spots, setSpots] = useSaved<Spot[]>(`Map.${statementId}.${props.near}`, []);
    const [error, setError] = useState<string | null>(null);
    const [active, setActive] = useState<string | null>(null);
    const todo = places.filter((p) => !spots.some((s) => s.id === p.id));
    const latest = useRef(spots);
    latest.current = spots;

    const todoKey = todo.map((p) => p.id).join();
    useEffect(() => {
      if (todo.length === 0) return;
      const stop = new AbortController();
      (async () => {
        const found: Spot[] = [];
        for (const [n, p] of todo.entries()) {
          if (n > 0) await sleep(300, stop.signal);
          const name = p.name.replace(/\s*\([^)]*\)$/, "");
          const at = await findPlace(`${name}, ${props.near}`, stop.signal);
          found.push(at ? { id: p.id, ...at } : { id: p.id, missing: true });
        }
        setSpots([...latest.current.filter((s) => !found.some((f) => f.id === s.id)), ...found]);
      })().catch((err: unknown) => {
        if (stop.signal.aborted) return;
        console.error("Couldn't place the map's pins:", err);
        setError(err instanceof Error ? err.message : String(err));
      });
      return () => stop.abort();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [todoKey, props.near]);

    const pinned = places.flatMap((p, n) => {
      const s = spots.find((x) => x.id === p.id);
      return s && !("missing" in s) ? [{ p, n, lon: s.lon, lat: s.lat }] : [];
    });
    const unplaced = places.filter((p) => spots.find((s) => s.id === p.id && "missing" in s));
    return (
      <Part title={props.title} aside={todo.length > 0 && !error ? "Finding places…" : `${pinned.length} of ${places.length} on the map`} data-part="map" className="overflow-hidden p-0 [&>header]:px-5 [&>header]:pt-5">
        <div className="grid grid-cols-1 @2xl:grid-cols-[minmax(0,1fr)_15rem]">
          <div className="relative h-[22rem] bg-muted @2xl:h-[26rem]">
            <MapCanvas center={[0, 20]} zoom={1.2} attributionControl={{ compact: true }}>
              <FitTo spots={pinned} />
              <MapControls position="top-right" showZoom />
              {pinned.map(({ p, n, lon, lat }) => (
                <MapMarker key={p.id} longitude={lon} latitude={lat} onClick={() => openSource({ url: urlOf(p), quote: null, value: null })} onMouseEnter={() => setActive(p.id)} onMouseLeave={() => setActive(null)}>
                  <MarkerContent>
                    <span
                      className={cn(
                        "grid size-7 place-items-center rounded-full bg-brand text-xs text-brand-foreground tabular-nums shadow-[0_0_0_3px_var(--background),0_4px_12px_-2px_rgb(0_0_0/0.35)] transition-transform duration-150 ease-out",
                        active === p.id && "scale-[1.18]",
                      )}
                    >
                      {n + 1}
                    </span>
                  </MarkerContent>
                  <MarkerTooltip>{p.name}</MarkerTooltip>
                </MapMarker>
              ))}
            </MapCanvas>
          </div>
          <ol className="max-h-[26rem] space-y-0.5 overflow-y-auto border-t p-2 @2xl:border-t-0 @2xl:border-l">
            {places.map((p, n) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-press=""
                  onMouseEnter={() => setActive(p.id)}
                  onMouseLeave={() => setActive(null)}
                  onClick={() => openSource({ url: urlOf(p), quote: null, value: null })}
                  className={cn("flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted", active === p.id && "bg-muted")}
                >
                  <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-brand/12 text-[0.7rem] text-brand tabular-nums">{n + 1}</span>
                  <span className="min-w-0 flex-1 leading-snug">
                    {p.name}
                    {unplaced.includes(p) && <span className="block text-xs text-muted-foreground">Not found on the map</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        {error && (
          <p role="alert" className="flex items-center gap-1.5 border-t px-5 py-2.5 text-xs text-destructive">
            <MapPin className="size-3.5" aria-hidden /> {error}
          </p>
        )}
      </Part>
    );
  },
});

export const Tips = defineComponent({
  ...TipsSpec,
  component: ({ props }) => {
    const tips = props.tips ?? [];
    return (
      <Part title={props.title} data-part="tips">
        <Accordion type="single" collapsible defaultValue="0">
          {tips.map((t, n) => (
            <AccordionItem key={n} value={String(n)}>
              <AccordionTrigger>
                <span className="flex gap-3">
                  <span className="w-4 shrink-0 text-muted-foreground tabular-nums">{n + 1}</span>
                  <RichText text={t.props.title} />
                </span>
              </AccordionTrigger>
              <AccordionContent className="pl-7 leading-relaxed text-muted-foreground">
                <RichText text={t.props.text} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Part>
    );
  },
});

export const Stats = defineComponent({
  ...StatsSpec,
  component: function StatsView({ props }) {
    const { item, field } = useApp();
    const it = item(props.item);
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []);
    if (!it) return null;
    return (
      <Part data-part="stats" title={<ItemName item={it} icon />}>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border">
          {fields.map((f) => {
            const fact = it.facts[f.key];
            return (
              <div key={f.key} className="space-y-1 bg-card p-4">
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="text-2xl tabular-nums">{fact ? <Value item={it} field={f} /> : <span className="text-base text-muted-foreground">Not stated</span>}</dd>
              </div>
            );
          })}
        </dl>
      </Part>
    );
  },
});

export const BarChart = defineComponent({
  ...BarChartSpec,
  component: function BarChartView({ props }) {
    const { items, field } = useApp();
    const { keeps } = useFilters();
    const f = field(props.field);
    if (!f) return null;
    const rows = items(props.items)
      .filter(keeps)
      .flatMap((it) => {
        const num = it.facts[f.key]?.num;
        return num == null ? [] : [{ it, num }];
      })
      .sort((a, b) => (f.better === "lower" ? a.num - b.num : b.num - a.num));
    const max = Math.max(...rows.map((r) => Math.abs(r.num)), 0) || 1;
    return (
      <Part title={props.title} aside={f.better ? `${f.better === "lower" ? "Lower" : "Higher"} is better` : f.label} data-part="chart">
        <ol className="space-y-3">
          {rows.map(({ it, num }, n) => (
            <li key={it.id} data-bar="" className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  <ItemName item={it} />
                </span>
                <span className="shrink-0 tabular-nums">
                  <Value item={it} field={f} />
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full origin-left rounded-full animate-in fade-in duration-500", n === 0 && f.better ? "bg-brand" : "bg-foreground/25")}
                  style={{ width: `${Math.max(2, (Math.abs(num) / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      </Part>
    );
  },
});

export const ProsCons = defineComponent({
  ...ProsConsSpec,
  component: function ProsConsView({ props }) {
    const { item } = useApp();
    const it = item(props.item);
    if (!it) return null;
    const column = (title: string, points: string[], good: boolean) => (
      <div className="space-y-2.5">
        <p className={cn("text-xs", good ? "text-good" : "text-destructive")}>{title}</p>
        <ul className="space-y-2">
          {points.map((p, n) => (
            <li key={n} className="flex gap-2.5 text-sm leading-relaxed">
              <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", good ? "bg-good/12 text-good" : "bg-destructive/10 text-destructive")}>
                {good ? <Plus className="size-3" aria-hidden /> : <Minus className="size-3" aria-hidden />}
              </span>
              <span>
                <RichText text={p} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
    return (
      <Part title={<ItemName item={it} icon />} data-part="proscons">
        <div className="grid grid-cols-1 gap-5 @lg:grid-cols-2">
          {column("Good", props.pros ?? [], true)}
          {column("Not so good", props.cons ?? [], false)}
        </div>
      </Part>
    );
  },
});

/** "a; b; c" → entries. Steps pages often number their own lines; those numbers go. */
export function entriesOf(text: string): string[] {
  return text
    .split(/\s*;\s*|\n+/)
    .map((e) => e.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "").trim())
    .filter(Boolean);
}

export const List = defineComponent({
  ...ListSpec,
  component: function ListView({ props }) {
    const { item, field, sourceOf, openSource } = useApp();
    const [copied, setCopied] = useState(false);
    const it = item(props.item);
    const f = field(props.field);
    const fact = it && f ? it.facts[f.key] : undefined;
    if (!it || !f || !fact) return null;
    const entries = entriesOf(shown(fact, f));
    const Tag = props.numbered ? "ol" : "ul";
    const copy = () => {
      const text = entries.map((e, n) => (props.numbered ? `${n + 1}. ${e}` : `- ${e}`)).join("\n");
      void navigator.clipboard.writeText(`${props.title}\n\n${text}`).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      });
    };
    const url = sourceOf(it, f.key);
    return (
      <Part
        data-part="list"
        title={props.title}
        aside={
          <Button size="xs" variant="ghost" onClick={copy} aria-label={copied ? "Copied" : `Copy ${props.title}`}>
            {copied ? <Check className="text-good" /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </Button>
        }
      >
        <Tag className="space-y-2">
          {entries.map((e, n) => (
            <li key={n} className="flex gap-3 text-sm leading-relaxed">
              {props.numbered ? (
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[0.7rem] text-muted-foreground tabular-nums">{n + 1}</span>
              ) : (
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand/60" />
              )}
              <span>{e}</span>
            </li>
          ))}
        </Tag>
        <button type="button" className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground" onClick={() => openSource({ url, quote: fact.quote, value: fact.text })}>
          <SiteIcon url={url} className="size-3.5" />
          From {siteOf(url)}
          {!fact.confirmed && " (unconfirmed)"}
        </button>
      </Part>
    );
  },
});
