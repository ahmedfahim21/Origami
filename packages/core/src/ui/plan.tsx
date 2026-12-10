import { defineComponent } from "@openuidev/react-lang";
import { ArrowDown, ArrowUp, GripVertical, Minus, Plus } from "lucide-react";
import { useState } from "react";

import { BudgetSpec, ChecklistSpec, ItinerarySpec } from "../openui/specs";
import { arrange, type DayStops, moveStop, nudge } from "./arrange";
import { idOf, ItemName, RichText, useApp, useSaved, Value } from "./context";
import { withUnit } from "./format";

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
    const board = arrange(
      days.map((d) => ({ day: d.key, stops: d.stops.map((s) => s.key) })),
      saved,
    );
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
      <div className="b-days">
        {board.map(({ day, stops: keys }) => (
          <section key={day} className={over === day ? "b-day b-over" : "b-day"} {...target(day, day, null)}>
            <h3>
              <RichText text={days.find((d) => d.key === day)!.label} />
            </h3>
            {keys.length === 0 && <p className="b-muted">Nothing yet. Drag something here.</p>}
            {keys.map((key) => {
              const stop = stops.get(key)!;
              const it = item(stop.item);
              const [up, down] = [nudge(board, key, -1), nudge(board, key, 1)];
              return (
                <div
                  key={key}
                  className={`b-stop${dragging === key ? " b-dragging" : ""}${over === key ? " b-over" : ""}`}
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
                  <GripVertical size={16} className="b-grip" aria-hidden />
                  <div>
                    <p className="b-row">
                      <span>{it && <ItemName item={it} />}</span>
                      <span className="b-muted">{stop.time}</span>
                    </p>
                    {stop.note && (
                      <p className="b-muted">
                        <RichText text={stop.note} />
                      </p>
                    )}
                  </div>
                  <span className="b-nudge">
                    <button type="button" aria-label="Move earlier" disabled={!up} onClick={() => up && setSaved(up)}>
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" aria-label="Move later" disabled={!down} onClick={() => down && setSaved(down)}>
                      <ArrowDown size={14} />
                    </button>
                  </span>
                </div>
              );
            })}
          </section>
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
      <section>
        <div className="b-row">
          <h3>{props.title}</h3>
          <span className="b-muted">
            {done} of {checks.length}
          </span>
        </div>
        <ul className="b-checks">
          {checks.map((c) => {
            const it = item(c.item);
            const on = ticked.includes(c.key);
            return (
              <li key={c.key} className={on ? "b-done" : undefined}>
                <label>
                  <input type="checkbox" checked={on} onChange={() => setTicked(on ? ticked.filter((k) => k !== c.key) : [...ticked, c.key])} />
                  <span>
                    <RichText text={c.text} />
                  </span>
                </label>
                {it && (
                  <span className="b-muted">
                    <ItemName item={it} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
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
      <section>
        <h3>{props.title}</h3>
        <ul className="b-budget">
          {lines.map((l) => (
            <li key={l.key}>
              <span>
                <ItemName item={l.item} />
                <span className="b-muted">
                  {" "}
                  {l.field.label} <Value item={l.item} field={l.field} />
                </span>
              </span>
              <span className="b-count">
                <button type="button" aria-label={`Fewer ${l.item.name}`} disabled={l.count === 0} onClick={() => setCounts({ ...counts, [l.key]: l.count - 1 })}>
                  <Minus size={14} />
                </button>
                <span>{l.count}</span>
                <button type="button" aria-label={`More ${l.item.name}`} onClick={() => setCounts({ ...counts, [l.key]: l.count + 1 })}>
                  <Plus size={14} />
                </button>
              </span>
              <span className="b-amount">{withUnit(l.price * l.count, l.field.unit)}</span>
            </li>
          ))}
        </ul>
        {[...totals].map(([unit, sum]) => (
          <p key={unit} className="b-row b-total">
            <span>Total</span>
            <span>{withUnit(sum, unit)}</span>
          </p>
        ))}
      </section>
    );
  },
});
