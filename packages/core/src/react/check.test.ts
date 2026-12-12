import { describe, expect, it } from "vitest";

import type { AppData } from "../types";
import { type Allowed, checkAppCode, cleanCode } from "./check";

const allowed: Allowed = {
  react: { names: new Set(["useState", "useMemo"]), defaultName: "React" },
  origami: { names: new Set(["useApp", "Fact", "num"]) },
  "@/components/ui/button": { names: new Set(["Button"]) },
  "lucide-react": { names: "any" },
};

const data: AppData = {
  idea: {
    kind: "decide",
    title: "Pick a phone",
    pitch: "",
    item: "phone",
    fields: [
      { key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" },
      { key: "refresh", label: "Refresh rate", kind: "number", unit: "Hz", better: "higher" },
    ],
  },
  tabs: [{ id: "t1", url: "https://shop.example/a", title: "A" }],
  items: [
    {
      id: "i1",
      tabId: "t1",
      name: "Phone A",
      facts: {
        price: { text: "₹1,29,999", num: 129999, blockIds: ["t1.1"], quote: "₹1,29,999", confirmed: true },
        refresh: { text: "120 Hz", num: 120, blockIds: ["t1.2"], quote: "120 Hz", confirmed: true },
      },
    },
  ],
};

const app = (body: string, imports = `import { useApp, Fact, num } from "origami";`) => `${imports}
import { Button } from "@/components/ui/button";
export default function App() {
  const { items } = useApp();
  ${body}
}`;

describe("checkAppCode", () => {
  it("passes a clean app and returns runnable CommonJS", () => {
    const r = checkAppCode(app(`return <div>{items.map((i) => <Fact key={i.id} item={i} field="price" />)}<Button>Go</Button></div>;`), allowed, data);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.js).toContain("React.createElement");
    expect(r.js).toContain("require('origami')");
  });

  it("strips a code fence the model added", () => {
    expect(cleanCode("```tsx\nconst a = 1;\n```")).toBe("const a = 1;");
  });

  it("rejects modules outside the catalog and names a module doesn't export", () => {
    const r = checkAppCode(app(`return null;`, `import { useApp } from "origami";\nimport axios from "axios";\nimport { Slider } from "@/components/ui/button";`), allowed, data);
    expect(r.ok).toBe(false);
    expect(r.js).toBeNull();
    expect(r.errors.join("\n")).toContain(`"axios" isn't available`);
    expect(r.errors.join("\n")).toContain("Slider");
  });

  it("requires the app to use origami and export a component", () => {
    const r = checkAppCode(`import { Button } from "@/components/ui/button";\nfunction App() { return null; }`, allowed, data);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(2);
  });

  it.each([
    ["fetch", `fetch("/x");`],
    ["storage", `localStorage.setItem("a", "b");`],
    ["the page around", `window.parent.postMessage("x", "*");`],
    ["web address", `const u = "https://evil.example/?d=1";`],
    ["image beacon", `new Image();`],
    ["dangerouslySetInnerHTML", `const p = { dangerouslySetInnerHTML: { __html: "" } };`],
  ])("bans %s", (_name, line) => {
    const r = checkAppCode(app(`${line}\n  return null;`), allowed, data);
    expect(r.ok).toBe(false);
  });

  it("rejects a fact typed into the code instead of read from the data", () => {
    const r = checkAppCode(app(`return <p>Only ₹1,29,999!</p>;`), allowed, data);
    expect(r.ok).toBe(false);
    expect(r.errors.join("\n")).toContain("Phone A's price");
  });

  it("catches the Indian and plain spellings of a typed-in price", () => {
    expect(checkAppCode(app(`const p = 129999;\n  return <p>{p}</p>;`), allowed, data).ok).toBe(false);
    expect(checkAppCode(app(`return <p>1,29,999</p>;`), allowed, data).ok).toBe(false);
  });

  it("allows thresholds, conversions and round scales that happen to equal a fact", () => {
    const r = checkAppCode(
      app(`const fast = items.filter((i) => (num(i, "refresh") ?? 0) >= 120);
  const big = (num(i0(), "price") ?? 0) / 1000;
  function i0() { return items[0]; }
  return <p max={100}>{fast.length}{big}</p>;`),
      allowed,
      data,
    );
    expect(r.errors).toEqual([]);
  });

  it("accepts type-only imports and React's types, and compiles them away", () => {
    const code = `import type { CSSProperties } from "react";
import { useState, type ReactElement, ReactNode } from "react";
import { useApp } from "origami";
function Box({ children }: { children: ReactNode }): ReactElement { const s: CSSProperties = {}; return <div style={s}>{children}</div>; }
export default function App() { const [n] = useState(0); useApp(); return <Box>{n}</Box>; }`;
    const res = checkAppCode(code, allowed, data);
    expect(res.ok ? [] : res.errors).toEqual([]);
    if (res.ok) expect(res.js).not.toMatch(/ReactNode|CSSProperties|ReactElement/);
  });
});

