import { sharedApp } from "@/lib/shared";

/** A shared app, for anyone with the link. No sign-in. */
export async function GET(_req: Request, ctx: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await ctx.params;
  if (!/^[\w-]{10,40}$/.test(shareId)) return Response.json({ error: "That isn't a share link." }, { status: 404 });
  const app = await sharedApp(shareId);
  if (!app) return Response.json({ error: "Nothing is shared at this link any more." }, { status: 404 });
  return Response.json(app);
}
