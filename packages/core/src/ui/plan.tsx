"use client";

import { defineComponent } from "@openuidev/react-lang";
import { cn } from "cn";
import { ArrowDown, ArrowUp, Clock, GripVertical, Minus, Plus } from "lucide-react";
import { useState } from "react";

import { BudgetSpec, ChecklistSpec, ItinerarySpec } from "../openui/specs";
import { arrange, type DayStops, moveStop, nudge, retime } from "./arrange";
import { idOf, ItemName, Part, RichText, useApp, useSaved, Value } from "./context";
import { withUnit } from "./format";
import { Button } from "./kit/button";
import { Checkbox } from "./kit/checkbox";
import { Progress } from "./kit/progress";
import { Separator } from "./kit/separator";

export const Itinerary = defineComponent({
  ...ItinerarySpec,
  component: function ItineraryView({ props, statementId }) {
    const { item } = useApp();
    const [saved, setSaved] = useSaved<DayStops[] | null>(`Itinerary.${statementId}`, null);
    const [dragging, setDragging] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);

    const days = (props.days ?? []).map((d, n) => ({
      key: idOf(d) ?? `d${n}`,
      label: d.props.label,
      stops: (d.props.stops ?? []).map((s, m) => ({ key: idOf(s) ?? `d${n}.${m}`, ...s.props })),
    }));
    const stops = new Map(days.flatMap((d) => d.stops.map((s) => [s.key, s])));
    const program = days.map((d) => ({ day: d.key, stops: d.stops.map((s) => s.key) }));
    const board = arrange(program, saved);
    const timeAt = retime(program, board, (key) => stops.get(key)?.time ?? "");
    const drop = (day: string, before: string | null) => {
      if (dragging) setSaved(moveStop(board, dragging, day, before));
      setDragging(null);
      setOver(null);
    };
    const target = (id: string, day: string, before: string | null) => ({
      onDragOver: (e: React.DragEvent) => {
        if (!dragging) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(id);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        drop(day, before);
      },
    });
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4">
        {board.map(({ day, stops: keys }, n) => (
          <Part
            key={day}
            data-day=""
            title={
              <span className="flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded-full bg-brand text-xs text-brand-foreground tabular-nums">{n + 1}</span>
                <RichText text={days.find((d) => d.key === day)!.label} />
              </span>
            }
            className={cn("p-4 transition-colors", over === day && "border-brand bg-brand/[0.04]")}
            {...target(day, day, null)}
          >
            <div className="space-y-2">
              {keys.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nothing yet. Drag something here.</p>}
              {keys.map((key) => {
                const stop = stops.get(key)!;
                const it = item(stop.item);
                const [up, down] = [nudge(board, key, -1), nudge(board, key, 1)];
                return (
                  <div
                    key={key}
                    data-stop=""
                    className={cn(
                      "group flex items-start gap-2 rounded-lg border bg-background p-2.5 transition-[box-shadow,opacity,border-color]",
                      dragging === key && "opacity-40",
                      over === key && "border-t-2 border-t-brand",
                    )}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(key);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    {...target(key, day, key)}
                  >
                    <GripVertical className="mt-0.5 size-4 shrink-0 cursor-grab text-muted-foreground/60 active:cursor-grabbing" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-sm">{it && <ItemName item={it} />}</span>
                        {timeAt.get(key) ? (
                          <span
                            data-time=""
                            title={timeAt.get(key) !== stop.time && stop.time ? `Was ${stop.time} before you moved it` : undefined}
                            className={cn("inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors", timeAt.get(key) !== stop.time && "text-brand")}
                          >
                            <Clock className="size-3" aria-hidden />
                            {timeAt.get(key)}
                          </span>
                        ) : (
                          stop.time && <span className="shrink-0 text-xs text-muted-foreground">Any time</span>
                        )}
                      </div>
                      {stop.note && (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          <RichText text={stop.note} />
                        </p>
                      )}
                    </div>
                    <span className="flex flex-col opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button variant="ghost" size="icon-xs" aria-label="Move earlier" disabled={!up} onClick={() => up && setSaved(up)}>
                        <ArrowUp />
                      </Button>
                      <Button variant="ghost" size="icon-xs" aria-label="Move later" disabled={!down} onClick={() => down && setSaved(down)}>
                        <ArrowDown />
                      </Button>
                    </span>
                  </div>
                );
              })}
            </div>
          </Part>
        ))}
      </div>
    );
  },
});

