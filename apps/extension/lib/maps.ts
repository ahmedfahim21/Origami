import { setMapWorkerUrl } from "@origami/core/ui";
import { browser } from "wxt/browser";

// Maps in generated apps run MapLibre's worker from the extension's own copy (see wxt.config.ts).
setMapWorkerUrl((browser.runtime as unknown as { getURL: (path: string) => string }).getURL("/maplibre-gl-worker.mjs"));
