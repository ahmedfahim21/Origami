import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { supabaseEnv } from "./env";
import type { Database } from "./types";

/** Supabase as the signed-in user, for server components and server actions. */
export async function serverClient() {
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Server components can't set cookies; proxy.ts refreshes the session before they run.
        for (const { name, value, options } of list) {
          try {
            store.set(name, value, options);
          } catch (err) {
            if (!(err instanceof Error && /Cookies can only be modified/.test(err.message))) throw err;
          }
        }
      },
    },
  });
}
