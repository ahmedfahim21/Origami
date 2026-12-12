import { type NextRequest, NextResponse } from "next/server";

import { serverClient } from "@/lib/supabase/server";

/** Where Google sends people back after they sign in: trade its one-time code for a session, then go where they were headed. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  if (!code) return NextResponse.redirect(new URL("/login?error=missing-code", req.url));
  const db = await serverClient();
  const { error } = await db.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Sign-in link failed:", error.message);
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error.message)}`, req.url));
  }
  return NextResponse.redirect(new URL(next, req.url));
}

/** Only paths on this site, so the link can't send someone elsewhere. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}
