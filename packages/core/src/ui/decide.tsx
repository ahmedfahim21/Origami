"use client";

import { defineComponent } from "@openuidev/react-lang";
import { cn } from "cn";
import { ArrowDown, ArrowUp, ArrowUpDown, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { CompareTableSpec, RankerSpec, TakeSpec } from "../openui/specs";
import type { Field, Item } from "../types";
import { ItemName, Part, RichText, useApp, useFilters, useSaved, Value } from "./context";
import { Badge } from "./kit/badge";
import { Button } from "./kit/button";
import { Input } from "./kit/input";
import { Label } from "./kit/label";
import { Slider } from "./kit/slider";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./kit/table";
import { rank } from "./rank";

export const Take = defineComponent({
  ...TakeSpec,
  component: ({ props }) => (
    <aside data-part="take" className="relative pl-5 before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-gradient-to-b before:from-brand before:to-orange-300">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3.5 text-brand" aria-hidden /> Origami's take · an AI opinion, not a fact from the pages
      </p>
      <p className="text-lg leading-relaxed tracking-[-0.005em] text-balance">
        <RichText text={props.text} />
      </p>
    </aside>
  ),
});

/** Slide rows to their new place instead of jumping. */
function useSlide() {
  const rows = useRef(new Map<string, HTMLElement>());
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [id, row] of rows.current) {
      const was = tops.current.get(id);
      const top = row.offsetTop;
      tops.current.set(id, top);
      if (!still && was !== undefined && was !== top) row.animate([{ transform: `translateY(${was - top}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  });
  return (id: string) => (row: HTMLElement | null) => {
    if (row) rows.current.set(id, row);
    else rows.current.delete(id);
  };
}

interface Choices {
  weights: Record<string, number>;
  limits: Record<string, number | null>;
}

const WEIGHT_WORDS = ["Ignored", "A little", "Some", "Matters", "A lot", "Most"];

export const Ranker = defineComponent({
  ...RankerSpec,
  component: function RankerView({ props, statementId }) {
    const { items, field } = useApp();
    const [choices, setChoices] = useSaved<Choices>(`Ranker.${statementId}`, { weights: {}, limits: {} });
    const slide = useSlide();
    const criteria = (props.criteria ?? []).flatMap((c) => {
      const f = field(c.props.field);
      if (!f) return [];
      const start = Math.min(5, Math.max(0, Math.round(Number(c.props.weight) || 0)));
      return [{ field: f, weight: choices.weights[f.key] ?? start, limit: choices.limits[f.key] ?? null }];
    });
    const { keeps } = useFilters();
    const all = items(props.items);
    const ranked = rank(all.filter(keeps), criteria);
    const inPlay = ranked.filter((r) => r.ruledOut.length === 0).length;
    const hidden = all.length - ranked.length;
    return (
      <Part title="Ranked for you" aside={`${inPlay} of ${ranked.length} in the running${hidden ? ` · ${hidden} filtered out` : ""}`}>
        <div className="grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5 @2xl:border-r @2xl:pr-6">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">What matters to you</p>
            {criteria.map(({ field: f, weight, limit }) => {
              const dir = f.better === "lower" ? "above" : "below";
              return (
                <div key={f.key} className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label asChild>
                      <span>{f.label}</span>
                    </Label>
                    <span className="text-xs text-muted-foreground">{WEIGHT_WORDS[weight]}</span>
                  </div>
                  <Slider
                    thumbLabel={f.label}
                    min={0}
                    max={5}
                    step={1}
                    value={[weight]}
                    onValueChange={([v]) => setChoices({ ...choices, weights: { ...choices.weights, [f.key]: v ?? 0 } })}
                  />
                  {f.kind === "number" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Rule out {dir}
                        {f.unit && ` (${f.unit})`}
                      </span>
                      <Input
                        type="number"
                        className="h-7 w-24 text-xs"
                        value={limit ?? ""}
                        placeholder="Any"
                        aria-label={`Rule out ${f.label} ${dir}`}
                        onChange={(e) => setChoices({ ...choices, limits: { ...choices.limits, [f.key]: e.target.value === "" ? null : Number(e.target.value) } })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <ol className="relative space-y-2">
            {ranked.map(({ item, score, missing, ruledOut }, n) => {
              const out = ruledOut.length > 0;
              return (
                <li key={item.id} ref={slide(item.id)} data-out={out ? "" : undefined} className={cn("rounded-lg border p-3 transition-opacity", n === 0 && !out && "border-brand/40 bg-brand/[0.04]", out && "opacity-55")}>
                  <div className="flex items-start gap-3">
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-sm tabular-nums", n === 0 && !out ? "border-brand bg-brand text-brand-foreground" : "text-muted-foreground")}>{n < inPlay ? n + 1 : "–"}</span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate">
                          <ItemName item={item} icon />
                        </span>
                        <Badge variant={n === 0 && !out ? "default" : "secondary"} className="tabular-nums">
                          {Math.round(score * 100)} of 100
                        </Badge>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${score * 100}%` }} />
                      </div>
                      <dl className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-x-4 gap-y-1 text-sm">
                        {criteria.map(({ field: f }) => (
                          <div key={f.key} className="min-w-0">
                            <dt className="text-xs text-muted-foreground">{f.label}</dt>
                            <dd className="truncate">
                              <Value item={item} field={f} />
                            </dd>
                          </div>
                        ))}
                      </dl>
                      {out && <p className="text-xs text-destructive">Ruled out on {ruledOut.map((f) => f.label.toLowerCase()).join(" and ")}</p>}
                      {missing.length > 0 && <p className="text-xs text-muted-foreground">No usable number for {missing.map((f) => f.label.toLowerCase()).join(" or ")}, so it counts as average</p>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </Part>
    );
  },
});

