import type { AppData, Idea, TabDoc } from "@origami/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { EXTENSION_ORIGIN } from "@/lib/auth";
import type { Database } from "@/lib/supabase/types";

import * as share from "./apps/[id]/share/route";
import * as app from "./apps/[id]/route";
import * as apps from "./apps/route";
import * as me from "./me/route";
import * as shared from "./shared/[shareId]/route";
import * as task from "./tasks/[id]/route";
import * as tasks from "./tasks/route";
import * as usage from "./usage/route";

/** The data routes against a real local Supabase: real sign-in tokens, real row level security, real quota function. */

const { url, publishable, secret } = inject("supabase");
const admin = createClient<Database>(url, secret, { auth: { persistSession: false } });

interface User {
  id: string;
  token: string;
  db: SupabaseClient<Database>;
}

async function newUser(): Promise<User> {
  const email = `t${crypto.randomUUID().slice(0, 8)}@origami.test`;
  const password = crypto.randomUUID();
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const db = createClient<Database>(url, publishable, { auth: { persistSession: false } });
  const signed = await db.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  return { id: made.data.user.id, token: signed.data.session.access_token, db };
}

const call = (method: string, path: string, who: User | null, body?: unknown) =>
  new Request(`http://127.0.0.1:4747/api/${path}`, {
    method,
    headers: { origin: EXTENSION_ORIGIN, "content-type": "application/json", ...(who ? { authorization: `Bearer ${who.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const params = <P>(p: P) => ({ params: Promise.resolve(p) });
const none = params({} as Record<string, never>);

const idea: Idea = { kind: "decide", title: "Which laptop", pitch: "Pick one", item: "laptop", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] };
const doc: TabDoc = { id: "t1", url: "https://shop.test/air", title: "Air", blocks: [{ id: "t1.1", text: "Price ₹99,900" }] };
const data: AppData = {
  idea,
  tabs: [{ id: "t1", url: doc.url, title: "Air" }],
  items: [{ id: "i1", tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], quote: "Price ₹99,900", confirmed: true } } }],
};
const PROGRAM = 'root = App("Pick", [rank])\nrank = Ranker(["i1"], [c])\nc = Criterion("price", 5)';

let a: User;
let b: User;

beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(async () => {
  await Promise.all([a, b].map((u) => admin.auth.admin.deleteUser(u.id)));
});
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", publishable);
});

describe("signing in", () => {
  it("refuses a made-up token", async () => {
    const res = await me.GET(call("GET", "me", { ...a, token: "not-a-token" }), none);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to Origami to do this." });
  });
  it("refuses no token", async () => expect((await me.GET(call("GET", "me", null), none)).status).toBe(401));
});

describe("/api/me", () => {
  it("starts everyone on the free plan with nothing said about them", async () => {
    const res = await me.GET(call("GET", "me", a), none);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["about", "email", "id", "plan"]);
    expect(body.id).toBe(a.id);
    expect(body.plan).toBe("free");
    expect(body.about).toBe("");
    expect(body.email).toMatch(/@origami\.test$/);
  });
  it("changes only what they've said about themselves", async () => {
    const before = await (await me.GET(call("GET", "me", a), none)).json();
    const res = await me.PATCH(call("PATCH", "me", a, { about: "Vegetarian, in Bengaluru." }), none);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: a.id, plan: "free", about: "Vegetarian, in Bengaluru." });
    const after = await (await me.GET(call("GET", "me", a), none)).json();
    expect(after).toEqual({ ...before, about: "Vegetarian, in Bengaluru." });
  });
  it("won't let anyone change their own plan, even straight through Supabase", async () => {
    const { error } = await a.db.from("profiles").update({ plan: "pro" }).eq("id", a.id);
    expect(error?.code).toBe("42501");
    expect((await (await me.GET(call("GET", "me", a), none)).json()).plan).toBe("free");
  });
  it("refuses a note over 500 characters", async () => {
    expect((await me.PATCH(call("PATCH", "me", a, { about: "x".repeat(501) }), none)).status).toBe(400);
  });
});

describe("/api/tasks", () => {
  it("creates, lists, changes and deletes a task, touching only what was sent", async () => {
    const created = await tasks.POST(call("POST", "tasks", a, { title: "Pick a laptop" }), none);
    expect(created.status).toBe(201);
    const t = await created.json();
    expect(Object.keys(t).sort()).toEqual(["createdAt", "id", "items", "pages", "title", "updatedAt"]);
    expect(t).toMatchObject({ title: "Pick a laptop", items: [], pages: [] });

    const list = await (await tasks.GET(call("GET", "tasks", a), none)).json();
    expect(list.tasks.map((x: { id: string }) => x.id)).toContain(t.id);
    expect(Object.keys(list.tasks[0]).sort()).toEqual(["createdAt", "id", "title", "updatedAt"]);

    const items = [{ kind: "user", text: "Under ₹1 lakh" }];
    const changed = await (await task.PATCH(call("PATCH", `tasks/${t.id}`, a, { items }), params({ id: t.id }))).json();
    expect(changed).toEqual({ ...t, items, updatedAt: changed.updatedAt });
    expect(new Date(changed.updatedAt) >= new Date(t.updatedAt)).toBe(true);

    expect((await task.DELETE(call("DELETE", `tasks/${t.id}`, a), params({ id: t.id }))).status).toBe(204);
    expect((await task.GET(call("GET", `tasks/${t.id}`, a), params({ id: t.id }))).status).toBe(404);
  });
  it("keeps one person's tasks from another", async () => {
    const t = await (await tasks.POST(call("POST", "tasks", a, { title: "Mine" }), none)).json();
    const p = params({ id: t.id });
    expect((await task.GET(call("GET", `tasks/${t.id}`, b), p)).status).toBe(404);
    expect((await task.PATCH(call("PATCH", `tasks/${t.id}`, b, { title: "Theirs" }), p)).status).toBe(404);
    expect((await task.DELETE(call("DELETE", `tasks/${t.id}`, b), p)).status).toBe(404);
    expect((await (await task.GET(call("GET", `tasks/${t.id}`, a), p)).json()).title).toBe("Mine");
    expect((await (await tasks.GET(call("GET", "tasks", b), none)).json()).tasks.some((x: { id: string }) => x.id === t.id)).toBe(false);
  });
});

describe("/api/apps", () => {
  it("creates an unbuilt app, then saves the build without touching the rest", async () => {
    const created = await apps.POST(call("POST", "apps", a, { idea, docs: [doc] }), none);
    expect(created.status).toBe(201);
    const made = await created.json();
    expect(Object.keys(made).sort()).toEqual(["createdAt", "data", "docs", "id", "idea", "program", "readAt", "shareId", "state", "taskId", "title", "updatedAt"]);
    expect(made).toMatchObject({ title: "Which laptop", idea, docs: [doc], program: null, data: null, state: {}, readAt: null, shareId: null, taskId: null });

    const readAt = new Date().toISOString();
    const res = await app.PATCH(call("PATCH", `apps/${made.id}`, a, { program: PROGRAM, data, readAt, docs: [] }), params({ id: made.id }));
    expect(res.status).toBe(200);
    const built = await res.json();
    expect(built).toEqual({ ...made, program: PROGRAM, data, readAt: built.readAt, docs: [], updatedAt: built.updatedAt });
    expect(new Date(built.readAt).getTime()).toBe(new Date(readAt).getTime());

    const list = await (await apps.GET(call("GET", "apps", a), none)).json();
    const summary = list.apps.find((x: { id: string }) => x.id === made.id);
    expect(Object.keys(summary).sort()).toEqual(["built", "createdAt", "id", "idea", "readAt", "shareId", "taskId", "title", "updatedAt"]);
    expect(summary.built).toBe(true);
  });
  it("saves what the user did in it, and nothing else", async () => {
    const made = await (await apps.POST(call("POST", "apps", a, { idea, docs: [doc] }), none)).json();
    const state = { Filters: { ranges: {}, picks: {} }, "Checklist.c1": ["i1"] };
    const after = await (await app.PATCH(call("PATCH", `apps/${made.id}`, a, { state }), params({ id: made.id }))).json();
    expect(after).toEqual({ ...made, state, updatedAt: after.updatedAt });
  });
  it("files an app under a task, and lists a task's apps", async () => {
    const t = await (await tasks.POST(call("POST", "tasks", a, { title: "Laptops" }), none)).json();
    const made = await (await apps.POST(call("POST", "apps", a, { idea, docs: [doc], taskId: t.id }), none)).json();
    expect(made.taskId).toBe(t.id);
    const list = await (await apps.GET(new Request(`http://127.0.0.1:4747/api/apps?task=${t.id}`, { headers: { origin: EXTENSION_ORIGIN, authorization: `Bearer ${a.token}` } }), none)).json();
    expect(list.apps.map((x: { id: string }) => x.id)).toEqual([made.id]);
  });
  it("refuses pages that aren't web pages", async () => {
    expect((await apps.POST(call("POST", "apps", a, { idea, docs: [{ ...doc, url: "file:///etc/passwd" }] }), none)).status).toBe(400);
  });
  it("keeps one person's apps from another", async () => {
    const made = await (await apps.POST(call("POST", "apps", a, { idea, docs: [doc] }), none)).json();
    const p = params({ id: made.id });
    expect((await app.GET(call("GET", `apps/${made.id}`, b), p)).status).toBe(404);
    expect((await app.PATCH(call("PATCH", `apps/${made.id}`, b, { title: "Mine now" }), p)).status).toBe(404);
    expect((await app.DELETE(call("DELETE", `apps/${made.id}`, b), p)).status).toBe(404);
    expect((await share.POST(call("POST", `apps/${made.id}/share`, b), p)).status).toBe(404);
    // Not even by naming someone else as the owner.
    const { error } = await b.db.from("apps").insert({ userId: a.id, title: "x", idea: idea as never });
    expect(error?.code).toBe("42501");
    expect((await (await app.GET(call("GET", `apps/${made.id}`, a), p)).json()).title).toBe("Which laptop");
  });
  it("deletes an app", async () => {
    const made = await (await apps.POST(call("POST", "apps", a, { idea, docs: [doc] }), none)).json();
    const p = params({ id: made.id });
    expect((await app.DELETE(call("DELETE", `apps/${made.id}`, a), p)).status).toBe(204);
    expect((await app.GET(call("GET", `apps/${made.id}`, a), p)).status).toBe(404);
  });
});

describe("sharing", () => {
  it("shares only a built app, with one stable link, showing nothing private", async () => {
    const made = await (await apps.POST(call("POST", "apps", a, { idea, docs: [doc] }), none)).json();
    const p = params({ id: made.id });
    const early = await share.POST(call("POST", `apps/${made.id}/share`, a), p);
    expect(early.status).toBe(409);
    expect(await early.json()).toEqual({ error: "Build the app before sharing it." });

    await app.PATCH(call("PATCH", `apps/${made.id}`, a, { program: PROGRAM, data, readAt: new Date().toISOString(), state: { secret: "mine" } }), p);
    const first = await share.POST(call("POST", `apps/${made.id}/share`, a), p);
    expect(first.status).toBe(201);
    const { shareId } = await first.json();
    expect(shareId).toMatch(/^[\w-]{22}$/);
    const again = await share.POST(call("POST", `apps/${made.id}/share`, a), p);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ shareId });

    const seen = await shared.GET(new Request(`http://127.0.0.1:4747/api/shared/${shareId}`), params({ shareId }));
    expect(seen.status).toBe(200);
    const body = await seen.json();
    expect(Object.keys(body).sort()).toEqual(["data", "idea", "program", "readAt", "title"]);
    expect(body).toMatchObject({ title: "Which laptop", idea, program: PROGRAM, data });

    expect((await share.DELETE(call("DELETE", `apps/${made.id}/share`, a), p)).status).toBe(204);
    expect((await shared.GET(new Request(`http://127.0.0.1:4747/api/shared/${shareId}`), params({ shareId }))).status).toBe(404);
  });
  it("can't be read straight from the table by someone signed out", async () => {
    const anon = createClient<Database>(url, publishable, { auth: { persistSession: false } });
    for (const table of ["apps", "tasks", "profiles", "usage", "limits", "extractions"] as const) {
      const { data: rows, error } = await anon.from(table).select("*");
      expect(error?.code, table).toBe("42501");
      expect(rows, table).toBeNull();
    }
  });
});

