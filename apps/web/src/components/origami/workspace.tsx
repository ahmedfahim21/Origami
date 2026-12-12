"use client";

import { createLibrary, defineComponent, Renderer } from "@openuidev/react-lang";
import { taskProfile, parseSurface, type AppData, type Item } from "@origami/core";
import { ArrowDownUp, ChartNoAxesColumn, Check, Copy, Table2 } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { toast } from "sonner";
import { z } from "zod/v4";

import { Button } from "@/components/ui/button";
import { copyToClipboardWithMeta } from "@/components/ui/copy-button";

// The model controls the layout. All values come from verified extraction events.
const SourceContext = createContext<AppData | null>(null);

export function exportRows(data: AppData, rows: Item[], table: boolean): string {
  const fields = data.idea.fields.filter(f => rows.some(row => row.facts[f.key]?.confirmed));
  function cell(raw: string) {
    const text = raw.replace(/[\t\r\n]+/g, " ").trim();
    return table && /^[=+@-]/.test(text) ? "'" + text : text;
  }
  const values = rows.map(row => [row.name, ...fields.map(f => row.facts[f.key]?.confirmed ? row.facts[f.key].text : "")]);
  const headings = ["Item", ...fields.map(f => f.label)];
  if (table) return [headings, ...values].map(row => row.map(cell).join("\t")).join("\n");
  return [data.idea.title, ...values.map(row => row.map((v, i) => i === 0 ? "• " + cell(v) : v ? "  " + headings[i] + " — " + cell(v) : "").filter(Boolean).join("\n"))].join("\n");
}

const modes = z.enum(["list", "compare", "recall"]);
type Mode = z.infer<typeof modes>;

export function workspaceProgram(data: AppData) {
  const { surface, kind, fields } = data.idea;
  // Old saved tools only have the task kind. Never evaluate arbitrary app text or tools here.
  const match = parseSurface(surface, fields);
  const mode = match?.mode ?? ({ plan: "list", decide: "compare", learn: "recall" } as const)[kind];
  const field = fields.find(f => f.key === match?.field) ?? fields.find(f => f.better);
  return 'root = Workspace(' + JSON.stringify(mode) + ', ' + JSON.stringify(field?.key ?? "") + ')';
}

// Keep unlike units, ambiguous quotes and unverified values out of the visual scale.
export function comparisonScale(rows: Item[], key: string) {
  if (/\b(id|pin|pincode|postcode|zip|phone|year|latitude|longitude|serial|model|sku)\b/i.test(key)) return null;
  const values = new Map<string, number>();
  let unit: string | undefined;
  let maximum = 0;
  for (const row of rows) {
    const fact = row.facts[key];
    if (!fact?.confirmed || fact.alternatives?.length || fact.num == null || !Number.isFinite(fact.num)) continue;
    const match = fact.text.trim().match(/^([₹$£€]|INR|USD|EUR|GBP|Rs\.?)?\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%|\/\d+|[a-zA-Z]+)?$/);
    if (!match || fact.num !== Number(match[2]!.replaceAll(",", ""))) return null;
    const current = (match[1] ?? "") + (match[3] ?? "");
    if (unit !== undefined && current !== unit) return null;
    unit = current;
    maximum = Math.max(maximum, fact.num);
    values.set(row.id, fact.num);
  }
  const bound = unit === "%" ? 100 : unit?.startsWith("/") ? Number(unit.slice(1)) : undefined;
  if (values.size < 2 || maximum <= 0 || (bound !== undefined && (!Number.isFinite(bound) || bound < maximum))) return null;
  return { values, maximum: bound ?? maximum };
}

