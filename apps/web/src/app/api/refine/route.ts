import { refineApp, refineRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";
import { lines } from "@/lib/stream";

/** Change an app as asked. Streams ComposeEvents; "done" carries the whole new program. */
export const POST = handle("change", refineRequest, async ({ data, program, request, about }, { signal }) => lines(refineApp(data, program, request, { about, signal })));
export const OPTIONS = preflight;
