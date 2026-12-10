import { defineComponent } from "@openuidev/react-lang";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { CompareTableSpec, RankerSpec, TakeSpec } from "../openui/specs";
import type { Field, Item } from "../types";
import { ItemName, RichText, useApp, useSaved, Value } from "./context";
import { rank } from "./rank";

export const Take = defineComponent({
  ...TakeSpec,
  component: ({ props }) => (
    <aside className="b-take">
      <p className="b-label">The AI's opinion</p>
      <p>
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
      if (!still && was !== undefined && was !== top) row.animate([{ transform: `translateY(${was - top}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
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
    const ranked = rank(items(props.items), criteria);
    const inPlay = ranked.filter((r) => r.ruledOut.length === 0).length;
    return (
      <section className="b-ranker">
        <div className="b-controls">
          <p className="b-label">What matters to you</p>
          {criteria.map(({ field: f, weight, limit }) => (
            <div key={f.key} className="b-criterion">
              <label>
                <span className="b-row">
                  <span>{f.label}</span>
                  <span className="b-muted">{weight === 0 ? "ignored" : f.better === "lower" ? "lower is better" : "higher is better"}</span>
                </span>
                <input type="range" min={0} max={5} step={1} value={weight} onChange={(e) => setChoices({ ...choices, weights: { ...choices.weights, [f.key]: Number(e.target.value) } })} />
              </label>
              <label className="b-row b-muted">
                <span>
                  Rule out {f.better === "lower" ? "above" : "below"}
                  {f.unit && ` (${f.unit})`}
                </span>
                <input
                  type="number"
                  className="b-limit"
                  value={limit ?? ""}
                  placeholder="any"
                  aria-label={`Rule out ${f.label} ${f.better === "lower" ? "above" : "below"}`}
                  onChange={(e) => setChoices({ ...choices, limits: { ...choices.limits, [f.key]: e.target.value === "" ? null : Number(e.target.value) } })}
                />
              </label>
            </div>
          ))}
        </div>
        <ol className="b-ranking">
          {ranked.map(({ item, score, missing, ruledOut }, n) => (
            <li key={item.id} ref={slide(item.id)} className={ruledOut.length ? "b-out" : undefined}>
              <span className="b-place">{n < inPlay ? n + 1 : "–"}</span>
              <div>
                <div className="b-row">
                  <span className="b-name">
                    <ItemName item={item} />
                  </span>
                  <span className="b-muted">{Math.round(score * 100)} of 100</span>
                </div>
                <div className="b-bar">
                  <span style={{ width: `${score * 100}%` }} />
                </div>
                <dl className="b-facts">
                  {criteria.map(({ field: f }) => (
                    <div key={f.key}>
                      <dt>{f.label}</dt>
                      <dd>
                        <Value item={item} field={f} />
                      </dd>
                    </div>
                  ))}
                </dl>
                {ruledOut.length > 0 && <p className="b-note">Ruled out on {ruledOut.map((f) => f.label.toLowerCase()).join(" and ")}</p>}
                {missing.length > 0 && <p className="b-note">No usable number for {missing.map((f) => f.label.toLowerCase()).join(" or ")}, so it counts as average</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>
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
    const all = items(props.items);
    const header = (key: string, label: string) => {
      const on = sort?.key === key;
      return (
        <th key={key} scope="col" aria-sort={on ? (sort.up ? "ascending" : "descending") : "none"}>
          <button type="button" onClick={() => setSort(!on ? { key, up: true } : sort.up ? { key, up: false } : null)}>
            {label}
            {on && (sort.up ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}
          </button>
        </th>
      );
    };
    return (
      <div className="b-scroll">
        <table className="b-table">
          <thead>
            <tr>
              {header("", data.idea.item.replace(/^./, (c) => c.toUpperCase()))}
              {fields.map((f) => header(f.key, f.unit && !f.label.includes(f.unit) && !/^years?$/i.test(f.unit) ? `${f.label} (${f.unit})` : f.label))}
            </tr>
          </thead>
          <tbody>
            {inOrder(all, fields, sort).map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <ItemName item={item} />
                </th>
                {fields.map((f) => (
                  <td key={f.key} className={item.facts[f.key]?.num != null && item.facts[f.key]!.num === best(f, all) ? "b-best" : undefined}>
                    <Value item={item} field={f} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
});