export const Checklist = defineComponent({
  ...ChecklistSpec,
  component: function ChecklistView({ props, statementId }) {
    const { item } = useApp();
    const [ticked, setTicked] = useSaved<string[]>(`Checklist.${statementId}`, []);
    const checks = (props.checks ?? []).map((c, n) => ({ key: idOf(c) ?? String(n), ...c.props }));
    const done = checks.filter((c) => ticked.includes(c.key)).length;
    return (
      <Part title={props.title} aside={`${done} of ${checks.length}`}>
        <Progress value={checks.length ? (done / checks.length) * 100 : 0} className="mb-3" aria-label="Done" />
        <ul className="divide-y">
          {checks.map((c) => {
            const it = item(c.item);
            const on = ticked.includes(c.key);
            const id = `c-${statementId}-${c.key}`;
            return (
              <li key={c.key} className="flex items-start gap-3 py-2.5">
                <Checkbox id={id} checked={on} className="mt-0.5" onCheckedChange={() => setTicked(on ? ticked.filter((k) => k !== c.key) : [...ticked, c.key])} />
                <label htmlFor={id} className={cn("flex-1 text-sm leading-snug transition-colors", on && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                  <RichText text={c.text} />
                </label>
                {it && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <ItemName item={it} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Part>
    );
  },
});

export const Budget = defineComponent({
  ...BudgetSpec,
  component: function BudgetView({ props, statementId }) {
    const { item, field } = useApp();
    const [counts, setCounts] = useSaved<Record<string, number>>(`Budget.${statementId}`, {});
    const lines = (props.lines ?? []).flatMap((l, n) => {
      const it = item(l.props.item);
      const f = field(l.props.field);
      const price = f && it?.facts[f.key]?.num;
      if (!it || !f || price == null) return [];
      const key = idOf(l) ?? String(n);
      return [{ key, item: it, field: f, price, count: counts[key] ?? Math.max(0, Number(l.props.quantity) || 0) }];
    });
    const totals = new Map<string | null, number>();
    for (const l of lines) totals.set(l.field.unit, (totals.get(l.field.unit) ?? 0) + l.price * l.count);
    return (
      <Part title={props.title}>
        <ul className="divide-y">
          {lines.map((l) => (
            <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto_6rem] items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0">
                <ItemName item={l.item} icon />
                <span className="block text-xs text-muted-foreground">
                  {l.field.label} <Value item={l.item} field={l.field} />
                </span>
              </span>
              <span className="flex items-center gap-1">
                <Button variant="outline" size="icon-xs" aria-label={`Fewer ${l.item.name}`} disabled={l.count === 0} onClick={() => setCounts({ ...counts, [l.key]: l.count - 1 })}>
                  <Minus />
                </Button>
                <span className="w-6 text-center tabular-nums">{l.count}</span>
                <Button variant="outline" size="icon-xs" aria-label={`More ${l.item.name}`} onClick={() => setCounts({ ...counts, [l.key]: l.count + 1 })}>
                  <Plus />
                </Button>
              </span>
              <span className="text-right tabular-nums">{withUnit(l.price * l.count, l.field.unit)}</span>
            </li>
          ))}
        </ul>
        <Separator className="my-2" />
        {[...totals].map(([unit, sum]) => (
          <p key={unit} data-total="" className="flex items-baseline justify-between pt-1 text-lg">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="tabular-nums">{withUnit(sum, unit)}</span>
          </p>
        ))}
      </Part>
    );
  },
});
