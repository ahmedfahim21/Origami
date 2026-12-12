import { describe, expect, it } from "vitest";

import { ALLOWED, CATALOG, catalogText } from "./catalog";
import { REGISTRY } from "./registry";

describe("the component catalog and the sandbox registry", () => {
  it("lists exactly the modules the sandbox can load", () => {
    expect(Object.keys(REGISTRY).sort()).toEqual(Object.keys(ALLOWED).sort());
  });

  it("every name the model may import is really exported", () => {
    const missing: string[] = [];
    for (const [path, rule] of Object.entries(ALLOWED)) {
      const mod = REGISTRY[path] as Record<string, unknown>;
      if (rule.names !== "any") for (const name of rule.names) if (!(name in mod)) missing.push(`${path} ${name}`);
      if (rule.defaultName && mod.default === undefined) missing.push(`${path} default`);
    }
    expect(missing).toEqual([]);
  });

  it("offers a library large enough to design with", () => {
    const components = CATALOG.filter((e) => e.path.startsWith("@/components/"));
    expect(components.length).toBeGreaterThanOrEqual(45);
    expect(catalogText()).toContain("@/components/ui/map");
    // Named and default exports are spelled as the import line to write.
    expect(catalogText()).toContain('- import { HaloSegmented } from "@/components/ui/halo-segmented":');
    expect(catalogText()).toMatch(/- import LiquidSlider from "@\/components\/kokonutui\/liquid-slider":/);
  });
});
