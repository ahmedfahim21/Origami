"use client";

import { setMapWorkerUrl } from "@origami/core/ui";

// MapLibre's worker, served from this site (scripts/copyMapWorker.mjs puts it in public/).
setMapWorkerUrl("/maplibre-gl-worker.mjs");
