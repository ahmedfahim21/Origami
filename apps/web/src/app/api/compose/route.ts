import { composeApp, composeRequest } from "@burned/core/server";

import { handle, preflight } from "@/lib/handle";

/** The app itself, as one ComposeEvent per line. Failures part-way arrive as an "error" event. */
export const POST = handle(composeRequest, async ({ data }) => {
  const events = composeApp(data);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    async cancel() {
      await events.return(undefined);
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
export const OPTIONS = preflight;
