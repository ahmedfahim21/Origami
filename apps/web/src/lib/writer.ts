import { ALLOWED, catalogText } from "@/sandbox/catalog";

/** What every route that writes an app passes to core: the imports allowed and the catalog the model reads. */
export const writer = { allowed: ALLOWED, catalog: catalogText() };
