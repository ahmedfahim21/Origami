import { EXTENSION_ID } from "@origami/core";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { supabaseEnv } from "./supabase/env";
import type { Database } from "./supabase/types";

export type Db = SupabaseClient<Database>;

/** What a request is allowed to spend. Each kind has its own daily allowance (table `limits`). */
export type Kind = "search" | "ideas" | "read" | "build" | "change" | "ask";

export const EXTENSION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;

/** The host the browser asked for. Next may rewrite req.url (127.0.0.1 shows as localhost); behind Vercel's proxy it's in x-forwarded-host. */
const hostOf = (req: Request) => req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;

/**
 * The two callers: this site's own pages, and the extension. Anyone else's page could spend a
 * signed-in user's allowance. Browsers leave Origin off same-origin GETs, so for those the
 * browser's own Sec-Fetch-Site (which pages can't forge) has to say "same-origin".
 */
export function callerOk(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin) return origin === EXTENSION_ORIGIN || (URL.canParse(origin) && new URL(origin).host === hostOf(req));
  return req.headers.get("sec-fetch-site") === "same-origin";
}

function cookiesOf(req: Request): { name: string; value: string }[] {
  const header = req.headers.get("cookie");
  if (!header) return [];
  return header.split(/;\s*/).flatMap((part) => {
    const at = part.indexOf("=");
    return at > 0 ? [{ name: part.slice(0, at), value: decodeURIComponent(part.slice(at + 1)) }] : [];
  });
}

/**
 * Who's asking: the extension sends the user's access token, this site's pages send the
 * session cookie. Returns a client that acts as that user, so row level security applies
 * to everything it touches. Null when nobody is signed in.
 */
export async function signedIn(req: Request): Promise<{ db: Db; userId: string } | null> {
  const { url, key } = supabaseEnv();
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const db = bearer
    ? createClient<Database>(url, key, { global: { headers: { Authorization: `Bearer ${bearer}` } }, auth: { persistSession: false, autoRefreshToken: false } })
    : createServerClient<Database>(url, key, {
        // proxy.ts refreshes the session cookie before API routes run, so nothing is set here.
        cookies: { getAll: () => cookiesOf(req), setAll: () => {} },
      });
  const { data, error } = await db.auth.getUser(bearer);
  if (error) {
    // No session at all is just "not signed in"; anything else (Supabase down) should be seen.
    if (error.status === 400 || error.status === 401 || error.status === 403 || error.name === "AuthSessionMissingError") return null;
    throw error;
  }
  return { db, userId: data.user.id };
}

const NAMES: Record<Kind, string> = {
  search: "searches",
  ideas: "idea lists",
  read: "page reads",
  build: "app builds",
  change: "changes",
  ask: "questions",
};

export class OutOfQuota extends Error {
  constructor(
    readonly kind: Kind,
    readonly limit: number,
  ) {
    super(`You've used today's ${limit} ${NAMES[kind]}. More free tomorrow, or upgrade for more.`);
  }
}

/** Spend one of today's allowance, or throw OutOfQuota. The count and the check happen in Postgres, under a lock. */
export async function spend(db: Db, kind: Kind): Promise<number> {
  const { data, error } = await db.rpc("use_quota", { kind });
  if (error) {
    if (error.code === "P0429") {
      const detail = JSON.parse(error.details ?? "{}") as { limit?: number };
      throw new OutOfQuota(kind, detail.limit ?? 0);
    }
    throw new Error(`Couldn't check the allowance for ${kind}: ${error.message}`);
  }
  return data;
}
