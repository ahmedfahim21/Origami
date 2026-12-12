import { redirectTo } from "@/lib/redirect";
import { serverClient } from "@/lib/supabase/server";

export async function POST() {
  const db = await serverClient();
  const { error } = await db.auth.signOut();
  if (error) throw error;
  return redirectTo("/", 303);
}
