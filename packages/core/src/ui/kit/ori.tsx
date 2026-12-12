"use client";

import { useId } from "react";

import { cn } from "cn";

/**
 * Ori, Origami's mascot and mark: a square of paper with its top corner folded down and two
 * ink eyes. In ink it is the logo; in an ice-cream flavour it is an app, or the notch at work.
 * The moods are the only things in Origami that loop (see ui.css, .ori-*), and they stop
 * under Reduce Motion.
 */

export const FLAVORS = {
  mint: "#A8E6CF",
  strawberry: "#FFB5C2",
  blueberry: "#A7C7FF",
  lemon: "#FFE38A",
  lavender: "#CDB8FF",
  peach: "#FFC9A3",
} as const;

export type Flavor = keyof typeof FLAVORS;
export type OriMood = "still" | "idle" | "reading" | "folding" | "done" | "stuck";

/** A flavour picked from any string (an app's id or title), so the same app keeps its colour. */
export function flavorOf(seed: string): Flavor {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const names = Object.keys(FLAVORS) as Flavor[];
  return names[h % names.length]!;
}

// The sheet: a rounded square with its top-right corner taken off for the fold.
const BODY = "M30 6 H66 L94 34 V70 Q94 94 70 94 H30 Q6 94 6 70 V30 Q6 6 30 6 Z";
// The folded-down corner: the back of the paper, showing.
const FLAP = "M66 6 V28 Q66 34 72 34 H94 Z";

export function Ori({
  flavor = "ink",
  mood = "idle",
  className,
  title,
}: {
  /** "ink" is the logo: black on light, white on dark. */
  flavor?: Flavor | "ink";
  mood?: OriMood;
  className?: string;
  /** Names it for screen readers; without one it's decorative. */
  title?: string;
}) {
  const id = useId();
  const ink = flavor === "ink";
  const base = ink ? null : FLAVORS[flavor];
  const eye = ink ? "var(--background, #fff)" : "#1c1c1c";

  return (
    <svg
      viewBox="0 0 100 100"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={cn("ori size-7 shrink-0 overflow-visible", `ori-${mood}`, className)}
    >
      {base && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={`color-mix(in srgb, ${base} 62%, white)`} />
            <stop offset="1" stopColor={base} />
          </linearGradient>
        </defs>
      )}
      <g className="ori-sheet">
        <path d={BODY} fill={base ? `url(#${id})` : "var(--foreground, #000)"} />
        <path
          className="ori-flap"
          d={FLAP}
          fill={base ? `color-mix(in srgb, ${base} 78%, #1c1c1c)` : "color-mix(in srgb, var(--foreground, #000) 62%, var(--background, #fff))"}
        />
        {mood === "done" ? (
          <g fill="none" stroke={eye} strokeWidth="6" strokeLinecap="round">
            <path d="M31 58 q7 -10 14 0" />
            <path d="M55 58 q7 -10 14 0" />
          </g>
        ) : mood === "stuck" ? (
          <g fill="none" stroke={eye} strokeWidth="6" strokeLinecap="round">
            <path d="M31 56 h14" />
            <path d="M55 56 h14" />
          </g>
        ) : (
          <g className="ori-eyes" fill={eye}>
            <ellipse cx="38" cy="56" rx="6" ry="8.5" />
            <ellipse cx="62" cy="56" rx="6" ry="8.5" />
          </g>
        )}
      </g>
    </svg>
  );
}
