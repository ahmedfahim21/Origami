import type { AppData, Idea } from "@origami/core";
import { createClient } from "@supabase/supabase-js";

import { supabaseEnv } from "./supabase/env";
import type { Database } from "./supabase/types";

export interface SharedApp {
  title: string;
  idea: Idea;
  program: string;
  data: AppData;
  readAt: string | null;
}

/** A shared app, as anyone with its link sees it. Goes through `shared_app`, which returns no pages, state or owner. */
export async function sharedApp(shareId: string): Promise<SharedApp | null> {
  const { url, key } = supabaseEnv();
  const db = createClient<Database>(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("shared_app", { shareId });
  if (error) throw error;
  const row = data[0];
  if (!row) return null;
  return { title: row.title, idea: row.idea as unknown as Idea, program: row.program, data: row.data as unknown as AppData, readAt: row.readAt };
}
