import { describe, expect, it } from "vitest";

import { readText } from "../read/blocks";
import { siteOf, windowOf, windowUrl } from "./appData";
import { makeRequest } from "./requests";

describe("window sources", () => {
  it("round-trips an app and a title with spaces and slashes", () => {
    const url = windowUrl("Google Chrome", "Q3 plan / draft 2");
    expect(url).toBe("origami-window://app/Google%20Chrome/Q3%20plan%20%2F%20draft%202");
    expect(windowOf(url)).toEqual({ app: "Google Chrome", title: "Q3 plan / draft 2" });
    expect(siteOf(url)).toBe("Google Chrome");
  });
  it("leaves web pages alone", () => {
    expect(windowOf("https://www.example.com/a")).toBeNull();
    expect(siteOf("https://www.example.com/a")).toBe("example.com");
  });
  it("lets the server accept a window as a page, and still refuses other schemes", () => {
    const doc = (url: string) => ({ docs: [{ id: "t1", url, title: "x", blocks: [] }] });
    expect(makeRequest.safeParse(doc(windowUrl("Preview", "a.pdf"))).success).toBe(true);
    expect(makeRequest.safeParse(doc("file:///etc/passwd")).success).toBe(false);
    expect(makeRequest.safeParse(doc("javascript:alert(1)")).success).toBe(false);
  });
});

describe("readText", () => {
  const tab = { id: "t2", url: windowUrl("Notes", "Trip"), title: "Trip" };
  it("makes one numbered block per line, squashing whitespace and dropping repeats and crumbs", () => {
    expect(readText(["  Day 1:\tHampi  ", "Day 1: Hampi", "x", "", "Day 2: Badami"], tab)).toEqual({
      ...tab,
      blocks: [
        { id: "t2.1", text: "Day 1: Hampi" },
        { id: "t2.2", text: "Day 2: Badami" },
      ],
    });
  });
  it("retains repeated prices, single digits and long unpunctuated text", () => {
    const text = "z".repeat(7000);
    const blocks = readText(["First", "₹120", "2", "Second", "₹120", "2", text], tab).blocks;
    expect(blocks.slice(0,6).map((b) => b.text)).toEqual(["First", "₹120", "2", "Second", "₹120", "2"]);
    expect(blocks.slice(6).map((b) => b.text).join("")).toBe(text);
    expect(blocks.every((b) => b.text.length <= 500)).toBe(true);
  });
  it("stops at the size cap", () => {
    expect(readText(["aaaa", "bbbb", "cccc"], tab, { maxChars: 9 }).blocks.map((b) => b.text)).toEqual(["aaaa", "bbbb"]);
  });
});
