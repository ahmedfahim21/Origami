"use client";

import { type ReactNode, useState } from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cn } from "@/lib/utils";

export interface HaloSegmentedItem {
  value: string
  label: ReactNode
  disabled?: boolean
}

export interface HaloSegmentedProps {
  items: HaloSegmentedItem[]
  /** Selected value; omit for uncontrolled usage with `defaultValue`. */
  value?: string
  defaultValue?: string
  onValueChange?: (next: string) => void
  className?: string
  // Older generated programs may still pass these presentation options.
  translucent?: boolean
  glow?: boolean
  disabled?: boolean
}

export function HaloSegmented({ items, value, defaultValue, onValueChange, className, disabled }: HaloSegmentedProps) {
  const [local, setLocal] = useState(defaultValue ?? items[0]?.value ?? "");
  const selected = value ?? local;
  return (
    <ToggleGroup
      className={cn("inline-flex max-w-full flex-wrap gap-1 rounded-xl bg-muted p-1", className)}
      disabled={disabled}
      multiple={false}
      value={selected ? [selected] : []}
      onValueChange={([next]) => {
        if (typeof next !== "string") return;
        if (value === undefined) setLocal(next);
        onValueChange?.(next);
      }}
    >
      {items.map(item => (
        <Toggle key={item.value} value={item.value} disabled={item.disabled}
          className="flex min-h-9 min-w-0 wrap-anywhere pointer-coarse:min-h-11 flex-auto items-center justify-center rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
          {item.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
