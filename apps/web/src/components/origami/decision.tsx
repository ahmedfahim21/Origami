"use client";

import type { AppData } from "@origami/core";
import { Pin, X } from "lucide-react";
import { useState } from "react";
import { columnValue, enterValue, removeColumn, type Decision } from "@/lib/client/decision";
import { EvidenceDialog, evidenceFor, type Evidence } from "./evidence";
import { openWebSource } from "./sources-sheet";

type Props = {
  decision: Decision;
  data: AppData;
  update: (next: Decision) => void;
  disabled?: boolean;
  demo?: boolean;
};

export function ResultPin({ decision, data, update, disabled }: Props) {
  const pinned = data.items.find(item => item.id === decision.pin);
  return <label className="mr-auto inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-sm focus-within:ring-2 focus-within:ring-ring">
    <Pin aria-hidden className={pinned ? "size-3.5 fill-current text-chart-1" : "size-3.5 text-muted-foreground"} />
    <select disabled={disabled} aria-label="Pin a result" value={pinned?.id ?? ""}
      onChange={event => update({ ...decision, pin: event.target.value || null })}
      className="h-8 max-w-56 truncate bg-transparent outline-none">
      <option value="">{pinned ? "Unpin result" : "Pin a result"}</option>
      {data.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </label>;
}

export function ComparisonColumns({ decision, data, update, disabled, demo }: Props) {
  const [evidence, setEvidence] = useState<Evidence>();
  if (!decision.columns.length) return null;
  const rows = [...data.items].sort((a,b) => Number(b.id === decision.pin) - Number(a.id === decision.pin));
  return <section aria-label="Additional criteria" className="mb-4 overflow-hidden rounded-2xl border bg-card motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
    <EvidenceDialog evidence={evidence} close={() => setEvidence(undefined)} open={openWebSource} />
    <div className="max-h-64 overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-card text-xs text-muted-foreground"><tr>
          <th className="px-4 py-2 font-normal">Result</th>
          {decision.columns.map(column => <th key={column.label} className="min-w-40 px-3 py-1 font-normal">
            <div className="flex items-center justify-between gap-2">
              {column.label}
              <button type="button" disabled={disabled} className="rounded-md p-2 hover:bg-muted" aria-label={"Remove " + column.label}
                onClick={() => update(removeColumn(decision, column.label))}><X className="size-3.5" /></button>
            </div>
          </th>)}
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className={row.id === decision.pin ? "border-t bg-chart-1/5" : "border-t"}>
          <th scope="row" className="min-w-36 px-4 py-2 font-normal">{row.id === decision.pin && <Pin aria-label="Pinned" className="mr-2 inline size-3.5 text-chart-1" />}{row.name}</th>
          {decision.columns.map(column => {
            const value = columnValue(data, row, column);
            const source = value.source && evidenceFor(data, row, value.source);
            return <td key={column.label} className="px-3 py-1 tabular-nums">
              {source ? <button className="underline decoration-dotted underline-offset-4" onClick={() => setEvidence(source)}>{source.value}</button>
                : value.source ? value.text :
                <input disabled={disabled} key={value.text} aria-label={row.name + " · " + column.label} className="w-full min-w-32 rounded-md border border-transparent bg-transparent px-2 py-1 placeholder:text-muted-foreground hover:border-border focus:bg-background"
                  defaultValue={column.entries[row.id] ?? ""} placeholder="Unknown" maxLength={80}
                  onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  onBlur={e => update(enterValue(decision, column.label, row.id, e.currentTarget.value))} />}
            </td>;
          })}</tr>)}</tbody>
      </table>
    </div>
    <p className="border-t px-4 py-2 text-xs text-muted-foreground">Click an unknown value to fill it in. {demo ? "Demo entries reset when you reload." : "Your entries are private and don’t affect the ranking."}</p>
  </section>;
}
