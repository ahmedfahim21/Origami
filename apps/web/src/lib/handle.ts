import { explain } from "@origami/core/server";
import type { z } from "zod";

import { callerOk, type Db, EXTENSION_ORIGIN, type Kind, OutOfQuota, signedIn, spend } from "./auth";

/** The extension calls from another origin; this site's own pages need no CORS. */
const CORS = { "access-control-allow-origin": EXTENSION_ORIGIN, "access-control-allow-headers": "content-type, authorization", "access-control-allow-methods": "GET, POST, PATCH, DELETE", vary: "origin" };

const fail = (status: number, error: string, extra: object = {}) => Response.json({ error, ...extra }, { status, headers: CORS });

export interface Caller {
  db: Db;
  userId: string;
  /** Fires when the caller stops waiting (Stop pressed, app closed), so model calls stop too. */
  signal: AbortSignal;
}

async function guarded(req: Request, run: (caller: Caller) => Promise<Response>): Promise<Response> {
  if (!callerOk(req)) return fail(403, "Only Origami's site and extension may use this server.");
  const who = await signedIn(req);
  if (!who) return fail(401, "Sign in to Origami to do this.");
  try {
    const res = await run({ ...who, signal: req.signal });
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
    return res;
  } catch (err) {
    if (err instanceof OutOfQuota) return fail(429, err.message, { kind: err.kind, limit: err.limit });
    if (err instanceof NotFound) return fail(404, err.message);
    // The caller stopped waiting: not a failure, and no one will read the answer.
    if (req.signal.aborted) return new Response(null, { status: 499, headers: CORS });
    console.error(`${req.method} ${new URL(req.url).pathname} failed:`, err);
    const { status, message } = explain(err);
    return fail(status, message);
  }
}

export class NotFound extends Error {}

async function bodyOf<T>(req: Request, schema: z.ZodType<T>): Promise<{ ok: true; value: T } | { ok: false; res: Response }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, res: fail(400, "The request wasn't JSON.") };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  return { ok: false, res: fail(400, `Bad request: ${issue?.path.join(".")} ${issue?.message}`) };
}

/**
 * A model call: check the caller, who they are, and what they sent, spend one of today's
 * allowance of `kind`, then answer. A bad request costs nothing; a failed answer still counts.
 */
export function handle<T>(kind: Kind, schema: z.ZodType<T>, answer: (body: T, caller: Caller) => Promise<Response>) {
  return (req: Request) =>
    guarded(req, async (caller) => {
      const body = await bodyOf(req, schema);
      if (!body.ok) return body.res;
      await spend(caller.db, kind);
      return answer(body.value, caller);
    });
}

type Ctx<P> = { params: Promise<P> };

/** A request about the user's own things (apps, tasks, profile): signed in, no allowance spent. */
export function own<P = Record<string, never>>(run: (caller: Caller, params: P, req: Request) => Promise<Response>) {
  return (req: Request, ctx: Ctx<P>) => guarded(req, async (caller) => run(caller, await ctx.params, req));
}

/** Like `own`, with a checked JSON body. */
export function ownWith<T, P = Record<string, never>>(schema: z.ZodType<T>, run: (body: T, caller: Caller, params: P) => Promise<Response>) {
  return (req: Request, ctx: Ctx<P>) =>
    guarded(req, async (caller) => {
      const body = await bodyOf(req, schema);
      return body.ok ? run(body.value, caller, await ctx.params) : body.res;
    });
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}
