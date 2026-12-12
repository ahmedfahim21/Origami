import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { supabaseEnv } from "./lib/supabase/env";

/** Pages that need an account. Everything else (the landing page, sign-in, shared apps) is open. */
const PRIVATE = /^\/(app|connect)(\/|$)/;

/**
 * Keeps the Supabase session fresh (it rotates its token in the cookie), and sends anyone
 * who isn't signed in from a private page to sign in, then back.
 */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const { url, key } = supabaseEnv();
  const db = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });
  // getClaims checks the token's signature; it refreshes the session first when it has expired.
  const { data, error } = await db.auth.getClaims();
  // No session is the ordinary signed-out case. Anything else (a bad token, keys that couldn't be
  // fetched) also sends them to sign in, but is logged so a bounce to /login can be traced.
  if (error && error.name !== "AuthSessionMissingError") {
    console.error("proxy: couldn't check the session for", req.nextUrl.pathname, { name: error.name, status: error.status, code: error.code, message: error.message });
  }
  if (!data?.claims && PRIVATE.test(req.nextUrl.pathname)) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = {
  // Not static files or images. API routes are included, so their session cookie is fresh too.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
