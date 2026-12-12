"use client";

import { cn } from "cn";

/**
 * Origami's mark: a paper pinwheel, four folded blades turning around one point,
 * for pages folded into something new. Same drawing as the extension icons and
 * the web favicon (apps/web/src/app/icon.svg).
 */
export function OrigamiMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7 shrink-0", className)}>
      <g strokeLinejoin="round" strokeWidth={1.2}>
        <path d="M16 16 L16 3 L4.5 4.5 Z" fill="#FFB88A" stroke="#FFB88A" />
        <path d="M16 16 L29 16 L27.5 4.5 Z" fill="#F0601F" stroke="#F0601F" />
        <path d="M16 16 L16 29 L27.5 27.5 Z" fill="#FFB88A" stroke="#FFB88A" />
        <path d="M16 16 L3 16 L4.5 27.5 Z" fill="#F0601F" stroke="#F0601F" />
        <path d="M16 16 L16 3 L10 9.5 Z" fill="#FF9455" stroke="#FF9455" />
        <path d="M16 16 L29 16 L22.5 10 Z" fill="#C8430F" stroke="#C8430F" />
        <path d="M16 16 L16 29 L22 22.5 Z" fill="#FF9455" stroke="#FF9455" />
        <path d="M16 16 L3 16 L9.5 22 Z" fill="#C8430F" stroke="#C8430F" />
      </g>
    </svg>
  );
}
