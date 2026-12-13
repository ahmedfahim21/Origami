export type Point = { x: number; y: number };

// Store the offset from the responsive CSS anchor, in pixels. Clamp again on resize.
export function constrain(point: Point, piece: Pick<HTMLElement, "offsetLeft" | "offsetTop" | "offsetWidth" | "offsetHeight">, stage: Pick<HTMLElement, "clientWidth" | "clientHeight">): Point {
  return {
    x: Math.max(-piece.offsetLeft, Math.min(point.x, stage.clientWidth - piece.offsetLeft - piece.offsetWidth)),
    y: Math.max(-piece.offsetTop, Math.min(point.y, stage.clientHeight - piece.offsetTop - piece.offsetHeight)),
  };
}
