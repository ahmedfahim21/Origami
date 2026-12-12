import { createRoot } from "react-dom/client";

import { Runner } from "./runner";

// The sandbox is its own small site (public/sandbox), built by scripts/buildSandbox.mjs.
const root = document.getElementById("root");
if (!root) throw new Error("The sandbox page has no #root.");
createRoot(root).render(<Runner />);
