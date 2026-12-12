"use client";
import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "./types";

/** Supabase in the browser, signed in through the session cookie. Only for signing in and out: data goes through /api. */
export function browserClient() {
  return createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
}
