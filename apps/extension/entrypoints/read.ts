import { readPage } from "@origami/core";
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";

import { isHidden } from "../lib/page";

/** Runs in a tab the user picked, and returns its text. */
export default defineUnlistedScript(() => readPage(document, { id: "t", url: location.href }, { isHidden }));
