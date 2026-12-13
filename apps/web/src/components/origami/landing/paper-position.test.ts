import { expect, it } from "vitest";
import { constrain } from "./paper-position";

const piece = { offsetLeft: 95, offsetTop: 28, offsetWidth: 130, offsetHeight: 110 };
const desktop = { clientWidth: 1100, clientHeight: 450 };

it("keeps the original offset while inside the paper and stops at each edge", () => {
  expect(constrain({ x: 16, y: -16 }, piece, desktop)).toEqual({ x: 16, y: -16 });
  expect(constrain({ x: -900, y: 600 }, piece, desktop)).toEqual({ x: -95, y: 312 });
  expect(constrain({ x: 1200, y: -99 }, piece, desktop)).toEqual({ x: 875, y: -28 });
});
it("brings a moved piece back into reach after changing layout", () => {
  const target = { x: 856, y: 290 };
  expect(constrain(target, { ...piece, offsetLeft: 10 }, { clientWidth: 320, clientHeight: 300 })).toEqual({ x: 180, y: 162 });
  expect(target).toEqual({ x: 856, y: 290 });
});
