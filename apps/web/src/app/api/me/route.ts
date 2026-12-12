import { z } from "zod";

import { NotFound, own, ownWith, preflight } from "@/lib/handle";

const profile = "id, plan, about";

/** Who's signed in: their plan and what they've told Origami about themselves. */
export const GET = own(async ({ db, userId }) => {
  const [{ data, error }, { data: user, error: userError }] = await Promise.all([db.from("profiles").select(profile).eq("id", userId).maybeSingle(), db.auth.getUser()]);
  if (error) throw error;
  if (userError) throw userError;
  if (!data) throw new NotFound("Your profile is missing. Sign out and in again.");
  return Response.json({ ...data, email: user.user.email ?? null });
});

/** Only `about` can be changed here; the plan is changed by an admin (the column isn't writable by users). */
export const PATCH = ownWith(z.object({ about: z.string().max(500) }), async ({ about }, { db, userId }) => {
  const { data, error } = await db.from("profiles").update({ about }).eq("id", userId).select(profile).maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFound("Your profile is missing. Sign out and in again.");
  return Response.json(data);
});

export const OPTIONS = preflight;
