import { askPage, askRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";
import { lines } from "@/lib/stream";

/** The AI pointer: an answer about the page being read, streamed as AskEvents. */
export const POST = handle("ask", askRequest, async (question, { signal }) => lines(askPage(question, { signal })));
export const OPTIONS = preflight;
