import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { expect, it } from "vitest";
import { InstallSteps, MacDownload } from "./mac-download";
import { macInstaller, macRequirements, releases, version } from "@/lib/mac-release";

it("offers a direct DMG link before hydration and points at the matching release", () => {
  const { document } = parseHTML(renderToStaticMarkup(<main><MacDownload/><InstallSteps/></main>));
  const link = document.querySelector("a[download]");
  expect(link?.getAttribute("href")).toBe(macInstaller);
  expect(macInstaller).toBe(`https://github.com/ahmedfahim21/Origami/releases/download/v${version}/Origami-${version}-arm64.dmg`);
  expect(document.querySelector(`a[href="${releases}/tag/v${version}"]`)).toBeTruthy();
  expect(macRequirements).toContain("Apple silicon");
  const steps = [...document.querySelectorAll("li")].map(step => step.textContent);
  expect(steps).toEqual([expect.stringContaining("Applications"), expect.stringContaining("dismiss"), expect.stringContaining("Open Anyway")]);
  expect(steps[2]).toContain("trust this download");
});
