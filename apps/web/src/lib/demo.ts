import type { AppData, Fact } from "@origami/core";

/** The app on the landing page: real components, sample values (labelled as such where it's shown). */

// Personal preferences in a sample student's notes. These aren't institutional statistics.
const rating = (key: string, value: number, tab: string): Fact => ({
  text: value + "/5", num: value, blockIds: [tab + ".1"], quote: key + " " + value + "/5", confirmed: true,
});
const choices = [
  { name: "IIT Madras", branch: "Civil", interest: 3, budget: 4, location: 5 },
  { name: "NIT Trichy", branch: "ECE", interest: 4, budget: 5, location: 3 },
  { name: "BITS Pilani", branch: "CSE", interest: 5, budget: 2, location: 2 },
];
export const DEMO_DATA: AppData = {
  idea: {
    kind: "decide", title: "College finder", pitch: "Compare three engineering offers by your priorities", item: "college",
    fields: [
      { key: "interest", label: "Branch interest", kind: "number", unit: "/5", better: "higher" },
      { key: "budget", label: "Budget fit", kind: "number", unit: "/5", better: "higher" },
      { key: "location", label: "Location", kind: "number", unit: "/5", better: "higher" },
    ],
  },
  tabs: choices.map(({ name }, i) => ({ id: "t" + i, url: "origami-window://app/Notes/choice" + i, title: name + " · Sample ratings" })),
  items: choices.map(({ name, branch, interest, budget, location }, i) => {
    const tabId = "t" + i;
    return {
      id: "i" + i, tabId, name: name + " · " + branch,
      facts: { interest: rating("Branch interest", interest, tabId), budget: rating("Budget fit", budget, tabId), location: rating("Location", location, tabId) },
    };
  }),
};

/**
 * A sample app written the way Claude writes them (React on the catalog, values read through
 * origami), so the landing page shows the real thing: drag a weight and it re-ranks.
 */
export const DEMO_CODE = `import { useMemo } from "react";
import { motion, LayoutGroup, useReducedMotion } from "motion/react";
import { AppVisual, useApp, num, useSaved } from "origami";
import { Slider } from "@/components/ui/slider";
import { RollingNumber } from "@/components/ui/rolling-number";

const EASE = [0.23, 1, 0.32, 1];

export default function App() {
  const { fields, items } = useApp();
  const reduce = useReducedMotion();
  const defaults = { interest: 5, budget: 4, location: 2 };
  const [weights, setWeights] = useSaved("weights", defaults);
  const [ratings, setRatings] = useSaved("ratings", {});
  const rating = (item, key) => ratings[item.id + key] ?? num(item, key);
  const total = fields.reduce((s, f) => s + weights[f.key], 0);
  const ranked = useMemo(() => items.map(item => {
    const sum = fields.reduce((s, f) => s + weights[f.key] * rating(item, f.key), 0);
    return { item, score: total ? Math.round(sum * 20 / total) : 0, sum };
  }).sort((a, b) => b.sum - a.sum), [items, fields, weights, ratings, total]);

  const top = ranked[0];
  const active = fields.some((f) => weights[f.key] > 0);
  const tied = top.sum === ranked[1]?.sum;
  return (
    <div className="grid gap-6 p-2 md:grid-cols-[260px_minmax(0,1fr)] md:p-5">
      <section className="space-y-4">
        <AppVisual className="h-32" />
        <div className="flex items-center justify-between">
          <h3 className="text-xl tracking-tight">College finder</h3>
          <button className="text-xs underline underline-offset-4 disabled:opacity-40" disabled={!Object.keys(ratings).length && fields.every(f => weights[f.key] === defaults[f.key])} onClick={() => { setWeights(defaults); setRatings({}); }}>Reset</button>
        </div>
        <p className="text-sm text-muted-foreground">How much does each factor matter to you?</p>
        {fields.map((f) => (
          <div key={f.key} className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>{f.label}</span>
              <span className="text-muted-foreground tabular-nums">{weights[f.key]}</span>
            </div>
            <Slider aria-label={f.label} value={[weights[f.key]]} min={0} max={5} step={1} onValueChange={([v]) => setWeights({ ...weights, [f.key]: v })} />
          </div>
        ))}
      </section>
      <section className="space-y-3">
        <motion.div
          key={top.item.id}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.22, ease: EASE }}
          aria-live="polite" className="rounded-2xl bg-blueberry p-4 text-blueberry-ink"
        >
          <p className="text-sm">{!active ? "No priorities selected" : tied ? "Equal match" : "Best fit · score out of 100"}</p>
          <div className="mt-1 flex items-end justify-between gap-4">
            <h3 className="text-xl tracking-tight sm:text-2xl">{!active ? "Move a slider to rank" : tied ? "Top picks tied" : top.item.name}</h3>
            <span className="text-3xl tabular-nums">{active && <RollingNumber value={top.score} />}</span>
          </div>
        </motion.div>
        <p className="text-xs text-muted-foreground">Sample personal ratings. Change any score from 1 (poor fit) to 5 (ideal).</p>
        <LayoutGroup>
          {ranked.map(({ item, score }, i) => (
            <motion.div
              layout={!reduce}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              key={item.id}
              className="flex items-center gap-2 rounded-2xl bg-card p-3 sm:gap-4"
            >
              <span className="w-5 text-sm text-muted-foreground tabular-nums">{active && ranked.findIndex(r => r.sum === ranked[i].sum) + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate">{item.name}</p>
                {active && <div role="meter" aria-label={item.name + " fit"} aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}
                  className="my-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full origin-left rounded-full bg-chart-1 motion-safe:transition-transform motion-safe:duration-200"
                    style={{ transform: "scaleX(" + score / 100 + ")" }} />
                </div>}
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {fields.map((f) => <label key={f.key} className="flex items-center gap-1">
                    {f.label}
                    <select aria-label={item.name + " " + f.label} className="rounded-md bg-muted p-1 text-foreground"
                      value={rating(item, f.key)} onChange={e => setRatings({ ...ratings, [item.id + f.key]: Number(e.target.value) })}>
                      {[1,2,3,4,5].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>)}
                </div>
              </div>
              <span className="text-sm tabular-nums">{active && score}</span>
            </motion.div>
          ))}
        </LayoutGroup>
      </section>
    </div>
  );
}
`;

/** Prices in paise. Accept copied Indian currency without accidentally turning ₹100.50 into ₹10,050. */
export function offerInPaise(raw: string) {
  const value = raw.trim().replace(/^₹\s*/, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.replaceAll(",", "").split(".");
  const paise = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}
