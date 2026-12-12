import { z } from "zod";

import { NotFound, own, ownWith, preflight } from "@/lib/handle";
import { toTask } from "@/lib/rows";
import type { TablesUpdate } from "@/lib/supabase/types";

type P = { id: string };
const missing = () => new NotFound("That task doesn't exist, or isn't yours.");

export const GET = own<P>(async ({ db }, { id }) => {
  const { data, error } = await db.from("tasks").select().eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw missing();
  return Response.json(toTask(data));
});

const change = z
  .object({
    title: z.string().min(1).max(200),
    items: z.array(z.looseObject({ kind: z.enum(["user", "reply", "ideas", "made", "error"]) })).max(400),
    pages: z.array(z.looseObject({ url: z.url(), title: z.string().max(500) })).max(200),
  })
  .partial();

/** Replace whichever of title, items and pages are sent; the rest stay as they were. */
export const PATCH = ownWith<z.infer<typeof change>, P>(change, async (body, { db }, { id }) => {
  const { data, error } = await db
    .from("tasks")
    .update(body as TablesUpdate<"tasks">)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw missing();
  return Response.json(toTask(data));
});

/** The task goes; its apps stay, no longer filed under it. */
export const DELETE = own<P>(async ({ db }, { id }) => {
  const { data, error } = await db.from("tasks").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw missing();
  return new Response(null, { status: 204 });
});

export const OPTIONS = preflight;
