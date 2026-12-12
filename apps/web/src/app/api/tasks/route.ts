import { z } from "zod";

import { own, ownWith, preflight } from "@/lib/handle";
import { toTask } from "@/lib/rows";

/** The user's tasks, newest first, without their conversations. */
export const GET = own(async ({ db }) => {
  const { data, error } = await db.from("tasks").select("id, title, createdAt, updatedAt").order("updatedAt", { ascending: false }).limit(100);
  if (error) throw error;
  return Response.json({ tasks: data });
});

export const POST = ownWith(z.object({ title: z.string().min(1).max(200) }), async ({ title }, { db }) => {
  const { data, error } = await db.from("tasks").insert({ title }).select().single();
  if (error) throw error;
  return Response.json(toTask(data), { status: 201 });
});

export const OPTIONS = preflight;
