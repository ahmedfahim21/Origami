"use client";

import { useId } from "react";

import { cn } from "cn";

/**
 * Ori, Origami's mascot and mark: a square of paper with its top corner folded down and two
 * ink eyes. Each tool has its own paper colour. OrigamiMark uses the textured artwork.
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

// The sheet: crisp paper edges and the same double crease as the app icon.
const BODY = "M10 11 L58 6 L90 39 L94 86 L17 94 Z";
// The folded-down corner: the back of the paper, showing.
const FLAP = "M33 9 L58 6 L90 39 L57 34 Z";

export function Ori({
  flavor = "ink",
  mood = "idle",
  className,
  title,
}: {
  /** "ink" follows the current theme. */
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
        <path d="M58 6 L90 39 L57 34 Z" fill="white" opacity=".24" />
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
            <ellipse cx="38" cy="56" rx="5.5" ry="11" />
            <ellipse cx="62" cy="56" rx="5.5" ry="11" />
          </g>
        )}
      </g>
    </svg>
  );
}
