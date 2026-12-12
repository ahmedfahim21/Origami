"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider as Themes, useTheme } from "next-themes";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Puts class "light" or "dark" on <html>, which core's theme follows. Starts from the system's choice.
 * The Mac notch is always dark: it grows out of the black notch.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const notch = usePathname().startsWith("/notch");
  return (
    <Themes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange forcedTheme={notch ? "dark" : undefined}>
      {children}
    </Themes>
  );
}

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "Same as system", Icon: Monitor },
] as const;

function ThemeChoices() {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
      {THEMES.map(({ value, label, Icon }) => (
        <DropdownMenuRadioItem key={value} value={value}>
          <Icon /> {label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** "Appearance" inside another menu, such as the account menu. */
export function ThemeSubmenu() {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Sun className="dark:hidden" />
        <Moon className="hidden dark:block" /> Appearance
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <ThemeChoices />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** A button of its own, for pages without an account menu. The icon follows the CSS, so it's right before hydration. */
export function ThemeButton() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Appearance">
          <Sun className="dark:hidden" />
          <Moon className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <ThemeChoices />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
