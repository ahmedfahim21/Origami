import { extractItems, extractRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";

/** One tab's facts for an app. Called once per tab, so each can show its own progress. */
export const POST = handle("read", extractRequest, async ({ tab, idea }, { signal }) => Response.json({ items: await extractItems(tab, idea, { signal }) }));
export const OPTIONS = preflight;
