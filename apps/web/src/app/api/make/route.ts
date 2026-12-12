import { readText, windowUrl } from "@origami/core";
import type { MakeEvent, TabDoc } from "@origami/core";
import { describePicture, makeApp, makeRequest } from "@origami/core/server";

import { handle } from "@/lib/handle";
import { lines } from "@/lib/stream";
import { writer } from "@/lib/writer";

/**
 * An app in one go, for the Mac notch: pictures it couldn't read are described first and sent
 * back as pages, then the idea, each source as it's read, the data, and the app, one MakeEvent per line.
 */
export const POST = handle("build", makeRequest, async ({ docs, pictures = [], goal, about, interactive, question }, { signal }) => {
  const described = await Promise.all(
    pictures.map(async (p) =>
      readText(await describePicture(p.png, p.app), { id: p.tabId, url: windowUrl(p.app, `Picture from ${p.app}`), title: `Picture from ${p.app}` }),
    ),
  );
  return lines(withPictures(described, makeApp([...docs, ...described], { ...writer, goal, about, interactive, question, signal })));
});

async function* withPictures(described: TabDoc[], rest: AsyncGenerator<MakeEvent>): AsyncGenerator<MakeEvent> {
  if (described.length) yield { type: "pictures", docs: described };
  yield* rest;
}
