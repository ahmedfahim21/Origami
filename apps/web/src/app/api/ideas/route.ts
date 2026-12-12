import { ideasRequest, suggestIdeas } from "@origami/core/server";

import { handle } from "@/lib/handle";

/** Apps that could be made from these tabs. */
export const POST = handle("ideas", ideasRequest, async ({ tabs, goal, about }) => Response.json({ ideas: await suggestIdeas(tabs, { goal, about }) }));
