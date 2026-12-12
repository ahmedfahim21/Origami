"use client";

import { Ori } from "./ori";

/** Origami's mark: Ori in ink, still. Same drawing as the favicon (apps/web/src/app/icon.svg). */
export function OrigamiMark({ className }: { className?: string }) {
  return <Ori flavor="ink" mood="still" className={className} />;
}