describe("limits", () => {
  beforeAll(async () => {
    const { error } = await admin.from("limits").update({ perDay: 2 }).eq("plan", "free").eq("kind", "ask");
    if (error) throw error;
  });
  afterAll(async () => {
    const { error } = await admin.from("limits").update({ perDay: 60 }).eq("plan", "free").eq("kind", "ask");
    if (error) throw error;
  });

  it("allows exactly the day's allowance, even when asked all at once", async () => {
    const u = await newUser();
    const tries = await Promise.all(Array.from({ length: 5 }, () => u.db.rpc("use_quota", { kind: "ask" })));
    expect(tries.filter((t) => !t.error).map((t) => t.data).sort()).toEqual([0, 1]);
    const refused = tries.filter((t) => t.error);
    expect(refused).toHaveLength(3);
    for (const r of refused) {
      expect(r.error!.code).toBe("P0429");
      expect(JSON.parse(r.error!.details!)).toEqual({ kind: "ask", limit: 2 });
    }
    const meter = await (await usage.GET(call("GET", "usage", u), none)).json();
    expect(meter.usage.find((x: { kind: string }) => x.kind === "ask")).toEqual({ kind: "ask", limit: 2, used: 2 });
    expect(meter.usage.find((x: { kind: string }) => x.kind === "build")).toEqual({ kind: "build", limit: 15, used: 0 });
    expect(meter.usage.map((x: { kind: string }) => x.kind)).toEqual(["ask", "build", "change", "ideas", "read", "search"]);
    await admin.auth.admin.deleteUser(u.id);
  });
  it("counts each person separately", async () => {
    const u = await newUser();
    await u.db.rpc("use_quota", { kind: "ask" });
    const meterB = await (await usage.GET(call("GET", "usage", b), none)).json();
    expect(meterB.usage.find((x: { kind: string }) => x.kind === "ask").used).toBe(0);
    await admin.auth.admin.deleteUser(u.id);
  });
  it("won't let anyone record or erase their own use", async () => {
    const add = await a.db.from("usage").insert({ userId: a.id, kind: "ask" });
    expect(add.error?.code).toBe("42501");
    await a.db.rpc("use_quota", { kind: "build" });
    await a.db.from("usage").delete().eq("userId", a.id);
    const meter = await (await usage.GET(call("GET", "usage", a), none)).json();
    expect(meter.usage.find((x: { kind: string }) => x.kind === "build").used).toBe(1);
  });
  it("refuses a kind there's no limit for", async () => {
    const { error } = await a.db.rpc("use_quota", { kind: "anything" });
    expect(error?.code).toBe("22023");
  });
  it("refuses anyone signed out", async () => {
    const anon = createClient<Database>(url, publishable, { auth: { persistSession: false } });
    const { error } = await anon.rpc("use_quota", { kind: "ask" });
    expect(error).not.toBeNull();
  });
});
