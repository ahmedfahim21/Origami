// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { readBlocks } from "./blocks";
import { locate } from "./locate";

const find = (body: string, quote: string, value: string | null = null) => {
  document.body.innerHTML = body;
  return locate(document, quote, value);
};

describe("locate", () => {
  it("finds a table row", () => expect(find("<table><tbody><tr><th>RAM</th><td>16 GB</td></tr></tbody></table>", "RAM | 16 GB")?.toString()).toBe("RAM16 GB"));
  it("narrows to the value", () => expect(find("<table><tbody><tr><th>RAM</th><td>about 16 GB</td></tr></tbody></table>", "RAM | about 16 GB", "16 GB")?.toString()).toBe("16 GB"));
  it("picks the value inside the right line, not its first mention", () => {
    const range = find('<p>16 GB maybe.</p><p id="b">It has 16 GB.</p>', "It has 16 GB.", "16 GB");
    expect(range?.startContainer.parentElement?.id).toBe("b");
  });
  it("keeps the whole line when the value is spread over it", () => expect(find("<p>It has <b>16</b> GB.</p>", "It has 16 GB.", "16 GB")?.toString()).toBe("It has 16 GB."));
  it("finds a heading and a definition", () => {
    expect(find("<h2>Specs</h2>", "# Specs")?.toString()).toBe("Specs");
    expect(find("<dl><dt>Cook</dt><dd>30 min</dd></dl>", "Cook: 30 min", "30 min")?.toString()).toBe("30 min");
  });
  it("finds one sentence of a long paragraph", () => expect(find("<p>First one. Second one.</p>", "Second one.", "Second one.")?.toString()).toBe("Second one."));
  it("is null when the page no longer says it", () => expect(find("<p>Other</p>", "Gone")).toBeNull());
  it("finds every line it reads", () => {
    document.body.innerHTML = "<div>Loose <i>text</i><br>more<p>One</p>tail</div><ul><li>Two</li></ul>";
    for (const { text } of readBlocks(document, "t1")) expect(locate(document, text, null), text).not.toBeNull();
  });
});
