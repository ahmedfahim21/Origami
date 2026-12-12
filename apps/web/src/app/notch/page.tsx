import type { Metadata } from "next";

import { NotchView } from "@/components/origami/notch-view";

export const metadata: Metadata = { title: "Notch" };

/** Shown inside the Mac app's notch panel. `top` is the notch's height, which the page keeps clear. */
export default async function Notch({ searchParams }: { searchParams: Promise<{ top?: string }> }) {
  const { top } = await searchParams;
  const px = Math.min(Math.max(Number(top) || 0, 0), 80);
  return <NotchView top={px} />;
}
