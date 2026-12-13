import { z } from "zod";
import { resumeSchema } from "../react/study";

import type { AppData, Fact, Idea, Item, TabDoc } from "../types";

/** What a browser may send the server. Sizes are capped so a huge page can't run up a huge bill. */

const url = z.url({ protocol: /^https?$/ });
/** Where a page's facts came from: a web page, or a window on the person's Mac (see windowUrl). */
const sourceUrl = z.url({ protocol: /^(https?|origami-window)$/ });
const text = (max: number) => z.string().max(max);

export const tabDocSchema = z.object({
  id: text(10),
  url: sourceUrl,
  title: text(500),
  blocks: z.array(z.object({ id: text(20), text: text(5000) })).max(4000),
  images: z.array(z.object({ src: url, alt: text(300), share: z.boolean().optional() })).max(40).optional(),
}) satisfies z.ZodType<TabDoc>;

export const ideaSchema = z.object({
  kind: z.enum(["decide", "plan", "learn"]),
  title: text(200),
  pitch: text(1000),
  item: text(100),
  fields: z
    .array(
      z.object({
        key: text(60),
        label: text(100),
        kind: z.enum(["text", "number"]),
        unit: text(40).nullable(),
        better: z.enum(["higher", "lower"]).nullable(),
      }),
    )
    .min(1)
    .max(8),
  surface: text(140).optional(),
  suggestions: z.array(text(80)).max(5).optional(),
}) satisfies z.ZodType<Idea>;

const fact = z.object({
  text: text(3000),
  num: z.number().nullable(),
  blockIds: z.array(text(20)).max(50),
  quote: text(5000).nullable(),
  confirmed: z.boolean(),
  was: text(3000).optional(),
  alternatives: z.array(z.object({ tabId: text(10), text: text(3000), quote: text(5000).nullable() })).max(11).optional(),
}) satisfies z.ZodType<Fact>;

const item = z.object({
  id: text(10),
  tabId: text(10),
  name: text(300),
  facts: z.record(z.string(), fact),
  image: url.nullable().optional(),
}) satisfies z.ZodType<Item>;

export const appDataSchema = z.object({
  idea: ideaSchema,
  tabs: z.array(z.object({ id: text(10), url: sourceUrl, title: text(500) })).max(12),
  items: z.array(item).min(1).max(96),
}) satisfies z.ZodType<AppData>;

/** What the person has said about themselves, kept in their browser and sent with each request that shapes an app. */
const about = text(500).optional();


export const composeRequest = z.object({ data: appDataSchema, about, goal: text(500).optional(), resume: resumeSchema.optional() });

/** A picture someone boxed on screen whose text the Mac couldn't read: PNG as base64, at most about 4 MB. */
export const pictureSchema = z.object({ tabId: text(10), app: text(200), png: z.base64().max(5_600_000) });
export const extractRequest = z.union([
  z.object({ tab: tabDocSchema, idea: ideaSchema }),
  z.object({ picture: pictureSchema, idea: ideaSchema }),
]);
export const makeRequest = z.object({
  interactive: z.boolean().optional(),
  question: text(200).optional(),
  docs: z.array(tabDocSchema).max(12),
  pictures: z.array(pictureSchema).max(4).optional(),
  goal: text(500).optional(),
  about,
}).refine((r) => r.docs.length + (r.pictures?.length ?? 0) > 0, { message: "Nothing to make an app from.", path: ["docs"] });

export const findRequest = z.object({ goal: text(500).min(3), earlier: z.array(text(500)).max(10).optional() });
export const refineRequest = z.object({ data: appDataSchema, program: text(80_000).min(1), request: text(2000).min(1), about });
