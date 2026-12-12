"use client";

import { MeshGradient } from "@paper-design/shaders-react";
import { cn } from "cn";
import { useEffect, useState } from "react";

/** Burned's signature: a slow ember glow. Still, when the user asks for less motion. */
export function EmberGlow({ className }: { className?: string }) {
  const [still, setStill] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setStill(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return (
    <div aria-hidden className={cn("pointer-events-none overflow-hidden", className)}>
      <MeshGradient className="size-full" colors={["#fff4ea", "#ffc79a", "#f47a3c", "#ffe6d1"]} distortion={0.7} swirl={0.35} grainOverlay={0.06} speed={still ? 0 : 0.18} />
    </div>
  );
}
