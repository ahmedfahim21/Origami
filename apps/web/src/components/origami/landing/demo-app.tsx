"use client";

import { useState } from "react";

import { DEMO_CODE, DEMO_DATA } from "@/lib/demo";

import { SandboxApp } from "../sandbox-app";

/** A sample app in the real sandbox: drag the weights, it re-ranks. Sources stay on the page (they're samples). */
export function DemoApp() {
  const [saved, setSaved] = useState<Record<string, unknown>>({});
  return <SandboxApp code={DEMO_CODE} data={DEMO_DATA} saved={saved} save={(k, v) => setSaved((s) => ({ ...s, [k]: v }))} openSource={() => {}} />;
}
