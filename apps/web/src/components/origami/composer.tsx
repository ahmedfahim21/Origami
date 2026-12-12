"use client";

import { PromptComposer } from "@origami/core/ui";
import { useState } from "react";

/** The one box everything starts from. Sends on Enter (⌘/Ctrl+Enter in multi-line). */
export function Composer({ placeholder, busy, onSend, autoFocus, rows = 1, compact = false, initial = "" }: { placeholder: string; busy: string | null; onSend: (text: string) => Promise<boolean>; autoFocus?: boolean; rows?: number; compact?: boolean; initial?: string }) {
  const [draft, setDraft] = useState(initial);
  const send = async () => {
    const text = draft.trim();
    if (text.length < 3 || busy) return;
    if (await onSend(text)) setDraft("");
  };
  return (
    <PromptComposer
      compact={compact}
      value={busy ? "" : draft}
      minLength={3}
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
        if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey && rows === 1) {
          e.preventDefault();
          send();
        }
      }}
    />
  );
}
