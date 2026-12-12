import { parseHTML } from "linkedom";
import { describe, expect, it, vi } from "vitest";

import { readBlocks, readImages, readPage, readPreview } from "./blocks";

const page = (body: string, head = "") => parseHTML(`<!doctype html><html><head><title> A  page </title>${head}</head><body>${body}</body></html>`).document as unknown as Document;
const texts = (body: string, head = "") => readBlocks(page(body, head), "t1").map((b) => b.text);

describe("readBlocks", () => {
  it("numbers blocks in page order", () => {
    expect(readBlocks(page("<h1>Title</h1><p>One <b>bold</b> line.</p><p>Two.</p>"), "t3")).toEqual([
      { id: "t3.1", text: "# Title" },
      { id: "t3.2", text: "One bold line." },
      { id: "t3.3", text: "Two." },
    ]);
  });
  it("keeps a table row together", () =>
    expect(texts("<table><tr><th>Battery</th><td>18 hours</td></tr><tr><th>RAM</th><td>16 GB</td></tr></table>")).toEqual(["Battery | 18 hours", "RAM | 16 GB"]));
  it("joins a term to its definition", () => expect(texts("<dl><dt>Cook time</dt><dd>30 min</dd></dl>")).toEqual(["Cook time: 30 min"]));
  it("skips navigation, scripts and hidden elements", () =>
    expect(texts('<nav>Home</nav><script>x()</script><p aria-hidden="true">no</p><p>Yes</p><footer>©</footer>')).toEqual(["Yes"]));
  it("drops repeats", () => expect(texts("<p>Same</p><p>Same</p>")).toEqual(["Same"]));
  it("keeps text that sits directly in a div", () => expect(texts("<div>Loose <div>Inner</div> tail</div>")).toEqual(["Loose", "Inner", "tail"]));
  it("puts a shop's structured data first", () => {
    const ld = '<script type="application/ld+json">{"@type":"Product","name":"Air","offers":{"price":99900,"priceCurrency":"INR"},"image":"https://x/y.png"}</script>';
    expect(texts("<p>Body</p>", ld)).toEqual(["name: Air", "offers.price: 99900", "offers.priceCurrency: INR", "Body"]);
  });
  it("reports malformed structured data and still reads the page", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(texts("<p>Body</p>", '<script type="application/ld+json">{oops</script>')).toEqual(["Body"]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
  it("stops at the size limit", () => expect(readBlocks(page("<p>aaaa</p><p>bbbb</p><p>cccc</p>"), "t1", { maxChars: 9 })).toHaveLength(2));
  it("splits a long paragraph at sentence ends", () => {
    const sentence = `${"word ".repeat(60).trim()}.`;
    const out = texts(`<p>${sentence} ${sentence.replace("word", "Other")}</p>`);
    expect(out).toHaveLength(2);
    expect(out.every((t) => t.endsWith("."))).toBe(true);
  });
});

describe("readPage", () => {
  it("returns every field", () =>
    expect(readPage(page("<p>Hi</p>"), { id: "t1", url: "https://a.test/" })).toEqual({
      id: "t1",
      url: "https://a.test/",
      title: "A page",
      blocks: [{ id: "t1.1", text: "Hi" }],
      images: [],
    }));
});

describe("readPreview", () => {
  it("takes the share image and description from meta tags", () => {
    const { document } = parseHTML(`<html><head><base href="https://a.test/p/"><meta property="og:image" content="/img/x.jpg"><meta name="description" content="  A   page about things. "></head><body></body></html>`);
    expect(readPreview(document as unknown as Document)).toEqual({ image: "https://a.test/img/x.jpg", description: "A page about things." });
  });
  it("gives nothing when there's nothing, and refuses odd image schemes", () => {
    const { document } = parseHTML(`<html><head><meta property="og:image" content="javascript:alert(1)"></head><body></body></html>`);
    expect(readPreview(document as unknown as Document)).toEqual({ image: null, description: null });
  });
});

describe("readImages", () => {
  it("reads responsive and lazy pictures without dimensions, excluding tracking pixels and unsafe URLs", () => {
    const { document } = parseHTML('<html><head><base href="https://a.test/"></head><body>' +
      '<img alt="Hawa Mahal" src="/placeholder.png" data-src="/palace.jpg">' +
      '<img alt="Amer Fort" srcset="/small.jpg 300w, /fort.jpg 960w, /huge.jpg 3000w">' +
      '<img alt="Jaipur skyline" data-srcset="one.jpg 1x, two.jpg 2x">' +
      '<img alt="Jaipur logo" src="logo.png"><img alt="Jaipur map" height="1" src="track">' +
      '<img alt="Another photo" src="https://user:pass@a.test/secret.jpg"></body></html>');
    expect(readImages(document as unknown as Document)).toEqual([
      { src: "https://a.test/palace.jpg", alt: "Hawa Mahal" },
      { src: "https://a.test/fort.jpg", alt: "Amer Fort" },
      { src: "https://a.test/two.jpg", alt: "Jaipur skyline" },
    ]);
  });

  it("keeps the share image first, then photos with alt text, and skips icons, blanks and repeats", () => {
    const { document } = parseHTML(`<html><head><title>Spots</title><base href="https://a.test/g/"><meta property="og:image" content="/share.jpg"></head><body>
      <img src="castle.jpg" alt="Osaka Castle Park in bloom" width="800">
      <img src="castle.jpg" alt="Osaka Castle Park again" width="800">
      <img src="icon.png" alt="Search icon" width="24">
      <img src="nolabel.jpg" alt="" width="800">
      <img data-src="https://cdn.test/kema.jpg" alt=" Kema   Sakuranomiya " width="600">
      <img src="javascript:alert(1)" alt="evil picture" width="600">
    </body></html>`);
    expect(readImages(document as unknown as Document)).toEqual([
      { src: "https://a.test/share.jpg", alt: "Spots", share: true },
      { src: "https://a.test/g/castle.jpg", alt: "Osaka Castle Park in bloom" },
      { src: "https://cdn.test/kema.jpg", alt: "Kema Sakuranomiya" },
    ]);
  });
});
