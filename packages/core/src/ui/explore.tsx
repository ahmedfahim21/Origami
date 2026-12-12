"use client";

import { defineComponent } from "@openuidev/react-lang";
import { isElementNode } from "@openuidev/lang-core";
import { cn } from "cn";
import { ArrowLeft, ArrowRight, RotateCcw, Undo2 } from "lucide-react";
import { useState } from "react";

import { BoardSpec, CalculatorSpec, FiltersSpec, FinderSpec, GraphSpec, ScatterSpec } from "../openui/specs";
import type { Field, Item } from "../types";
import { ItemName, Part, RichText, useApp, useFilters, useSaved, Value } from "./context";
import { answersFor, choicesOf, NO_FILTERS, spanOf } from "./filters";
import { withUnit } from "./format";
import { Badge } from "./kit/badge";
import { Button } from "./kit/button";
import { Input } from "./kit/input";
import { Slider } from "./kit/slider";

/** A small chip that toggles. */
function Chip({ on, onClick, children, ...rest }: { on: boolean; onClick: () => void; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      data-press=""
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-full px-3 py-1 text-sm transition-[background-color,color,box-shadow] duration-150",
        on ? "bg-foreground text-background" : "text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:bg-muted hover:text-foreground",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export const Filters = defineComponent({
  ...FiltersSpec,
  component: function FiltersView({ props }) {
    const { items, field } = useApp();
    const { state, setState, active, keeps } = useFilters();
    const all = items(props.items);
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []);
    const left = all.filter(keeps);
    return (
      <Part
        title={props.title}
        aside={
          <span className="flex items-center gap-2">
            <span className="tabular-nums" aria-live="polite">
              {left.length} of {all.length} fit
            </span>
            {active && (
              <Button size="xs" variant="ghost" onClick={() => setState(NO_FILTERS)}>
                <RotateCcw /> Clear
              </Button>
            )}
          </span>
        }
        data-part="filters"
      >
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 @xl:grid-cols-2">
          {fields.map((f) => {
            const span = spanOf(f, all);
            const choices = choicesOf(f, all);
            if (span) {
              const [lo, hi] = state.ranges[f.key] ?? span;
              const step = niceStep(span[1] - span[0]);
              return (
                <div key={f.key} className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>{f.label}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {withUnit(lo, f.unit)} – {withUnit(hi, f.unit)}
                    </span>
                  </div>
                  <Slider
                    thumbLabel={f.label}
                    min={span[0]}
                    max={span[1]}
                    step={step}
                    minStepsBetweenThumbs={0}
                    value={[lo, hi]}
                    onValueChange={([a, b]) => {
                      const ranges = { ...state.ranges };
                      if (a! <= span[0] && b! >= span[1]) delete ranges[f.key];
                      else ranges[f.key] = [a!, b!];
                      setState({ ...state, ranges });
                    }}
                  />
                </div>
              );
            }
            if (choices) {
              const picked = state.picks[f.key] ?? [];
              return (
                <div key={f.key} className="space-y-2.5">
                  <span className="text-sm">{f.label}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {choices.map((c) => (
                      <Chip key={c} on={picked.includes(c)} onClick={() => setState({ ...state, picks: { ...state.picks, [f.key]: picked.includes(c) ? picked.filter((p) => p !== c) : [...picked, c] } })}>
                        {c}
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            }
            return null;
          })}
        </div>
        <ul className="mt-5 flex flex-wrap gap-1.5 border-t pt-4" aria-label="What fits">
          {all.map((it) => (
            <li key={it.id} data-fits={keeps(it) ? "" : undefined} className={cn("rounded-full px-2.5 py-1 text-sm transition-opacity duration-200 surface-inset", !keeps(it) && "line-through opacity-40")}>
              <ItemName item={it} />
            </li>
          ))}
        </ul>
      </Part>
    );
  },
});

/** A slider step that lands on round numbers: about a hundred steps across the span. */
function niceStep(span: number): number {
  const raw = span / 100;
  if (raw <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return Math.max(step, Number.EPSILON);
}

export const Finder = defineComponent({
  ...FinderSpec,
  component: function FinderView({ props, statementId }) {
    const { items, field } = useApp();
    const all = items(props.items);
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []);
    // The answer label picked for each question, in order; null means "doesn't matter".
    const [picked, setPicked] = useSaved<(string | null)[]>(`Finder.${statementId}`, []);
    let left = all;
    const steps: { f: Field; answer: string | null }[] = [];
    for (const [n, f] of fields.entries()) {
      if (n >= picked.length) break;
      const a = answersFor(f, left).find((x) => x.label === picked[n]);
      if (a) left = left.filter(a.keeps);
      steps.push({ f, answer: a ? a.label : null });
    }
    const next = fields[steps.length];
    const answers = next ? answersFor(next, left) : [];
    const done = !next || left.length <= 1 || answers.length < 2;
    return (
      <Part title={props.title} aside={<span className="tabular-nums">{left.length} left</span>} data-part="finder">
        <ol className="space-y-2">
          {steps.map(({ f, answer }, n) => (
            <li key={f.key} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{f.label}</span>
              <button type="button" className="rounded-sm underline decoration-dotted underline-offset-4" onClick={() => setPicked(picked.slice(0, n))}>
                {answer ?? "Doesn't matter"}
              </button>
            </li>
          ))}
        </ol>
        {!done && next && (
          <div className="mt-4 space-y-3 animate-in fade-in slide-in-from-bottom-1 duration-300" key={next.key}>
            <p className="text-lg tracking-tight">Which {next.label.toLowerCase()}?</p>
            <div className="flex flex-wrap gap-2" data-answers="">
              {answers.map((a) => (
                <Button key={a.label} variant="outline" className="rounded-full" onClick={() => setPicked([...picked.slice(0, steps.length), a.label])}>
                  {a.label}
                  <span className="text-xs text-muted-foreground tabular-nums">{left.filter(a.keeps).length}</span>
                </Button>
              ))}
              <Button variant="ghost" className="rounded-full" onClick={() => setPicked([...picked.slice(0, steps.length), null])}>
                Doesn't matter
              </Button>
            </div>
          </div>
        )}
        <div className="mt-5 space-y-2 border-t pt-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">{done ? (left.length === 1 ? "Your match" : "Your matches") : "Still in the running"}</p>
            {picked.length > 0 && (
              <Button size="xs" variant="ghost" onClick={() => setPicked([])}>
                <RotateCcw /> Start over
              </Button>
            )}
          </div>
          {left.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing fits all of that. Change an answer above.</p>
          ) : (
            <ul className="space-y-2">
              {left.map((it) => (
                <li key={it.id} data-match="" className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl px-3 py-2.5 surface-inset">
                  <ItemName item={it} icon />
                  <span className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    {fields.slice(0, 3).map((f) => (
                      <span key={f.key}>
                        {it.facts[f.key] && <Value item={it} field={f} />}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Part>
    );
  },
});

const W = 400;
const H = 260;
const PAD = { l: 52, r: 16, t: 14, b: 34 };

export const Scatter = defineComponent({
  ...ScatterSpec,
  component: function ScatterView({ props }) {
    const { items, field } = useApp();
    const { keeps } = useFilters();
    const [x, y] = [field(props.x), field(props.y)];
    const [chosen, setChosen] = useState<string | null>(null);
    if (!x || !y) return null;
    const points = items(props.items).flatMap((it) => {
      const [a, b] = [it.facts[x.key]?.num, it.facts[y.key]?.num];
      return a == null || b == null ? [] : [{ it, a, b }];
    });
    if (points.length === 0) return null;
    const range = (vals: number[]) => {
      const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
      const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
      return [lo - pad, hi + pad] as const;
    };
    const [x0, x1] = range(points.map((p) => p.a));
    const [y0, y1] = range(points.map((p) => p.b));
    const px = (v: number) => PAD.l + ((v - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
    const py = (v: number) => H - PAD.b - ((v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b);
    const best = x.better && y.better ? `${y.better === "higher" ? "top" : "bottom"} ${x.better === "higher" ? "right" : "left"}` : null;
    const pick = points.find((p) => p.it.id === chosen);
    return (
      <Part title={props.title} aside={best ? `Best is ${best}` : `${x.label} against ${y.label}`} data-part="scatter">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="group" aria-label={`${y.label} against ${x.label}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-border" />
          <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} className="stroke-border" />
          {[x0 + (x1 - x0) * 0.08, x1 - (x1 - x0) * 0.08].map((v, n) => (
            <text key={`x${n}`} x={px(v)} y={H - PAD.b + 16} textAnchor="middle" className="fill-muted-foreground text-[10px] tabular-nums">
              {withUnit(round(v), x.unit)}
            </text>
          ))}
          {[y0 + (y1 - y0) * 0.08, y1 - (y1 - y0) * 0.08].map((v, n) => (
            <text key={`y${n}`} x={PAD.l - 6} y={py(v) + 3} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
              {withUnit(round(v), y.unit)}
            </text>
          ))}
          <text x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            {x.label}
          </text>
          <text x={10} y={(PAD.t + H - PAD.b) / 2} textAnchor="middle" transform={`rotate(-90 10 ${(PAD.t + H - PAD.b) / 2})`} className="fill-muted-foreground text-[10px]">
            {y.label}
          </text>
          {points.map(({ it, a, b }) => {
            const on = chosen === it.id;
            return (
              <g
                key={it.id}
                role="button"
                tabIndex={0}
                aria-label={`${it.name}: ${x.label} ${withUnit(a, x.unit)}, ${y.label} ${withUnit(b, y.unit)}`}
                aria-pressed={on}
                data-point=""
                className={cn("cursor-pointer outline-none transition-opacity duration-200", !keeps(it) && "opacity-25")}
                onClick={() => setChosen(on ? null : it.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setChosen(on ? null : it.id);
                  }
                }}
              >
                <circle cx={px(a)} cy={py(b)} r={on ? 7 : 5} className={cn("transition-[r] duration-150", on ? "fill-brand" : "fill-foreground/70 hover:fill-brand")} />
                <text x={px(a) + 9} y={py(b) + 3} className={cn("text-[10px]", on ? "fill-foreground" : "fill-muted-foreground")}>
                  {it.name.length > 18 ? `${it.name.slice(0, 17)}…` : it.name}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="mt-3 min-h-12 rounded-xl px-3 py-2.5 text-sm surface-inset" aria-live="polite">
          {pick ? (
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <ItemName item={pick.it} icon />
              <span>
                <span className="text-muted-foreground">{x.label} </span>
                <Value item={pick.it} field={x} />
              </span>
              <span>
                <span className="text-muted-foreground">{y.label} </span>
                <Value item={pick.it} field={y} />
              </span>
            </div>
          ) : (
            <span className="text-muted-foreground">Pick a point to see its values and where they came from.</span>
          )}
        </div>
      </Part>
    );
  },
});

const round = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);

export const Graph = defineComponent({
  ...GraphSpec,
  component: function GraphView({ props }) {
    const { item, data } = useApp();
    const links = (props.links ?? []).flatMap((l) => {
      if (!isElementNode(l)) return [];
      const [from, to] = [item(l.props.from), item(l.props.to)];
      return from && to && from !== to ? [{ from, to, label: String(l.props.label ?? "") }] : [];
    });
    const nodes = [...new Map(links.flatMap((l) => [l.from, l.to]).map((n) => [n.id, n])).values()];
    const [chosen, setChosen] = useState<string | null>(nodes[0]?.id ?? null);
    if (nodes.length < 2) return null;
    // Nodes around a circle, starting at the top: the same picture every time.
    const R = nodes.length <= 4 ? 80 : 104;
    const at = new Map(nodes.map((n, i) => [n.id, { x: 200 + R * Math.sin((2 * Math.PI * i) / nodes.length), y: 130 - R * Math.cos((2 * Math.PI * i) / nodes.length) }]));
    const near = new Set(chosen ? links.flatMap((l) => (l.from.id === chosen ? [l.to.id] : l.to.id === chosen ? [l.from.id] : [])) : []);
    const focus = nodes.find((n) => n.id === chosen);
    const theirs = links.filter((l) => l.from.id === chosen || l.to.id === chosen);
    return (
      <Part title={props.title} aside={`${nodes.length} connected`} data-part="graph">
        <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
          <svg viewBox="0 0 400 260" className="w-full" role="group" aria-label={props.title}>
            {links.map((l, n) => {
              const [a, b] = [at.get(l.from.id)!, at.get(l.to.id)!];
              const lit = l.from.id === chosen || l.to.id === chosen;
              return <line key={n} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={cn("transition-[stroke,opacity] duration-200", lit ? "stroke-brand" : "stroke-border", chosen && !lit && "opacity-40")} strokeWidth={lit ? 2 : 1.25} />;
            })}
            {nodes.map((n) => {
              const p = at.get(n.id)!;
              const on = n.id === chosen;
              const dim = chosen && !on && !near.has(n.id);
              const right = p.x >= 200;
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  aria-label={n.name}
                  data-node=""
                  data-near={near.has(n.id) ? "" : undefined}
                  className={cn("cursor-pointer outline-none transition-opacity duration-200", dim && "opacity-35")}
                  onClick={() => setChosen(on ? null : n.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setChosen(on ? null : n.id);
                    }
                  }}
                >
                  <circle cx={p.x} cy={p.y} r={on ? 9 : 7} className={cn("stroke-background transition-[r] duration-150", on ? "fill-brand" : near.has(n.id) ? "fill-brand/60" : "fill-foreground/60")} strokeWidth={2} />
                  <text x={p.x + (right ? 13 : -13)} y={p.y + 4} textAnchor={right ? "start" : "end"} className="fill-foreground text-[11px]">
                    {n.name.length > 22 ? `${n.name.slice(0, 21)}…` : n.name}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="min-w-0 space-y-3 text-sm" aria-live="polite">
            {focus ? (
              <>
                <ItemName item={focus} icon />
                <ul className="space-y-1.5">
                  {theirs.map((l, n) => (
                    <li key={n} className="leading-relaxed">
                      {l.from.id === focus.id ? (
                        <>
                          <RichText text={l.label} /> <button type="button" className="underline decoration-dotted underline-offset-4" onClick={() => setChosen(l.to.id)}>{l.to.name}</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="underline decoration-dotted underline-offset-4" onClick={() => setChosen(l.from.id)}>{l.from.name}</button> <RichText text={l.label} />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                <dl className="space-y-1.5 border-t pt-3">
                  {data.idea.fields.filter((f) => focus.facts[f.key]).slice(0, 4).map((f) => (
                    <div key={f.key} className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{f.label}</dt>
                      <dd className="min-w-0 truncate text-right">
                        <Value item={focus} field={f} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="text-muted-foreground">Pick one to see what it connects to.</p>
            )}
          </div>
        </div>
      </Part>
    );
  },
});

export const Board = defineComponent({
  ...BoardSpec,
  component: function BoardView({ props, statementId }) {
    const { items, field } = useApp();
    const columns = (props.columns ?? []).slice(0, 5);
    const fields = (props.fields ?? []).flatMap((k) => field(k) ?? []).slice(0, 2);
    const [placed, setPlaced] = useSaved<Record<string, number>>(`Board.${statementId}`, {});
    const [dragging, setDragging] = useState<string | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const all = items(props.items);
    const columnOf = (it: Item) => Math.min(placed[it.id] ?? 0, columns.length - 1);
    const move = (id: string, to: number) => setPlaced({ ...placed, [id]: to });
    return (
      <Part title={props.title} data-part="board">
        <div className="flex gap-3 overflow-x-auto pb-1">
          {columns.map((name, c) => {
            const here = all.filter((it) => columnOf(it) === c);
            return (
              <section
                key={c}
                aria-label={name}
                data-column=""
                className={cn("flex w-60 shrink-0 flex-col gap-2 rounded-xl p-2.5 transition-colors surface-inset @3xl:w-auto @3xl:min-w-0 @3xl:flex-1", over === c && "bg-brand/[0.06]")}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  setOver(c);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging) move(dragging, c);
                  setDragging(null);
                  setOver(null);
                }}
              >
                <h3 className="flex items-center justify-between px-1 text-sm">
                  <RichText text={name} />
                  <Badge variant="secondary" className="tabular-nums">
                    {here.length}
                  </Badge>
                </h3>
                {here.length === 0 && <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">Drag a card here</p>}
                {here.map((it) => (
                  <article
                    key={it.id}
                    draggable
                    data-card=""
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(it.id);
                    }}
                    onDragEnd={() => setDragging(null)}
                    className={cn("group cursor-grab space-y-1.5 rounded-lg bg-background p-2.5 text-sm surface active:cursor-grabbing", dragging === it.id && "opacity-50")}
                  >
                    <ItemName item={it} icon />
                    {fields.map((f) =>
                      it.facts[f.key] ? (
                        <p key={f.key} className="truncate text-xs text-muted-foreground">
                          {f.label}: <Value item={it} field={f} />
                        </p>
                      ) : null,
                    )}
                    <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button size="icon-xs" variant="ghost" aria-label={c === 0 ? `Move ${it.name} back` : `Move ${it.name} to ${columns[c - 1]}`} disabled={c === 0} onClick={() => move(it.id, c - 1)}>
                        <ArrowLeft />
                      </Button>
                      <Button size="icon-xs" variant="ghost" aria-label={c === columns.length - 1 ? `Move ${it.name} on` : `Move ${it.name} to ${columns[c + 1]}`} disabled={c === columns.length - 1} onClick={() => move(it.id, c + 1)}>
                        <ArrowRight />
                      </Button>
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
        {Object.keys(placed).length > 0 && (
          <div className="mt-2 flex justify-end">
            <Button size="xs" variant="ghost" onClick={() => setPlaced({})}>
              <Undo2 /> Put everything back
            </Button>
          </div>
        )}
      </Part>
    );
  },
});

export const Calculator = defineComponent({
  ...CalculatorSpec,
  component: function CalculatorView({ props, statementId }) {
    const { items, field } = useApp();
    const { keeps } = useFilters();
    const f = field(props.field);
    const start = Math.max(1, Math.round(Number(props.start) || 1));
    const [state, setState] = useSaved<{ qty: number; budget: number | null }>(`Calculator.${statementId}`, { qty: start, budget: null });
    if (!f) return null;
    const max = Math.max(start * 3, 10);
    const per = String(props.per || "unit");
    const rows = items(props.items)
      .flatMap((it) => (it.facts[f.key]?.num == null ? [] : [{ it, each: it.facts[f.key]!.num!, total: it.facts[f.key]!.num! * state.qty }]))
      .sort((a, b) => a.total - b.total);
    const fits = rows.filter((r) => state.budget == null || r.total <= state.budget);
    return (
      <Part title={props.title} aside={state.budget == null ? `${rows.length} priced` : `${fits.length} of ${rows.length} within budget`} data-part="calculator">
        <div className="grid grid-cols-1 gap-5 @xl:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between text-sm">
              <span>How many {per}s</span>
              <span className="text-2xl tabular-nums">{state.qty}</span>
            </div>
            <Slider thumbLabel={`How many ${per}s`} min={1} max={max} step={1} value={[state.qty]} onValueChange={([v]) => setState({ ...state, qty: v ?? 1 })} />
          </div>
          <label className="space-y-3 text-sm">
            <span className="block">Your budget{f.unit ? ` (${f.unit})` : ""}</span>
            <Input
              type="number"
              inputMode="numeric"
              placeholder="No limit"
              value={state.budget ?? ""}
              onChange={(e) => setState({ ...state, budget: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </label>
        </div>
        <ol className="mt-5 space-y-2">
          {rows.map(({ it, total }) => {
            const over = state.budget != null && total > state.budget;
            return (
              <li key={it.id} data-over={over ? "" : undefined} className={cn("flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl px-3 py-2.5 transition-opacity duration-200 surface-inset", (over || !keeps(it)) && "opacity-45")}>
                <span className="min-w-0">
                  <ItemName item={it} icon />
                  <span className="ml-2 text-xs text-muted-foreground">
                    <Value item={it} field={f} /> per {per}
                  </span>
                </span>
                <span className="flex items-baseline gap-2">
                  {over && <span className="text-xs text-destructive">over by {withUnit(Math.round(total - state.budget!), f.unit)}</span>}
                  <span className="text-lg tabular-nums" data-total="">
                    {withUnit(Math.round(total * 100) / 100, f.unit)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </Part>
    );
  },
});
