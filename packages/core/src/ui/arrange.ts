/** Which stops are on which day, in order. */
export interface DayStops {
  day: string;
  stops: string[];
}

/** The user's arrangement, brought up to date with the program's: gone stops dropped, new ones added where the program has them. */
export function arrange(program: DayStops[], saved: DayStops[] | null): DayStops[] {
  if (!saved) return program;
  const exists = new Set(program.flatMap((d) => d.stops));
  const placed = new Set(saved.filter((s) => program.some((d) => d.day === s.day)).flatMap((d) => d.stops));
  return program.map(({ day, stops }) => {
    const kept = saved.find((d) => d.day === day)?.stops.filter((s) => exists.has(s)) ?? [];
    return { day, stops: [...kept, ...stops.filter((s) => !placed.has(s))] };
  });
}

/** Move a stop to a day, before another stop or at the end. */
export function moveStop(days: DayStops[], stop: string, toDay: string, before: string | null): DayStops[] {
  if (stop === before) return days;
  return days.map(({ day, stops }) => {
    const rest = stops.filter((s) => s !== stop);
    if (day !== toDay) return { day, stops: rest };
    const at = before === null ? rest.length : rest.indexOf(before);
    return { day, stops: [...rest.slice(0, at), stop, ...rest.slice(at)] };
  });
}

/** One place earlier or later, crossing into the next day at the ends. Null when there's nowhere to go. */
export function nudge(days: DayStops[], stop: string, by: -1 | 1): DayStops[] | null {
  const d = days.findIndex((x) => x.stops.includes(stop));
  const { day, stops } = days[d]!;
  const n = stops.indexOf(stop);
  if (n + by >= 0 && n + by < stops.length) return moveStop(days, stop, day, by === -1 ? stops[n - 1]! : (stops[n + 2] ?? null));
  const next = days[d + by];
  return next ? moveStop(days, stop, next.day, by === -1 ? null : (next.stops[0] ?? null)) : null;
}
