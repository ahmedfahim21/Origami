import { z } from "zod";

import { fetchPage, PageError } from "@/lib/fetchPage";
import { ownWith, preflight } from "@/lib/handle";

export const readRequest = z.object({ pages: z.array(z.object({ id: z.string().regex(/^t\d+$/), url: z.url() })).min(1).max(8) });

/**
 * Read pages on the server, for the web app (the extension reads open tabs itself).
 * Costs no allowance: no model is called. Each page succeeds or fails on its own.
 */
export const POST = ownWith(readRequest, async ({ pages }, { signal }) => {
  const results = await Promise.all(
    pages.map(async ({ id, url }) => {
      try {
        return { id, url, doc: await fetchPage(url, id, signal) };
      } catch (err) {
        if (err instanceof PageError || (err instanceof Error && (err.name === "TimeoutError" || /ENOTFOUND|ECONNREFUSED|ECONNRESET|fetch failed/.test(`${err.message} ${(err as { cause?: { code?: string } }).cause?.code ?? ""}`)))) {
          return { id, url, error: err instanceof PageError ? err.message : `Couldn't open ${new URL(url).hostname}.` };
        }
        throw err;
      }
    }),
  );
  return Response.json({ pages: results });
});
export const OPTIONS = preflight;
