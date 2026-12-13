// Fractions of the pinned scroll distance, independent of frame rate and direction.
export function frame(at: number, reduced: boolean) {
  const progress = Math.max(0, Math.min(1, at));
  const fade = (start: number, end: number) => {
    const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return reduced ? Number(t >= .5) : t * t * (3 - 2 * t);
  };
  const stage = [.09, .22, .35, .54, .655, .765, .91].filter(t => progress >= t).length;
  const checked = Number(progress >= .275) + Number(progress >= .33);
  const days = Number(progress >= .35) + Number(progress >= .415) + Number(progress >= .475);
  return {
    stage, checked, days,
    open: fade(.065, .115),
    build: fade(.195, .245),
    editor: fade(.63, .68),
    placed: fade(.74, .79),
    complete: fade(.81, .84),
    sync: fade(.85, .88),
    finish: fade(.885, .935),
  };
}
