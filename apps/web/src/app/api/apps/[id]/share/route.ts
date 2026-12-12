import { NotFound, own, preflight } from "@/lib/handle";

type P = { id: string };
const missing = () => new NotFound("That app doesn't exist, or isn't yours.");

/** A random, unguessable id: anyone with the link can see the app (never its pages or what its owner did in it). */
const newShareId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Buffer.from(bytes).toString("base64url");
};

/** Share it, or get the link it already has. Only a built app can be shared. */
export const POST = own<P>(async ({ db }, { id }) => {
  const { data: app, error } = await db.from("apps").select("shareId, program").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!app) throw missing();
  if (app.program === null) return Response.json({ error: "Build the app before sharing it." }, { status: 409 });
  if (app.shareId) return Response.json({ shareId: app.shareId });
  const { data, error: setError } = await db.from("apps").update({ shareId: newShareId() }).eq("id", id).select("shareId").single();
  if (setError) throw setError;
  return Response.json({ shareId: data.shareId }, { status: 201 });
});

/** Stop sharing: the old link stops working. */
export const DELETE = own<P>(async ({ db }, { id }) => {
  const { data, error } = await db.from("apps").update({ shareId: null }).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw missing();
  return new Response(null, { status: 204 });
});

export const OPTIONS = preflight;
