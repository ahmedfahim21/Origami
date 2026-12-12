import { findPages, findRequest } from "@burned/core/server";

import { handle, preflight } from "@/lib/handle";

/** Search the web with Claude and choose the pages to open for a goal. */
export const POST = handle(findRequest, async ({ goal }) => Response.json({ pages: await findPages(goal) }));
export const OPTIONS = preflight;
