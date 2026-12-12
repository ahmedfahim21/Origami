import { refineRequest, writeApp } from "@origami/core/server";

import { handle } from "@/lib/handle";
import { lines } from "@/lib/stream";
import { writer } from "@/lib/writer";

/** Change an app as asked. Streams the same events as writing one; "done" carries the whole new code. */
export const POST = handle("change", refineRequest, async ({ data, program, request, about }, { signal }) =>
  lines(writeApp(data, { ...writer, about, signal, change: { code: program, request } })),
);
