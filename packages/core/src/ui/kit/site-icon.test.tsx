// @vitest-environment happy-dom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { windowUrl } from "../../pipeline/appData";
import { SiteIcon } from "./site-icon";

describe("SiteIcon", () => {
  const icon = (url: string) => render(<SiteIcon url={url} />).container.firstElementChild as HTMLElement;
  it("draws the site's initial, without www, keeps it out of the text, and loads nothing", () => {
    const el = icon("https://www.gsmarena.com/x");
    expect(el.dataset.initial).toBe("g");
    expect(el.textContent).toBe("");
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector("img")).toBeNull();
  });
  it("draws the app's initial for a window", () => {
    expect(icon(windowUrl("Numbers", "Budget")).dataset.initial).toBe("N");
  });
});