function WorkspaceRows({ mode, field }: { mode: Mode; field: string }) {
  const data = useContext(SourceContext)!;
  const [picked, setPicked] = useState<string[]>([]);
  const [sort, setSort] = useState(field);
  const [reverse, setReverse] = useState(false);
  const [reveal, setReveal] = useState<string[]>([]);
  const key = (row: Item) => JSON.stringify([row.tabId, row.name]);
  const rows = data.items.filter(row => Object.values(row.facts).some(f => f.confirmed));
  const fields = data.idea.fields.filter(f => rows.some(row => row.facts[f.key]?.confirmed));
  const profile = taskProfile(data);
  const by = mode === "compare" && fields.find(f => f.key === sort);
  if (by) {
    const direction = (by.better === "higher" ? -1 : 1) * (reverse ? -1 : 1);
    rows.sort((a, b) => {
      const x = a.facts[by.key], y = b.facts[by.key];
      if (!x?.confirmed || !y?.confirmed) return Number(!!y?.confirmed) - Number(!!x?.confirmed);
      if (by.kind === "number") {
        if (x.num === null || y.num === null) return Number(x.num === null) - Number(y.num === null);
        return (x.num - y.num) * direction;
      }
      return x.text.localeCompare(y.text, undefined, { numeric: true }) * direction;
    });
  }
  const axis = by || (mode === "compare" && fields.find(f => f.kind === "number"));
  const scale = axis && axis.kind === "number" ? comparisonScale(rows, axis.key) : null;
  const selected = rows.filter(row => picked.includes(key(row)));
  const targets = selected.length ? selected : rows;
  async function copy(table: boolean) {
    if (await copyToClipboardWithMeta(exportRows(data, targets, table))) toast.success("Copied " + targets.length + (targets.length === 1 ? " item" : " items"));
    else toast.error("Clipboard access failed. Select and copy the text directly.");
  }
  if (!rows.length) return <p className="p-4 text-sm">No verified values yet.</p>;
  return <section aria-label="Verified results" className="min-w-0 overflow-hidden rounded-2xl border bg-card text-sm">
    <div className="flex flex-wrap items-center gap-2 p-3">
      <span className="text-xs text-muted-foreground">{profile.name}</span>
      <span className="mr-auto pl-1 text-muted-foreground" role="status">{selected.length ? selected.length + " selected" : rows.length + " verified"}</span>
      {mode === "compare" && fields.length > 0 && <>
        <select className="max-w-36 truncate rounded-lg border bg-background p-1.5 text-xs" aria-label="Sort results" value={by ? sort : ""} onChange={e => { setSort(e.target.value); setReverse(false); }}>
          <option value="">Source order</option>
          {fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
        {by && <Button size="icon-sm" variant="ghost" aria-label="Reverse order" onClick={() => setReverse(!reverse)}><ArrowDownUp /></Button>}
      </>}
      <Button size="sm" variant="outline" onClick={() => copy(false)}><Copy /> Copy</Button>
      <Button size="sm" variant="outline" title="Paste into Numbers or Excel" onClick={() => copy(true)}><Table2 /> Copy table</Button>
    </div>
    {axis && scale && <div className="flex items-center gap-2 border-t px-4 pt-3 pb-2 text-xs text-muted-foreground">
      <ChartNoAxesColumn aria-hidden className="size-4" />
      <span>{axis.label}{axis.unit && !axis.label.includes(axis.unit) ? " · " + axis.unit : ""}</span>
      <span className="ml-auto tabular-nums">0 – {scale.maximum.toLocaleString("en-IN")}</span>
    </div>}
    <div className="max-h-80 divide-y overflow-auto border-t">
      {rows.map(row => {
        const id = key(row), active = picked.includes(id), showing = reveal.includes(id);
        const value = scale?.values.get(row.id);
        const details = fields.filter(f => row.facts[f.key]?.confirmed && !(axis && value !== undefined && axis.key === f.key)).sort((a,b) => Number(b.key === field) - Number(a.key === field));
        return <article key={row.id + id} className="flex items-start gap-3 px-4 py-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          <input type="checkbox" className="mt-1 size-4 shrink-0" aria-label={"Select " + row.name} checked={active} onChange={() => setPicked(active ? picked.filter(k => k !== id) : [...picked,id])} />
          {mode === "compare" && row.image?.startsWith("https://") &&
            <img loading="lazy" src={row.image} alt="" referrerPolicy="no-referrer" className="size-12 rounded-lg bg-muted object-contain"
              onError={e => { e.currentTarget.hidden = true; }} />}
          <div className="min-w-0 flex-1 wrap-anywhere">
            <div className="flex items-start justify-between gap-3">
              <span>{row.name}</span>
              {axis && value !== undefined && <span className="shrink-0 tabular-nums" title={row.facts[axis.key].quote ?? undefined}>{row.facts[axis.key].text}</span>}
              {mode === "recall" && <Button size="sm" variant="secondary" aria-expanded={showing} onClick={() => setReveal(showing ? reveal.filter(k => k !== id) : [...reveal,id])}>{showing ? "Hide" : "Reveal"}</Button>}
            </div>
            {axis && scale && value !== undefined &&
              <div role="meter" aria-label={axis.label + " for " + row.name} aria-valuenow={value} aria-valuemin={0}
                aria-valuemax={scale.maximum} aria-valuetext={row.facts[axis.key].text} className="my-2 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full origin-left rounded-full bg-chart-1 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
                  style={{ transform: "scaleX(" + value / scale.maximum + ")" }} />
              </div>}
            {details.length > 0 && (mode !== "recall" || showing) && <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs leading-relaxed">
              {details.map(f => <div key={f.key} title={row.facts[f.key].quote ?? undefined}>
                <dt className="inline text-muted-foreground">{f.label} </dt>
                <dd className="inline tabular-nums">{row.facts[f.key].text}
                  {row.facts[f.key].alternatives?.map(a => <span key={a.tabId} className="text-amber-700 dark:text-amber-300"> / {a.text}</span>)}
                  {row.facts[f.key].was && <span className="text-muted-foreground"> · was {row.facts[f.key].was}</span>}
                </dd>
              </div>)}
            </dl>}
          </div>
          {active && <Check className="size-4 text-good" />}
        </article>;
      })}
    </div>
  </section>;
}

const workspace = defineComponent({
  name: "Workspace",
  description: "Sort verified comparisons, collect action items or reveal answers.",
  props: z.object({ mode: modes, field: z.string() }),
  component: ({ props }) => <WorkspaceRows {...props} />,
});
const library = createLibrary({ components: [workspace], root: "Workspace" });

export function LiveWorkspace({ data }: { data: AppData }) {
  return <SourceContext.Provider value={data}>
    <Renderer library={library} response={workspaceProgram(data)} isStreaming={false} onError={errors => console.error("Origami workspace", errors)} />
  </SourceContext.Provider>;
}