type Sort = { key: string; up: boolean };

function inOrder(items: Item[], fields: Field[], sort: Sort | null): Item[] {
  const field = fields.find((f) => f.key === sort?.key);
  if (!sort) return items;
  const value = (i: Item) => (field ? (field.kind === "number" ? i.facts[field.key]?.num : i.facts[field.key]?.text) : i.name);
  return [...items].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const by = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return sort.up ? by : -by;
  });
}

/** The best number in a column, when the column has a best. */
function best(field: Field, items: Item[]): number | null {
  const nums = items.flatMap((i) => i.facts[field.key]?.num ?? []);
  if (!field.better || new Set(nums).size < 2) return null;
  return field.better === "lower" ? Math.min(...nums) : Math.max(...nums);
}

export const CompareTable = defineComponent({
  ...CompareTableSpec,
  component: function CompareTableView({ props }) {
    const { items, field, data } = useApp();
    const [sort, setSort] = useState<Sort | null>(null);
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []);
    const { keeps } = useFilters();
    const all = items(props.items);
    const shownRows = all.filter(keeps);
    const header = (key: string, label: string) => {
      const on = sort?.key === key;
      const Icon = !on ? ArrowUpDown : sort.up ? ArrowUp : ArrowDown;
      return (
        <TableHead key={key} scope="col" aria-sort={on ? (sort.up ? "ascending" : "descending") : "none"}>
          <Button variant="ghost" size="sm" className="-ml-2.5 font-normal text-muted-foreground data-[on]:text-foreground" data-on={on ? "" : undefined} onClick={() => setSort(!on ? { key, up: true } : sort.up ? { key, up: false } : null)}>
            {label}
            <Icon aria-hidden className={cn(!on && "opacity-40")} />
          </Button>
        </TableHead>
      );
    };
    return (
      <Part title="Side by side" className="px-0 pb-1 [&>header]:px-5">
        <Table className="[&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
          <TableHeader>
            <TableRow>
              {header("", data.idea.item.replace(/^./, (c) => c.toUpperCase()))}
              {fields.map((f) => header(f.key, f.unit && !f.label.includes(f.unit) && !/^years?$/i.test(f.unit) ? `${f.label} (${f.unit})` : f.label))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {inOrder(shownRows, fields, sort).map((item) => (
              <TableRow key={item.id}>
                <TableHead scope="row" className="font-normal text-foreground">
                  <ItemName item={item} icon />
                </TableHead>
                {fields.map((f) => {
                  const isBest = item.facts[f.key]?.num != null && item.facts[f.key]!.num === best(f, all);
                  return (
                    <TableCell key={f.key} data-best={isBest ? "" : undefined} className={cn(isBest && "text-good")}>
                      <Value item={item} field={f} />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {shownRows.length < all.length && <p className="px-5 pt-2 pb-3 text-xs text-muted-foreground">{all.length - shownRows.length} hidden by your filters</p>}
      </Part>
    );
  },
});
