import { API_URL } from "@origami/core";

/**
 * Where Origami runs, set at build time (apps/extension/.env). The defaults are the local
 * development setup: `pnpm dev` in apps/web and `supabase start`, whose publishable key is fixed.
 * None of these are secrets: the publishable key only works through row level security.
 */
export const ORIGAMI_URL: string = import.meta.env.WXT_ORIGAMI_URL || API_URL;
export const SUPABASE_URL: string = import.meta.env.WXT_SUPABASE_URL || "http://127.0.0.1:54321";
export const SUPABASE_PUBLISHABLE_KEY: string = import.meta.env.WXT_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

/** Origami's pages that may hand the extension a session (also in the manifest's externally_connectable). */
export const CONNECT_ORIGINS = [new URL(ORIGAMI_URL).origin, "http://127.0.0.1:4747", "http://localhost:4747"];
