import { appDataSchema } from "@origami/core/server";
import { z } from "zod";

import { callerOk } from "@/lib/auth";
import { prepareApp } from "@/lib/prepare";

const body = z.object({ code: z.string().min(1).max(80_000), data: appDataSchema });

/**
 * Turns an app's code into what the sandbox runs. Pure computation over what's sent, so it
 * needs only Origami's own site as the caller: shared apps are shown to people who aren't signed in.
 */
export async function POST(req: Request) {
  if (!callerOk(req)) return Response.json({ error: "Only Origami's own site may use this server." }, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send the app's code and its data." }, { status: 400 });
  const prepared = await prepareApp(parsed.data.code, parsed.data.data);
  if (!prepared.ok) return Response.json({ error: `This app's code didn't pass its checks: ${prepared.errors.join(" ")}`, errors: prepared.errors }, { status: 422 });
  return Response.json({ js: prepared.js, css: prepared.css });
}
