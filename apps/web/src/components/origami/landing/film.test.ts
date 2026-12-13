import { expect, it } from "vitest";
import { frame } from "./film";

it("plays from open sources through the notch and a saved checkmark to the same widget", () => {
  const stops = [-.1, .28, .5, .68, 1.1];
  const frames = [
    { open: 0, build: 0, complete: 0, publish: 0, stage: 0 },
    { open: 1, build: 0, complete: 0, publish: 0, stage: 1 },
    { open: 1, build: 1, complete: 0, publish: 0, stage: 2 },
    { open: 1, build: 1, complete: 1, publish: 0, stage: 2 },
    { open: 1, build: 1, complete: 1, publish: 1, stage: 3 },
  ];
  for (const reduced of [true, false]) {
    expect(stops.map(t => frame(t, reduced))).toEqual(frames);
    expect([...stops].reverse().map(t => frame(t, reduced))).toEqual([...frames].reverse());
  }
});

it("keeps motion continuous unless the viewer prefers discrete scenes", () => {
  expect(frame(.155, false).open).toBeCloseTo(.5);
  for (let i = 0; i <= 100; i++) {
    const { stage, ...transitions } = frame(i / 100, true);
    expect(Object.values(transitions).every(t => t === 0 || t === 1)).toBe(true);
    expect(stage).toBeGreaterThanOrEqual(frame((i - 1) / 100, true).stage);
  }
});
