"use client";

import { useState } from "react";

import type { SharedApp } from "@/lib/shared";
import { sourceLink } from "@/lib/sourceLink";

import { SandboxApp } from "./sandbox-app";

/** A shared app, fully usable; what a visitor does in it stays on their screen. */
export function SharedView({ app }: { app: SharedApp }) {
  const [saved, setSaved] = useState<Record<string, unknown>>({});
  return (
    <SandboxApp
      code={app.program}
      data={app.data}
      saved={saved}
      save={(key, value) => setSaved((s) => ({ ...s, [key]: value }))}
      openSource={(s) => window.open(sourceLink(s), "_blank", "noopener")}
    />
  );
}
