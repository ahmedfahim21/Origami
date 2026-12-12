import { readText, windowUrl } from "@origami/core";
import { describePicture, extractItems, extractRequest } from "@origami/core/server";

import { handle } from "@/lib/handle";

/** Reuse an existing app's fields when adding a page, window or picture. */
export const POST = handle("read", extractRequest, async (body, { signal }) => {
  if ("tab" in body) return Response.json({ items: await extractItems(body.tab, body.idea, { signal }) });
  const { png, app, tabId } = body.picture;
  const title = "Picture from " + app;
  const tab = readText(await describePicture(png, app), { id: tabId, url: windowUrl(app, title), title });
  return Response.json({ items: await extractItems(tab, body.idea, { signal }) });
});
