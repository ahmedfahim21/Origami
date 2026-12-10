import { ideasRequest, suggestIdeas } from "@burned/core/server";

import { handle, preflight } from "@/lib/handle";

/** Apps that could be made from these tabs. */
export const POST = handle(ideasRequest, async ({ tabs, goal }) => Response.json({ ideas: await suggestIdeas(tabs, { goal }) }));
export const OPTIONS = preflight;
