import { appDataSchema, ideaSchema } from "@origami/core/server";
import { z } from "zod";

import { NotFound, own, ownWith } from "@/lib/handle";
import { toApp } from "@/lib/rows";
import type { TablesUpdate } from "@/lib/supabase/types";

type P = { id: string };
const missing = () => new NotFound("That app doesn't exist, or isn't yours.");

export const GET = own<P>(async ({ db }, { id }, req) => {
  const since = new URL(req.url).searchParams.get("since");
  if (since) {
    const { data, error } = await db.from("apps").select("updatedAt").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw missing();
    if (data.updatedAt === since) return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  }
  const { data, error } = await db.from("apps").select().eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw missing();
  return Response.json(toApp(data));
});

const change = z
  .object({
    requirePrivate: z.literal(true),
    expectedUpdatedAt: z.iso.datetime({ offset: true }),
    title: z.string().min(1).max(200),
    idea: ideaSchema,
    program: z.string().min(1).max(80_000),
    data: appDataSchema,
    // What the user did in it: ticks, weights, order. Keyed by part id; capped so one app can't fill the database.
    state: z.record(z.string(), z.unknown()).refine((s) => JSON.stringify(s).length <= 100_000, "is too big"),
    readAt: z.iso.datetime(),
    // Once built, the pages aren't needed: the facts carry their quotes.
    docs: z.array(z.never()).max(0),
  })
  .partial();

/** Replace whichever fields are sent; the rest stay as they were. */
export const PATCH = ownWith<z.infer<typeof change>, P>(change, async (body, { db }, { id }) => {
  const { requirePrivate, expectedUpdatedAt, ...fields } = body;
  const update = db
    .from("apps")
    .update(fields as TablesUpdate<"apps">)
    .eq("id", id);
  if (expectedUpdatedAt) update.eq("updatedAt", expectedUpdatedAt);
  if (requirePrivate) update.is("shareId", null);
  const { data, error } = await update.select().maybeSingle();
  if (!data && !error && expectedUpdatedAt)
    return Response.json({ error: "The app changed or is no longer private. Reopen it before refreshing." }, { status: 409 });
  if (!data && !error && requirePrivate)
    return Response.json({ error: "App unavailable or shared. Reopen it and stop sharing before adding screen content." }, { status: 409 });
  if (error) throw error;
  if (!data) throw missing();
  return Response.json(toApp(data));
});

export const DELETE = own<P>(async ({ db }, { id }) => {
  const { data, error } = await db.from("apps").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw missing();
  return new Response(null, { status: 204 });
});
