import { locate } from "@origami/core";
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";

import { mark } from "../lib/mark";
import { isHidden } from "../lib/page";

/** Runs in a source tab: highlights the wanted line and scrolls to it. Returns whether it's there. */
export default defineUnlistedScript(() => {
  const wanted = globalThis.origamiWanted;
  const range = wanted && locate(document, wanted.quote, wanted.value, isHidden);
  if (!range) return false;
  mark(range);
  return true;
});
