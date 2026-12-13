import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DirectionAwareTabs } from "@/components/ui/direction-aware-tabs";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { RollingNumber } from "@/components/ui/rolling-number";

it("starts with the first supplied tab and exposes only its panel", () => {
  const html = renderToStaticMarkup(<DirectionAwareTabs tabs={[
    { id: 12, label: "Costs", content: "Rent" },
    { id: 3, label: "Route", content: "Commute" },
  ]} />);
  expect(html).toContain('role="tabpanel"');
  expect(html).toContain("Rent");
  expect(html).not.toContain("Commute");
  expect(renderToStaticMarkup(<DirectionAwareTabs tabs={[]} />)).toBe("");
});

it("labels both focusable handles of a range", () => {
  const html = renderToStaticMarkup(<Slider aria-label="Budget" value={[25, 75]} />);
  expect(html.match(/role="slider"/g)).toHaveLength(2);
  expect(html).toContain('aria-label="Budget 1"');
  expect(html).toContain('aria-label="Budget 2"');
});

it("uses the same scale for progress and the accessible value", () => {
  const html = renderToStaticMarkup(<Progress value={2} max={8} />);
  expect(html).toContain('aria-valuenow="2"');
  expect(html).toContain('aria-valuemax="8"');
  expect(html).toContain('translateX(-75%)');
});

it("provides one stable answer to assistive technology during a roll", () => {
  const html = renderToStaticMarkup(<RollingNumber value={85} format={n => n + "%"} />);
  expect(html).toContain('class="sr-only">85%');
  expect(html).toContain('aria-hidden="true"');
});
