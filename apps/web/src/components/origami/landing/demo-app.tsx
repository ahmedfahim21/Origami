"use client";

import "../maps";
import { AppView } from "@origami/core/ui";
import { useState } from "react";

import { DEMO_DATA, DEMO_PROGRAM } from "@/lib/demo";

/** The real renderer, running a sample app: drag the weights, it re-ranks. Sources stay on the page (they're samples). */
export function DemoApp() {
  const [saved, setSaved] = useState<Record<string, unknown>>({});
  return <AppView program={DEMO_PROGRAM} streaming={false} host={{ data: DEMO_DATA, saved, save: (k, v) => setSaved((s) => ({ ...s, [k]: v })), openSource: () => {} }} />;
}
