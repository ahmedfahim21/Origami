import { z } from "zod";
import { ownWith } from "@/lib/handle";

// Only the browser widget action needs a single-use receipt across cookie stores.
const widget = z.object({
  kind: z.literal("widget"), destination: z.enum(["widget", "review", "checklist", "floating"]),
  appId: z.uuid(), title: z.string().trim().min(1).max(100),
  items: z.array(z.string().min(1).max(10)).min(1).max(96).optional(),
  tasks: z.array(z.string().trim().min(1).max(320)).min(1).max(96).optional(),
})
  .refine(({ items, tasks }) => !!items !== !!tasks, "Choose source items or a custom checklist.");
const take = z.object({ kind: z.literal("take"), ticket: z.uuid(), purpose: z.literal("widget") });
const status = z.object({ kind: z.literal("status"), ticket: z.uuid() });
const finish = z.object({ kind: z.literal("finish"), ticket: z.uuid(), added: z.boolean() });
const transfer = z.union([widget, take, status, finish]);
type Receipt = { owner: string; expires: number; state: "opening" | "added" | "failed" };
const receipts = new Map<string, Receipt>();
type Entry = { owner: string; expires: number; payload: z.infer<typeof widget> };
const pending = new Map<string, Entry>();
const ttl = 5 * 60_000;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export const POST = ownWith(transfer, async (data, { userId }) => {
  const now = Date.now();
  for (const [id, entry] of pending) if (entry.expires <= now) pending.delete(id);
  for (const [id, receipt] of receipts) if (receipt.expires <= now) receipts.delete(id);
  if (data.kind === "status" || data.kind === "finish") {
    const entry = pending.get(data.ticket);
    if (data.kind === "status" && entry?.owner === userId)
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
    if (!entry || entry.owner !== userId)
      return reply({ error: "This transfer expired or belongs to another account. Use the same account on your Mac and in the browser, then try again." }, 404);
    pending.delete(data.ticket);
    // Drop the contents as soon as they are read. Only a short-lived delivery status remains.
    receipts.set(data.ticket, { state: "opening", owner: userId, expires: entry.expires });
    return reply(entry.payload);
  }
  const entries = [...pending.values()];
  if (entries.filter(e => e.owner === userId).length >= 8 || entries.length >= 256)
    return reply({ error: "Too many pending transfers. Finish one or try again in a few minutes." }, 429);
  const ticket = crypto.randomUUID();
  pending.set(ticket, { owner: userId, payload: data, expires: now + ttl });
  setTimeout(() => { pending.delete(ticket); receipts.delete(ticket); }, ttl).unref();
  return reply({ ticket }, 201);
});
