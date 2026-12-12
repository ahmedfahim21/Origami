import { composeApp, composeRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";
import { lines } from "@/lib/stream";

/** The app itself, as one ComposeEvent per line. Failures part-way arrive as an "error" event. */
export const POST = handle("build", composeRequest, async ({ data, about }, { signal }) => lines(composeApp(data, { about, signal })));
export const OPTIONS = preflight;
