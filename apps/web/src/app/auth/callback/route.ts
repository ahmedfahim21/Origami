import type { NextRequest } from "next/server";

import { redirectTo, safeNext } from "@/lib/redirect";
import { serverClient } from "@/lib/supabase/server";

/** Where Google sends people back after they sign in: trade its one-time code for a session, then go where they were headed. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  if (!code) return redirectTo("/login?error=missing-code");
  const db = await serverClient();
  const { error } = await db.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Sign-in link failed:", error.message);
    return redirectTo(`/login?error=${encodeURIComponent(error.message)}`);
  }
  return redirectTo(next);
}
