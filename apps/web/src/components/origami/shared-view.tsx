"use client";

import "./maps";
import { AppView, type Source } from "@origami/core/ui";
import { useState } from "react";

import type { SharedApp } from "@/lib/shared";
import { sourceLink } from "@/lib/sourceLink";

/** A shared app, fully usable; what a visitor does in it stays on their screen. */
export function SharedView({ app }: { app: SharedApp }) {
  const [saved, setSaved] = useState<Record<string, unknown>>({});
  return (
    <AppView
      program={app.program}
      streaming={false}
      host={{ data: app.data, saved, save: (key, value) => setSaved((s) => ({ ...s, [key]: value })), openSource: (s: Source) => window.open(sourceLink(s), "_blank", "noopener") }}
    />
  );
}
