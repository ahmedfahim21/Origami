import { pictureSchema, tabDocSchema } from "@origami/core/server";
import { z } from "zod";
import { ownWith } from "@/lib/handle";

// Bridge the two cookie jars via a single-use, owner-bound receipt. The Mac and browser
// use the same Next server. No screenshots, access tokens or source text go in URLs.
const build = z.object({
  kind: z.literal("build"),
  docs: z.array(tabDocSchema).max(12),
  pictures: z.array(pictureSchema).max(4),
  toRead: z.array(z.object({ id: z.string().max(10), url: z.url({ protocol: /^https?$/ }).max(8192) })).max(12),
  goal: z.string().max(500),
  question: z.string().max(200).optional(),
}).refine(({ docs, pictures, toRead }) => {
  const ids = [...docs.map(d => d.id), ...pictures.map(p => p.tabId), ...toRead.map(t => t.id)];
  return ids.length > 0 && ids.length <= 12 && new Set(ids).size === ids.length;
}, "Choose between one and twelve distinct sources.");
const widget = z.object({
  kind: z.literal("widget"), destination: z.enum(["review", "checklist", "floating"]).optional(),
  gallery: z.boolean().optional(), appId: z.uuid(), title: z.string().trim().min(1).max(100),
  items: z.array(z.string().min(1).max(10)).min(1).max(96).optional(),
  tasks: z.array(z.string().trim().min(1).max(320)).min(1).max(96).optional(),
}).refine(({ gallery, destination }) => gallery === undefined || destination === undefined, "Choose one Mac destination.")
  .refine(({ items, tasks }) => !!items !== !!tasks, "Choose source items or a custom checklist.");
const take = z.object({ kind: z.literal("take"), ticket: z.uuid(), purpose: z.enum(["build", "widget"]) });
const status = z.object({ kind: z.literal("status"), ticket: z.uuid() });
const finish = z.object({ kind: z.literal("finish"), ticket: z.uuid(), added: z.boolean() });
const transfer = z.union([build, widget, take, status, finish]);
type Receipt = { owner: string; expires: number; state: "opening" | "added" | "failed" };
const receipts = new Map<string, Receipt>();
type Entry = { owner: string; expires: number; payload: z.infer<typeof build> | z.infer<typeof widget>; bytes: number };
const pending = new Map<string, Entry>();
const ttl = 5 * 60_000;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export const POST = ownWith(transfer, async (data, { userId }) => {
  const now = Date.now();
  for (const [id, entry] of pending) if (entry.expires <= now) pending.delete(id);
  for (const [id, receipt] of receipts) if (receipt.expires <= now) receipts.delete(id);
  if (data.kind === "status" || data.kind === "finish") {
    const entry = pending.get(data.ticket);
    if (data.kind === "status" && entry?.owner === userId && entry.payload.kind === "widget")
      return reply({ state: "waiting" });
    const receipt = receipts.get(data.ticket);
    if (!receipt || receipt.owner !== userId) return reply({ error: "This widget transfer is unavailable." }, 404);
    if (data.kind === "finish") {
      if (receipt.state !== "opening") return reply({ error: "Already confirmed." }, 409);
      receipt.state = data.added ? "added" : "failed";
    }
    return reply({ state: receipt.state });
  }
  if (data.kind === "take") {
    const entry = pending.get(data.ticket);
    if (!entry || entry.owner !== userId || entry.payload.kind !== data.purpose)
      return reply({ error: "This transfer expired or belongs to another account. Use the same account on your Mac and in the browser, then try again." }, 404);
    pending.delete(data.ticket);
    // Drop the contents as soon as they are read. Only a short-lived delivery status remains.
    if (data.purpose === "widget") {
      receipts.set(data.ticket, { state: "opening", owner: userId, expires: entry.expires });
    }
    return reply(entry.payload);
  }
  const bytes = Buffer.byteLength(JSON.stringify(data));
  const entries = [...pending.values()];
  if (bytes > 26_000_000) return reply({ error: "Select fewer windows or smaller captures." }, 413);
  if (entries.filter(e => e.owner === userId).length >= 8 || entries.reduce((n, e) => n + e.bytes, bytes) > 64_000_000)
    return reply({ error: "Too many pending transfers. Finish one or try again in a few minutes." }, 429);
  const ticket = crypto.randomUUID();
  pending.set(ticket, { owner: userId, payload: data, bytes, expires: now + ttl });
  setTimeout(() => { pending.delete(ticket); receipts.delete(ticket); }, ttl).unref();
  return reply({ ticket }, 201);
});
