import { describe, expect, it } from "vitest";

import { sourceLink } from "./sourceLink";

describe("sourceLink", () => {
  it("highlights the value when the quote contains it", () => {
    expect(sourceLink({ url: "https://shop.test/air", quote: "Price ₹99,900 incl. tax", value: "₹99,900" })).toBe("https://shop.test/air#:~:text=%E2%82%B999%2C900");
  });
  it("falls back to the quote's first words", () => {
    expect(sourceLink({ url: "https://a.test/x", quote: "Battery lasts up to eighteen hours of video playback on a single charge", value: "18 h" })).toBe(
      "https://a.test/x#:~:text=Battery%20lasts%20up%20to%20eighteen%20hours%20of%20video",
    );
  });
  it("replaces any fragment already on the link, and escapes the fragment syntax", () => {
    expect(sourceLink({ url: "https://a.test/x#top", quote: "well-known, safe & sound", value: null })).toBe("https://a.test/x#:~:text=well%2Dknown%2C%20safe%20%26%20sound");
  });
  it("opens the page as it is with no quote", () => {
    expect(sourceLink({ url: "https://a.test/x#top", quote: null, value: "3" })).toBe("https://a.test/x");
  });
});
