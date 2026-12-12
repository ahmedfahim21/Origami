import type { AppData, Idea, TabDoc } from "@origami/core";

import type { Database } from "./supabase/types";

type AppRow = Database["public"]["Tables"]["apps"]["Row"];

/** An app as the API returns it: the row, with its JSON typed. */
export interface ApiApp {
  id: string;
  taskId: string | null;
  title: string;
  idea: Idea;
  docs: TabDoc[];
  program: string | null;
  data: AppData | null;
  state: Record<string, unknown>;
  readAt: string | null;
  shareId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const toApp = (r: AppRow): ApiApp => ({
  id: r.id,
  taskId: r.taskId,
  title: r.title,
  idea: r.idea as unknown as Idea,
  docs: r.docs as unknown as TabDoc[],
  program: r.program,
  data: r.data as unknown as AppData | null,
  state: r.state as Record<string, unknown>,
  readAt: r.readAt,
  shareId: r.shareId,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

/** In lists, without the pages and facts, which can be large. */
export type ApiAppSummary = Pick<ApiApp, "id" | "taskId" | "title" | "idea" | "readAt" | "shareId" | "createdAt" | "updatedAt"> & { built: boolean };
export const APP_SUMMARY = "id, taskId, title, idea, readAt, shareId, createdAt, updatedAt, program";
