import { readText, windowUrl } from "@origami/core";
import { describePicture, makeApp, makeRequest } from "@origami/core/server";

import { handle, preflight } from "@/lib/handle";
import { lines } from "@/lib/stream";

/**
 * An app in one go, for the Mac notch: pictures it couldn't read are described first,
 * then the idea, each source as it's read, the data, and the app, one MakeEvent per line.
 */
export const POST = handle("build", makeRequest, async ({ docs, pictures = [], goal, about }, { signal }) => {
  const described = await Promise.all(
    pictures.map(async (p) => readText(await describePicture(p.png, p.app), { id: p.tabId, url: windowUrl(p.app, `Picture from ${p.app}`), title: `Picture from ${p.app}` })),
  );
  return lines(makeApp([...docs, ...described], { goal, about, signal }));
});
export const OPTIONS = preflight;
