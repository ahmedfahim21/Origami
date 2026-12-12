import { findPages, findRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";

/** Search the web with Claude and choose the pages to open for a goal. */
export const POST = handle("search", findRequest, async ({ goal, earlier }) => Response.json(await findPages(goal, earlier)));
export const OPTIONS = preflight;
