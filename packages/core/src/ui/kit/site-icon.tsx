"use client";

import { cn } from "cn";

import { siteOf } from "../../pipeline/appData";

/** A source's initial: the site's, or the Mac app's for a window. Drawn here, so no other server learns what was open. */
export function SiteIcon({ url, className }: { url: string; className?: string }) {
  const name = siteOf(url).replace(/^www\./, "");
  return (
    // Drawn by CSS, so the letter isn't part of the text around it (copying, searching, screen readers).
    <span
      aria-hidden
      data-initial={name.slice(0, 1)}
      className={cn("grid size-4 shrink-0 place-items-center rounded-sm bg-muted text-[0.625rem] leading-none text-muted-foreground uppercase before:content-[attr(data-initial)]", className)}
    />
  );
}
