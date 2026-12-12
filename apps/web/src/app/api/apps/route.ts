import { ideaSchema, tabDocSchema } from "@origami/core/server";
import { z } from "zod";

import { own, ownWith, preflight } from "@/lib/handle";
import { APP_SUMMARY, type ApiAppSummary, toApp } from "@/lib/rows";
import type { TablesInsert } from "@/lib/supabase/types";

/** The user's apps, newest change first, without their pages and facts. `?task=<id>` keeps one task's. */
export const GET = own(async ({ db }, _params, req) => {
  const task = new URL(req.url).searchParams.get("task");
  let query = db.from("apps").select(APP_SUMMARY).order("updatedAt", { ascending: false }).limit(200);
  if (task) query = query.eq("taskId", task);
  const { data, error } = await query;
  if (error) throw error;
  const apps: ApiAppSummary[] = data.map(({ program, ...a }) => ({ ...a, idea: a.idea as unknown as ApiAppSummary["idea"], built: program !== null }));
  return Response.json({ apps });
});

const create = z.object({ idea: ideaSchema, docs: z.array(tabDocSchema).min(1).max(12), taskId: z.uuid().nullable().optional() });

/** A new, unbuilt app: what it's for and the pages it'll be made from. */
export const POST = ownWith(create, async ({ idea, docs, taskId }, { db }) => {
  const { data, error } = await db
    .from("apps")
    .insert({ idea, docs, title: idea.title, taskId: taskId ?? null } as unknown as TablesInsert<"apps">)
    .select()
    .single();
  if (error) throw error;
  return Response.json(toApp(data), { status: 201 });
});

export const OPTIONS = preflight;
