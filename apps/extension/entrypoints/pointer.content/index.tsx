import "./style.css";

import { createRoot, type Root } from "react-dom/client";
import { defineContentScript } from "wxt/utils/define-content-script";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";

import { Pointer } from "./Pointer";

/**
 * The AI pointer, on every page: select text (or press Alt+J) and ask about it.
 * Its UI sits in a shadow root so the page's styles and ours never meet.
 */
export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  cssInjectionMode: "ui",
  async main(ctx) {
    const ui = await createShadowRootUi<Root>(ctx, {
      name: "origami-pointer",
      position: "inline",
      anchor: "html",
      append: "last",
      onMount(container, shadow, host) {
        host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
        registerProperties(shadow);
        const root = createRoot(container);
        root.render(<Pointer host={host} />);
        return root;
      },
      onRemove: (root) => root?.unmount(),
    });
    ui.mount();
  },
});

/**
 * Chrome ignores @property inside a shadow root, and Tailwind's shadows, rings and
 * transforms need those variables registered, so they're registered on the page.
 * They're all --tw-* names, so the page's own styles aren't touched.
 */
function registerProperties(shadow: ShadowRoot) {
  if (document.getElementById("origami-properties")) return;
  const rules: string[] = [];
  const walk = (list: CSSRuleList) => {
    for (const rule of list) {
      if (rule instanceof CSSPropertyRule && rule.name.startsWith("--tw-")) rules.push(rule.cssText);
      else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of [...shadow.styleSheets, ...shadow.adoptedStyleSheets]) walk(sheet.cssRules);
  const style = document.createElement("style");
  style.id = "origami-properties";
  style.textContent = rules.join("\n");
  document.head.append(style);
}
