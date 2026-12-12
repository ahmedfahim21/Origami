import { NextResponse } from "next/server";

import { serverClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const db = await serverClient();
  const { error } = await db.auth.signOut();
  if (error) throw error;
  return NextResponse.redirect(new URL("/", req.url), { status: 303 });
}
