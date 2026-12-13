export const planProgressKey = "origami:planProgress";
const units = ["problems", "topics", "days", "daysPercent"] as const;
type Unit = typeof units[number];
type Counter = { current: number; total: number; unit?: Unit };
export type PlanProgress = Counter & { alternatives?: Counter[] };

function counter(raw: unknown): Counter | null {
  if (!raw || typeof raw !== "object") return null;
  const { current, total, unit } = raw as Partial<Counter>;
  if (typeof current !== "number" || typeof total !== "number" ||
      !Number.isInteger(current) || !Number.isInteger(total) || current < 0 ||
      total < 1 || total > 1_000_000 || current > total) return null;
  if (unit === undefined) return { current, total };
  if (!units.includes(unit) || (unit === "daysPercent" && total !== 100)) return null;
  return { current, total, unit };
}

// Only pass bounded numeric summaries and known units across the desktop bridge.
export function planProgress(raw: unknown): PlanProgress | null {
  const first = counter(raw);
  if (!first) return null;
  const { alternatives } = raw as PlanProgress;
  if (alternatives === undefined) return first;
  if (!Array.isArray(alternatives) || alternatives.length > units.length) return null;
  const choices = [first];
  for (const value of alternatives) {
    const next = counter(value);
    if (!next?.unit || choices.some(c => c.unit === next.unit)) return null;
    choices.push(next);
  }
  return summary(choices);
}

function summary(choices: Counter[]): PlanProgress | null {
  const [first, ...alternatives] = choices;
  if (!first) return null;
  return alternatives.length ? { ...first, alternatives } : first;
}

// Older plans have labelled, independent totals. Don't combine problems and
// topics, reverse a rounded percentage into days, or count the source rows.
export function displayedProgress(root: HTMLElement): PlanProgress | null {
  const counters = root.querySelectorAll("[data-plan-completed][data-plan-total]");
  if (counters.length) {
    if (counters.length !== 1) return null;
    const current = counters[0]!.getAttribute("data-plan-completed")!;
    const total = counters[0]!.getAttribute("data-plan-total")!;
    return /^\d+$/.test(current) && /^\d+$/.test(total) ? counter({ current: +current, total: +total }) : null;
  }
  const text = root.innerText.slice(0, 3000).replace(/\s+/g, " ");
  const tasks = [...text.matchAll(/(?<![\d.,+\-])(\d+)\s*(?:of|\/)\s*(\d+)\s+(?:suggested\s+)?tasks?\b/gi)];
  if (tasks.length) return tasks.length === 1 ? counter({ current: +tasks[0]![1]!, total: +tasks[0]![2]! }) : null;
  const choices: Counter[] = [];
  const read = (unit: Unit, pattern: RegExp) => {
    const matches = [...text.matchAll(pattern)];
    if (matches.length !== 1) return;
    const match = matches[0]!;
    const value = counter({ unit, current: Number(match[1]), total: unit === "daysPercent" ? 100 : Number(match[2]) });
    if (value) choices.push(value);
  };
  read("problems", /\bproblems (?:done|solved|completed)\s*:?\s*(\d+)\s*(?:of|\/)\s*(\d+)\b(?![.,]\d)/gi);
  // Some study plans put the percentage directly above “12 / 150 problems”.
  // Require both values to agree so a daily target or source excerpt can't win.
  if (!choices.length && !/\bproblems (?:done|solved|completed)\b/i.test(text)) {
    const totals = [...text.matchAll(/(?<![\d.,+\-])(\d{1,3})\s*%\s*(\d+)\s*(?:of|\/)\s*(\d+)\s+problems\b/gi)];
    if (totals.length === 1) {
      const [, percent, current, total] = totals[0]!;
      const value = counter({ current: Number(current), total: Number(total), unit: "problems" });
      if (value && Math.round(value.current * 100 / value.total) === Number(percent)) choices.push(value);
    }
  }
  read("topics", /\btopics (?:mastered|done|completed)\s*:?\s*(\d+)\s*(?:of|\/)\s*(\d+)\b(?![.,]\d)/gi);
  read("days", /\bdays (?:done|completed)\s*:?\s*(\d+)\s*(?:of|\/)\s*(\d+)\b(?![.,]\d)/gi);
  if (!choices.some(c => c.unit === "days")) read("daysPercent", /\bdays (?:done|completed)\s*:?\s*(\d+)\s*%/gi);
  return summary(choices);
}
