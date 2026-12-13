export const planProgressKey = "origami:planProgress";
export type PlanProgress = { current: number; total: number };

export function planProgress(raw: unknown): PlanProgress | null {
  if (!raw || typeof raw !== "object") return null;
  const { current, total } = raw as Partial<PlanProgress>;
  if (typeof current !== "number" || typeof total !== "number" ||
      !Number.isInteger(current) || !Number.isInteger(total) || current < 0 ||
      total < 1 || total > 1_000_000 || current > total) return null;
  return { current, total };
}

// Only accept one unambiguous overall counter. Never infer a task count
// from source rows, the displayed day, a rounded percentage or a page of tasks.
export function displayedProgress(root: HTMLElement): PlanProgress | null {
  const counters = root.querySelectorAll("[data-plan-completed][data-plan-total]");
  if (counters.length) {
    if (counters.length !== 1) return null;
    const current = counters[0]!.getAttribute("data-plan-completed")!;
    const total = counters[0]!.getAttribute("data-plan-total")!;
    return /^\d+$/.test(current) && /^\d+$/.test(total) ? planProgress({ current: +current, total: +total }) : null;
  }
  const matches = [...root.innerText.slice(0, 3000).matchAll(/\b(\d+)\s*(?:of|\/)\s*(\d+)\s+(?:suggested\s+)?tasks?\b/gi)];
  if (matches.length !== 1) return null;
  return planProgress({ current: Number(matches[0]![1]), total: Number(matches[0]![2]) });
}
