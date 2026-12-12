/** For scripts that run inside a page. Reading and highlighting must agree on what's hidden, or lines won't match. */
export const isHidden = (el: Element) => getComputedStyle(el).display === "none";

/** Left in the page for highlight.js, which can't be passed arguments. */
export interface Wanted {
  quote: string;
  value: string | null;
}
declare global {
  var origamiWanted: Wanted | undefined;
}
