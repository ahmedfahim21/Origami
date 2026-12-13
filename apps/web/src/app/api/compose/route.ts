import { composeRequest, writeApp } from "@origami/core/server";

import { handle } from "@/lib/handle";
import { lines } from "@/lib/stream";
import { writer } from "@/lib/writer";

/** The app itself, written as React, one event per line. Failures part-way arrive as an "error" event. */
export const POST = handle("build", composeRequest, async ({ data, about, goal, resume }, { signal }) => lines(writeApp(data, { ...writer, about, goal, resume, signal })));
