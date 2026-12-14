import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { expect, it } from "vitest";
import { MacFilm, Completion } from "./mac-film";

it("shows the same reviewed sources in the notch and workspace without requiring input", () => {
  const { document } = parseHTML(renderToStaticMarkup(<MacFilm/>));
  const tour = document.querySelector("#tour")!;
  const screen = tour.querySelector('[aria-hidden="true"]')!;
  expect(screen.textContent).toContain("Make a study plan");
  expect(screen.textContent?.match(/Notes selection/g)).toHaveLength(2);
  // Also present in the title bar of the open document.
  expect(screen.textContent?.match(/Interview guide\.pdf/g)).toHaveLength(3);
  for (const app of ["Notes", "Preview"]) {
    expect(screen.querySelectorAll('img[src="/guide/macos/' + app + '.png"]')).toHaveLength(3);
  }
  expect(screen.querySelectorAll("button,input,a")).toHaveLength(0);
  expect(tour.querySelector("a")?.getAttribute("href")).toBe("#examples");
  expect(tour.querySelector("ol")?.children).toHaveLength(8);
});

it.each([[0, "0%"], [1, "33%"], [2, "67%"], [3, "100%"]] as const)("matches the study widget to %i completed days", (count, percent) => {
  const { document } = parseHTML(renderToStaticMarkup(<Completion count={count}/>));
  expect(document.querySelector("span")?.textContent).toBe(percent);
  expect(document.querySelector("small")?.textContent).toBe(count + " of 3 complete");
  expect(document.querySelectorAll('[data-filled="true"]')).toHaveLength(count);
  expect(document.querySelectorAll('[data-filled="false"]')).toHaveLength(3 - count);
});
