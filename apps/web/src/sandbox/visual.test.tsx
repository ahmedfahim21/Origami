import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { artFor } from "@/lib/art";
import LiquidSlider from "@/components/kokonutui/liquid-slider";
import { DEMO_DATA } from "@/lib/demo";
import { CompareBars, toRuntimeItems, AppVisual, WeekStrip, RuntimeContext, type Runtime } from "./origami";

const idea = { kind: "plan", title: "Jaipur", item: "stop", pitch: "Three days", fields: [] } as const;
function visual(images: string[]) {
  const runtime: Runtime = {
    idea: { ...idea, fields: [] }, fields: [], saved: {}, save: vi.fn(), open: vi.fn(),
    items: images.map((image, i) => ({ image, name: "Stop " + i, id: String(i), site: "a.test", url: "https://a.test/", facts: {} })),
  };
  return renderToStaticMarkup(<RuntimeContext.Provider value={runtime}><AppVisual /></RuntimeContext.Provider>);
}

describe("illustrations and source pictures", () => {
  it("keeps hours on a horizontal control and seven calendar days on one row", () => {
    const html = renderToStaticMarkup(<LiquidSlider label="Hours per day" unit="h" value={3} min={1} max={8} />);
    expect(html).toContain('data-slot="slider"');
    expect(html).toContain("Hours per day");
    expect(html).not.toContain("<svg");
    const week = renderToStaticMarkup(<WeekStrip start={8} selected={9} completed={[8]} onSelect={vi.fn()} />);
    expect(week).toContain("Week 2");
    expect(week).toContain("Day 8, complete");
    expect(week.match(/<button/g)).toHaveLength(7);
    expect(week.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
  it.each([
    ["2BHK in Pune", "housing"], ["IPL fixtures", "cricket"], ["Compare EVs", "car"], ["Balcony plants", "garden"],
    ["Wedding budget", "wedding"], ["Telugu films", "cinema"], ["Astronomy quiz", "astronomy"], ["DSLR", "camera"],
    ["Jaipur trip", "jaipur"], ["Bengaluru rent", "bengaluru"], ["Kannada in Bengaluru", "market"],
    ["IIT Madras", "campus"], ["Vegetarian dinner", "food"], ["Laptop finder", "technology"],
    ["Apple Music playlist", "music"], ["Bengaluru 10K training", "fitness"], ["Mail follow-ups", "work"],
    ["Monthly savings", "budget"], ["Galaxy S25", "technology"], ["Interview prep", "study"], ["Hampi trip", "travel"],
  ])("selects existing artwork for %s", (title, expected) => {
    const src = artFor({ ...idea, title });
    expect(src).toBe("/art/" + expected + ".webp");
    expect(existsSync("public" + src)).toBe(true);
  });
  it("uses the actual subject ahead of incidental goals in the pitch", () => {
    expect(artFor({ kind: "decide", title: "iPhone 16 vs Galaxy S25", item: "phone offer", pitch: "See your savings" }))
      .toBe("/art/technology.webp");
  });
  it("charts the filtered IDs using original values and excludes disputed evidence", () => {
    const data = structuredClone(DEMO_DATA);
    data.items[0].facts.budget.alternatives = [{ tabId: "t1", text: "2/5", quote: null }];
    const items = toRuntimeItems(data, () => "Notes");
    const runtime: Runtime = { idea: data.idea, fields: data.idea.fields, items, saved: {}, save: vi.fn(), open: vi.fn() };
    const chart = (rows: typeof items) => renderToStaticMarkup(<RuntimeContext.Provider value={runtime}>
      <CompareBars field="budget" items={rows} />
    </RuntimeContext.Provider>);
    const html = chart(items.map(item => ({ ...item, facts: {} })));
    expect(html).toContain("Compare by");
    expect(html).toContain("Unavailable");
    expect(html).toContain("scaleX(0.4)");
    expect(html).toContain("5/5");
    expect(html).not.toContain("4/5");
    expect(chart(items.slice(1))).not.toContain("IIT Madras");
    expect(chart(items.slice(2))).toBe("");
  });
  it("leaves unrelated tools alone", () => {
    expect(artFor({ ...idea, title: "Pet names" })).toBeNull();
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
