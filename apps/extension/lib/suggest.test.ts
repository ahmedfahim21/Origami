import { describe, expect, it } from "vitest";

import { archetypeOf, offersFor } from "./suggest";

describe("archetypeOf", () => {
  it.each([
    ["https://www.amazon.in/Sony-WH-1000XM5/dp/B09XS7JWHH", "Sony WH-1000XM5", "products"],
    ["https://arxiv.org/abs/2401.00001", "Scaling laws", "papers"],
    ["https://boards.greenhouse.io/acme/jobs/123", "Backend Engineer", "jobs"],
    ["https://acme.com/careers/backend-engineer", "Backend Engineer at Acme", "jobs"],
    ["https://www.japan-guide.com/e/e4000.html", "Osaka", "travel"],
    ["https://docs.python.org/3/library/asyncio.html", "asyncio", "docs"],
    ["https://www.magicbricks.com/propertyDetails/2-BHK-1100", "2 BHK flat", "property"],
    ["https://www.seriouseats.com/the-best-dal", "The best dal", "recipes"],
    ["https://myblog.test/notes", "Things to do in Lisbon", "travel"],
  ])("knows %s", (url, title, type) => {
    expect(archetypeOf(url, title)).toBe(type);
  });
  it("offers nothing for pages it can't place, or addresses that aren't the web", () => {
    expect(archetypeOf("https://news.test/today", "Today's news")).toBeNull();
    expect(archetypeOf("not a url", "x")).toBeNull();
  });
});

describe("offersFor", () => {
  const tab = (id: number, url: string, title = "") => ({ id, url, title });
  it("groups tabs of one kind, biggest group first, and leaves out singles", () => {
    const offers = offersFor([
      tab(1, "https://www.amazon.in/a/dp/1"),
      tab(2, "https://news.test/"),
      tab(3, "https://www.flipkart.com/b/p/2"),
      tab(4, "https://arxiv.org/abs/1"),
      tab(5, "https://www.gsmarena.com/c.php"),
      tab(6, "https://www.japan-guide.com/x"),
      tab(7, "https://www.tripadvisor.in/y"),
    ]);
    expect(offers).toEqual([
      { type: "products", title: "Compare these 3 products", goal: "Compare these side by side and help me choose, with my limits like budget", tabIds: [1, 3, 5] },
      { type: "travel", title: "Plan a trip from 2 pages", goal: "Plan an itinerary from these, with a map", tabIds: [6, 7] },
    ]);
  });
  it("caps a group at the most tabs an app can read", () => {
    const many = Array.from({ length: 15 }, (_, n) => tab(n, `https://arxiv.org/abs/${n}`));
    expect(offersFor(many)[0]!.tabIds).toHaveLength(12);
    expect(offersFor(many)[0]!.title).toBe("An evidence matrix from 12 papers");
  });
});
