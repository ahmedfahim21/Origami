import { own, preflight } from "@/lib/handle";

/** Today's allowance and use of each kind of request, for the usage meter. The window is the last 24 hours. */
export const GET = own(async ({ db }) => {
  const { data, error } = await db.rpc("quota");
  if (error) throw error;
  return Response.json({ usage: data });
});
export const OPTIONS = preflight;
