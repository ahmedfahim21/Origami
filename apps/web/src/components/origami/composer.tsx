"use client";

import { PromptComposer } from "@origami/core/ui";
import { Lightbulb } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function appendSuggestion(draft: string, suggestion: string) {
  const next = [draft.trimEnd(), suggestion.trim()].filter(Boolean).join("\n");
  return next.length <= 500 ? next : null;
}

/** The one box everything starts from. Sends on Enter (⌘/Ctrl+Enter in multi-line). */
export function Composer({ placeholder, busy, onSend, autoFocus, rows = 1, compact = false, initial = "", suggestions }: { placeholder: string; busy: string | null; onSend: (text: string) => Promise<boolean>; autoFocus?: boolean; rows?: number; compact?: boolean; initial?: string; suggestions?: string[] }) {
  const [draft, setDraft] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  const inserted = useRef(false);
  const choices = [...new Set(suggestions?.map(text => text.trim()).filter(Boolean))];
  const send = async () => {
    const text = draft.trim();
    if (text.length < 3 || busy) return;
    if (await onSend(text)) setDraft("");
  };
  const input = (
    <PromptComposer
      ref={field}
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
  if (!compact) return input;
  return <div className="mx-auto flex w-full max-w-3xl items-end justify-center gap-2">
    {choices.length > 0 && <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={busy !== null} aria-label="Suggestions" title="Suggestions"
          className="mb-0.5 size-11 rounded-full sm:w-auto sm:px-4">
          <Lightbulb /><span className="hidden sm:inline">Suggestions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" sideOffset={8} collisionPadding={12}
        className="w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5"
        onCloseAutoFocus={e => {
          if (!inserted.current) return;
          inserted.current = false;
          e.preventDefault();
          const el = field.current;
          el?.focus();
          el?.setSelectionRange(el.value.length, el.value.length);
        }}>
        <p className="px-3 py-2 text-xs text-muted-foreground">Add to your request</p>
        {choices.map(text => {
          const next = appendSuggestion(draft, text);
          return <DropdownMenuItem key={text} disabled={next === null} textValue={text}
            className="min-h-11 rounded-xl px-3 py-2 leading-snug whitespace-normal wrap-anywhere"
            onSelect={() => {
              if (next === null) return;
              inserted.current = true;
              setDraft(next);
            }}>{text}</DropdownMenuItem>;
        })}
        {choices.some(text => appendSuggestion(draft, text) === null) &&
          <p className="px-3 py-2 text-xs text-muted-foreground">Shorten your request to fit more text.</p>}
      </DropdownMenuContent>
    </DropdownMenu>}
    <div className="min-w-0 max-w-2xl flex-1">{input}</div>
  </div>;
}
