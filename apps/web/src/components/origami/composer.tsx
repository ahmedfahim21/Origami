"use client";

import { PromptComposer } from "@origami/core/ui";
import { useState } from "react";

/** The one box everything starts from. Sends on Enter (⌘/Ctrl+Enter in multi-line). */
export function Composer({ placeholder, busy, onSend, autoFocus, rows = 1, compact = false, minLength = 3 }: { placeholder: string; busy: string | null; onSend: (text: string) => void; autoFocus?: boolean; rows?: number; compact?: boolean; minLength?: number }) {
  const [draft, setDraft] = useState("");
  const send = () => {
    const text = draft.trim();
    if (text.length < minLength || busy) return;
    onSend(text);
    setDraft("");
  };
  return (
    <PromptComposer
      compact={compact}
      value={busy ? "" : draft}
      maxLength={500}
      rows={rows}
      maxAutoGrowPx={160}
      autoFocus={autoFocus}
      isLoading={busy !== null}
      loadingText={busy ?? ""}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onSend={send}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && rows === 1) {
          e.preventDefault();
          send();
        }
      }}
    />
  );
}
