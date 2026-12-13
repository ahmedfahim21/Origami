// Times are fractions of the distance the laptop stays pinned, in either direction.
export function frame(at: number, reduced: boolean) {
  const progress = Math.max(0, Math.min(1, at));
  const fade = (start: number, end: number) => {
    const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return reduced ? Number(t >= .5) : t * t * (3 - 2 * t);
  };
  const open = fade(.08, .23);
  const build = fade(.32, .46);
  const complete = fade(.54, .64);
  const publish = fade(.72, .88);
  return {
    open, build, complete, publish,
    stage: open < .5 ? 0 : build < .5 ? 1 : publish < .5 ? 2 : 3,
  };
}
