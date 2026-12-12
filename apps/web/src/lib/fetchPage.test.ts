import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.fn();
vi.mock("node:dns/promises", () => ({ lookup: (...a: unknown[]) => lookup(...a) }));

const { fetchPage, PageError, privateAddress } = await import("./fetchPage");

const page = (html: string, headers: Record<string, string> = {}) => new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const net = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", net);
  lookup.mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
});
afterEach(() => {
  net.mockReset();
  lookup.mockReset();
  vi.unstubAllGlobals();
});

describe("privateAddress", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])("refuses %s", (ip) => expect(privateAddress(ip)).toBe(true));
  it.each(["93.184.215.14", "8.8.8.8", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8"])("allows %s", (ip) => expect(privateAddress(ip)).toBe(false));
});

describe("fetchPage", () => {
  it("reads a public page into numbered blocks, with links resolved against it", async () => {
    net.mockResolvedValue(page('<html><head><title>Air</title><meta property="og:image" content="/air.jpg"></head><body><main><img data-src="side.jpg" alt="MacBook Air in blue"><h1>MacBook Air</h1><p>Price ₹99,900 with a long enough sentence to count as a block of text.</p></main></body></html>'));
    const doc = await fetchPage("https://shop.test/air", "t3");
    expect(doc.id).toBe("t3");
    expect(doc.url).toBe("https://shop.test/air");
    expect(doc.title).toBe("Air");
    expect(doc.blocks.length).toBeGreaterThan(0);
    expect(doc.blocks.every((b) => b.id.startsWith("t3."))).toBe(true);
    expect(doc.blocks.map((b) => b.text).join(" ")).toContain("₹99,900");
    expect(doc.images).toEqual([
      { src: "https://shop.test/air.jpg", alt: "Air", share: true },
      { src: "https://shop.test/side.jpg", alt: "MacBook Air in blue" },
    ]);
    expect(net.mock.calls[0]![1]!.redirect).toBe("manual");
  });
  it.each([
    ["a private address", "http://192.168.1.1/admin", /isn't a public website/],
    ["localhost by name", "http://localhost:4747/api/me", /isn't a public website/],
    ["cloud metadata", "http://169.254.169.254/latest/meta-data", /isn't a public website/],
    ["a file", "file:///etc/passwd", /Only web pages/],
    ["a link with a password", "https://u:p@shop.test/", /password/],
  ])("refuses %s without fetching it", async (_, url, why) => {
    lookup.mockImplementation(async (host: string) => [{ address: host === "localhost" ? "127.0.0.1" : "93.184.215.14", family: 4 }]);
    await expect(fetchPage(url, "t1")).rejects.toThrow(why);
    expect(net).not.toHaveBeenCalled();
  });
  it("refuses a public name that points at a private address", async () => {
    lookup.mockResolvedValue([{ address: "93.184.215.14", family: 4 }, { address: "10.0.0.5", family: 4 }]);
    await expect(fetchPage("https://sneaky.test/", "t1")).rejects.toBeInstanceOf(PageError);
    expect(net).not.toHaveBeenCalled();
  });
  it("follows a redirect to a public page, but not to a private one", async () => {
    net.mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "https://shop.test/new" } })).mockResolvedValueOnce(page("<title>New</title><p>Moved here, with enough words to make a block.</p>"));
    expect((await fetchPage("https://shop.test/old", "t1")).url).toBe("https://shop.test/new");

    net.mockReset();
    net.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "http://127.0.0.1:54321/rest/v1/" } }));
    await expect(fetchPage("https://shop.test/old", "t1")).rejects.toThrow(/isn't a public website/);
    expect(net).toHaveBeenCalledTimes(1);
  });
  it("says why when the page can't be read", async () => {
    net.mockResolvedValueOnce(new Response("no", { status: 404 }));
    await expect(fetchPage("https://shop.test/gone", "t1")).rejects.toThrow("shop.test answered 404.");
    net.mockResolvedValueOnce(new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
    await expect(fetchPage("https://shop.test/a.pdf", "t1")).rejects.toThrow("shop.test sent application/pdf rather than a web page.");
    net.mockResolvedValueOnce(page("x", { "content-length": "9000000" }));
    await expect(fetchPage("https://shop.test/huge", "t1")).rejects.toThrow(/too big/);
  });
  it("gives up on endless redirects", async () => {
    net.mockImplementation(async () => new Response(null, { status: 302, headers: { location: "https://shop.test/again" } }));
    await expect(fetchPage("https://shop.test/", "t1")).rejects.toThrow("That link redirects too many times.");
  });
});
