import type { AppData, Fact } from "@origami/core";

/** The app on the landing page: real components, sample values (labelled as such where it's shown). */

const fact = (text: string, num: number, tab: string, quote: string): Fact => ({ text, num, blockIds: [`${tab}.1`], quote, confirmed: true });

export const DEMO_DATA: AppData = {
  idea: {
    kind: "decide",
    title: "Which laptop for college",
    pitch: "Rank three laptops by what matters to you",
    item: "laptop",
    fields: [
      { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" },
      { key: "battery", label: "Battery", kind: "number", unit: "h", better: "higher" },
      { key: "weight", label: "Weight", kind: "number", unit: "kg", better: "lower" },
    ],
  },
  tabs: [
    { id: "t1", url: "https://example.com/aero-14", title: "Aero 14" },
    { id: "t2", url: "https://example.com/zen-13", title: "Zen 13" },
    { id: "t3", url: "https://example.com/forge-16", title: "Forge 16" },
  ],
  items: [
    { id: "i1", tabId: "t1", name: "Aero 14", facts: { price: fact("₹1,04,990", 104990, "t1", "Aero 14 at ₹1,04,990"), battery: fact("14 h", 14, "t1", "up to 14 h of battery"), weight: fact("1.2 kg", 1.2, "t1", "weighs 1.2 kg") } },
    { id: "i2", tabId: "t2", name: "Zen 13", facts: { price: fact("₹84,990", 84990, "t2", "Zen 13 for ₹84,990"), battery: fact("18 h", 18, "t2", "18 h battery life"), weight: fact("1.3 kg", 1.3, "t2", "1.3 kg light") } },
    { id: "i3", tabId: "t3", name: "Forge 16", facts: { price: fact("₹1,39,990", 139990, "t3", "₹1,39,990 launch price"), battery: fact("9 h", 9, "t3", "about 9 h on battery"), weight: fact("2.1 kg", 2.1, "t3", "2.1 kg") } },
  ],
};

/**
 * A sample app written the way Claude writes them (React on the catalog, values read through
 * origami), so the landing page shows the real thing: drag a weight and it re-ranks.
 */
export const DEMO_CODE = `import { useMemo } from "react";
import { motion, LayoutGroup, useReducedMotion } from "motion/react";
import { useApp, Fact, num, useSaved } from "origami";
import { Slider } from "@/components/ui/slider";
import { RollingNumber } from "@/components/ui/rolling-number";

const EASE = [0.23, 1, 0.32, 1];

export default function App() {
  const { idea, fields, items } = useApp();
  const reduce = useReducedMotion();
  const [weights, setWeights] = useSaved("weights", { price: 5, battery: 4, weight: 2 });

  const ranked = useMemo(() => {
    const range = (key) => {
      const vals = items.map((i) => num(i, key)).filter((v) => v !== null);
      return [Math.min(...vals), Math.max(...vals)];
    };
    const total = fields.reduce((s, f) => s + (weights[f.key] ?? 0), 0) || 1;
    return items
      .map((item) => {
        let score = 0;
        for (const f of fields) {
          const v = num(item, f.key);
          if (v === null) continue;
          const [lo, hi] = range(f.key);
          const t = hi === lo ? 1 : (v - lo) / (hi - lo);
          score += (f.better === "lower" ? 1 - t : t) * (weights[f.key] ?? 0);
        }
        return { item, score: Math.round((score / total) * 100) };
      })
      .sort((a, b) => b.score - a.score);
  }, [items, fields, weights]);

  const top = ranked[0];
  const active = fields.some((f) => weights[f.key] > 0);
  const tied = top.score === ranked[1]?.score;
  return (
    <div className="grid gap-6 p-3 md:grid-cols-[240px_minmax(0,1fr)] md:p-8">
      <section className="space-y-5">
        <p className="text-sm text-muted-foreground">Adjust your priorities</p>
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
          className="rounded-2xl bg-blueberry p-5 text-blueberry-ink"
        >
          <p className="text-sm">{!active ? "No priorities selected" : tied ? "Equal match" : "Best for your priorities"}</p>
          <div className="mt-1 flex items-end justify-between gap-4">
            <h3 className="text-3xl tracking-tight">{!active ? "Move a slider to rank" : tied ? "Top picks tied" : top.item.name}</h3>
            <span className="text-4xl tabular-nums"><RollingNumber value={top.score} /></span>
          </div>
        </motion.div>
        <LayoutGroup>
          {ranked.map(({ item, score }, i) => (
            <motion.div
              layout={!reduce}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              key={item.id}
              className="flex items-center gap-2 rounded-2xl bg-card p-3 sm:gap-4 sm:p-4"
            >
              <span className="w-5 text-sm text-muted-foreground tabular-nums">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate">{item.name}</p>
                <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {fields.map((f) => <Fact key={f.key} item={item} field={f.key} />)}
                </p>
              </div>
              <span className="text-sm tabular-nums">{score}</span>
            </motion.div>
          ))}
        </LayoutGroup>
      </section>
    </div>
  );
}
`;
