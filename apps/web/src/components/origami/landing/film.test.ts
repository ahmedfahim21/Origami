import { expect, it } from "vitest";
import { frame } from "./film";

it("checks both sources, fills in the days and saves before publishing", () => {
  const times = [0, .15, .25, .3, .34, .38, .45, .5, .59, .71, .8, .84, .88, 1];
  for (const reduced of [true, false]) {
    const frames = times.map(t => frame(t, reduced));
    expect(frames.map(f => f.stage)).toEqual([0,1,2,2,2,3,3,3,4,5,6,6,6,7]);
    expect(frames.map(f => f.checked)).toEqual([0,0,0,1,2,2,2,2,2,2,2,2,2,2]);
    expect(frames.map(f => f.days)).toEqual([0,0,0,0,0,1,2,3,3,3,3,3,3,3]);
    expect(frames[10]).toEqual({
      stage: 6, checked: 2, days: 3, open: 1, build: 1,
      editor: 1, placed: 1, complete: 0, sync: 0, finish: 0,
    });
    expect(frames.slice(11).map(({ complete, sync, finish }) => [complete, sync, finish]))
      .toEqual([[1,0,0],[1,1,0],[1,1,1]]);
    expect([...times].reverse().map(t => frame(t, reduced))).toEqual([...frames].reverse());
  }
});

it("keeps motion continuous unless the viewer prefers discrete scenes", () => {
  expect(frame(.09, false).open).toBeCloseTo(.5);
  for (let i = 0; i <= 100; i++) {
    const { stage, checked, days, ...transitions } = frame(i / 100, true);
    expect(Object.values(transitions).every(t => t === 0 || t === 1)).toBe(true);
    expect(stage).toBeGreaterThanOrEqual(frame((i - 1) / 100, true).stage);
    if (days) expect(checked).toBe(2);
  }
});
