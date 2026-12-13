import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { publicMetadata } from "./public-metadata";

it("links public previews to their own page and a full-size local image", () => {
  const origin = "https://origami.ahmedfahim.dev";
  const file = readFileSync(new URL("../../public/origami-for-mac.png", import.meta.url));
  expect(file.toString("ascii", 1, 4)).toBe("PNG");
  const images = [{
    url: origin + "/origami-for-mac.png", type: "image/png",
    width: file.readUInt32BE(16), height: file.readUInt32BE(20),
    alt: "Origami for Mac — Turn what’s open into a little app.",
  }];
  expect([images[0].width, images[0].height]).toEqual([1200, 630]);
  for (const path of ["/", "/docs", "/privacy"] as const) {
    const metadata = publicMetadata(path);
    const url = origin + path;
    const title = expect.stringContaining({ "/": "Origami for Mac", "/docs": "Mac guide", "/privacy": "Privacy policy" }[path]);
    const description = metadata.description;
    expect(description).toMatch(/^.{50,160}$/);
    expect(metadata).toEqual({
      title: { absolute: title }, description, alternates: { canonical: url },
      openGraph: { type: "website", siteName: "Origami", title, description, url, images },
      twitter: { card: "summary_large_image", title, description, images },
    });
  }
});
