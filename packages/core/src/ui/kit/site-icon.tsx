"use client";

import { cn } from "cn";

/** A site's icon from Chrome's own cache (the "favicon" permission), so no other server learns what was open. */
export function favicon(url: string): string | null {
  const id = (globalThis as { chrome?: { runtime?: { id?: string } } }).chrome?.runtime?.id;
  return id ? `chrome-extension://${id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32` : null;
}

export function SiteIcon({ url, className }: { url: string; className?: string }) {
  const src = favicon(url);
  return src ? <img src={src} alt="" className={cn("size-4 shrink-0 rounded-sm", className)} /> : null;
}
