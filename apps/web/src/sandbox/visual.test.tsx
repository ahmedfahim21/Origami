import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { artFor } from "@/lib/art";
import { AppVisual, RuntimeContext, type Runtime } from "./origami";

const idea = { kind: "plan", title: "Jaipur", item: "stop", pitch: "Three days", fields: [] } as const;
function visual(images: string[]) {
  const runtime: Runtime = {
    idea: { ...idea, fields: [] }, fields: [], saved: {}, save: vi.fn(), open: vi.fn(),
    items: images.map((image, i) => ({ image, name: "Stop " + i, id: String(i), site: "a.test", url: "https://a.test/", facts: {} })),
  };
  return renderToStaticMarkup(<RuntimeContext.Provider value={runtime}><AppVisual /></RuntimeContext.Provider>);
}

describe("illustrations and source pictures", () => {
  it.each([
    ["Jaipur trip", "jaipur"], ["Bengaluru rent", "bengaluru"], ["Kannada in Bengaluru", "market"],
    ["IIT Madras", "campus"], ["Vegetarian dinner", "food"], ["Laptop finder", "technology"],
    ["Interview prep", "study"], ["Hampi trip", "travel"],
  ])("selects existing artwork for %s", (title, expected) => {
    const src = artFor({ ...idea, title });
    expect(src).toBe("/art/" + expected + ".webp");
    expect(existsSync("public" + src)).toBe(true);
  });
  it("leaves unrelated tools alone", () => {
    expect(artFor({ ...idea, title: "Monthly savings" })).toBeNull();
  });
  it("keeps decorative artwork out of the source controls", () => {
    const html = visual(["http://a.test/insecure"]);
    expect(html).toContain('src="/art/jaipur.webp"');
    expect(html).toContain('alt=""');
    expect(html).not.toContain("<button");
  });
  it("prefers unique source photos and labels the link with the matching item", () => {
    const html = visual(["https://a.test/fort.jpg", "https://a.test/fort.jpg"]);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain("Open source for Stop 0");
    expect(html).toContain('src="https://a.test/fort.jpg"');
    expect(html).toContain('no-referrer');
    expect(html).not.toContain("/art/");
  });
});
