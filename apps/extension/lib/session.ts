import { createClient, type Session, type SupportedStorage } from "@supabase/supabase-js";
import { browser } from "wxt/browser";

import { CONNECT_ORIGINS, ORIGAMI_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

/**
 * The extension's Origami sign-in. The web app hands over a session (on its /connect page);
 * it's kept in extension storage, where every extension page and the background share it,
 * and refreshed as it expires.
 */

const storage: SupportedStorage = {
  getItem: async (key) => ((await browser.storage.local.get(key))[key] as string | undefined) ?? null,
  setItem: async (key, value) => browser.storage.local.set({ [key]: value }),
  removeItem: async (key) => browser.storage.local.remove(key),
};

export const SESSION_KEY = "origami-session";

let client: ReturnType<typeof createClient> | null = null;
/** Made on first use: making it reads storage, which only exists in the extension. */
const auth = () =>
  (client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storage, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  })).auth;

export const CONNECT_URL = `${ORIGAMI_URL}/connect`;

export class SignedOut extends Error {
  constructor() {
    super(`Connect your Origami account to use the extension: ${CONNECT_URL}`);
  }
}

/** The current access token, refreshed first if it has expired. Throws SignedOut when there's no session. */
export async function accessToken(): Promise<string> {
  const { data, error } = await auth().getSession();
  if (error) throw error;
  if (!data.session) throw new SignedOut();
  return data.session.access_token;
}

export async function currentSession(): Promise<Session | null> {
  const { data, error } = await auth().getSession();
  if (error) throw error;
  return data.session;
}

export async function signOut(): Promise<void> {
  const { error } = await auth().signOut({ scope: "local" });
  if (error) throw error;
}

export interface SessionMessage {
  type: "origami:session";
  accessToken: string;
  refreshToken: string;
}

/** A session from Origami's /connect page. Only Origami's own origins may send one. */
export async function takeSession(msg: unknown, origin: string | undefined): Promise<{ ok: true; email: string | null } | { ok: false; error: string }> {
  if (!origin || !CONNECT_ORIGINS.includes(origin)) return { ok: false, error: "Only Origami's site can connect the extension." };
  const m = msg as Partial<SessionMessage> | null;
  if (m?.type !== "origami:session" || typeof m.accessToken !== "string" || typeof m.refreshToken !== "string") return { ok: false, error: "That wasn't a session." };
  const { data, error } = await auth().setSession({ access_token: m.accessToken, refresh_token: m.refreshToken });
  if (error) return { ok: false, error: error.message };
  return { ok: true, email: data.user?.email ?? null };
}
