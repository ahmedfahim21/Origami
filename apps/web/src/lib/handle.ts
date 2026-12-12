import { EXTENSION_ID } from "@origami/core";
import { explain } from "@origami/core/server";
import type { z } from "zod";

const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const CORS = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST", vary: "origin" };

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: CORS });

/** Check who's asking and what they sent, then answer. */
/** `signal` fires when the extension stops waiting (the user pressed Stop, or closed the app), so model calls can stop too. */
export function handle<T>(schema: z.ZodType<T>, answer: (body: T, signal: AbortSignal) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.headers.get("origin") !== ORIGIN) return fail(403, "Only the Origami extension may use this server.");
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return fail(400, "The request wasn't JSON.");
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(400, `Bad request: ${issue?.path.join(".")} ${issue?.message}`);
    }
    try {
      const res = await answer(parsed.data, req.signal);
      for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
      return res;
    } catch (err) {
      // The extension stopped waiting: that's not a failure, and no one will read the answer.
      if (req.signal.aborted) return new Response(null, { status: 499, headers: CORS });
      console.error(`${new URL(req.url).pathname} failed:`, err);
      const { status, message } = explain(err);
      return fail(status, message);
    }
  };
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}
