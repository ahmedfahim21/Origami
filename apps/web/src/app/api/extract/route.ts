import { extractItems, extractRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";

/** One tab's facts for an app. Called once per tab, so each can show its own progress. */
export const POST = handle(extractRequest, async ({ tab, idea }) => Response.json({ items: await extractItems(tab, idea) }));
export const OPTIONS = preflight;
