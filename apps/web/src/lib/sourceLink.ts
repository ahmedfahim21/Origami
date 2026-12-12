import type { Source } from "@origami/core/ui";

/** Text fragments need percent-encoding, plus "-", "&" and "," which the syntax uses. */
const encode = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D").replace(/&/g, "%26").replace(/,/g, "%2C");

/**
 * A link that opens the page scrolled to, and highlighting, where a value was read
 * (a text fragment: Chrome, Edge and Safari support it; others just open the page).
 */
export function sourceLink({ url, quote, value }: Source): string {
  const base = url.split("#")[0]!;
  const words = (quote ?? "").replace(/\s+/g, " ").trim();
  if (!words) return base;
  // The value itself when the quote has it; else the quote's first few words, which are enough to find it.
  const at = value ? words.indexOf(value) : -1;
  const target = at >= 0 ? value! : words.split(" ").slice(0, 8).join(" ");
  return `${base}#:~:text=${encode(target)}`;
}
