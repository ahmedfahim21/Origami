import { describe, expect, it } from "vitest";

import { POST } from "./route";

const data = {
  idea: { kind: "decide", title: "Pick", pitch: "", item: "laptop", fields: [{ key: "price", label: "Price", kind: "number", unit: "₹", better: "lower" }] },
  tabs: [{ id: "t1", url: "https://shop.test/air", title: "Air" }],
  items: [{ id: "i1", tabId: "t1", name: "Air", facts: { price: { text: "₹99,900", num: 99900, blockIds: ["t1.1"], quote: "Price ₹99,900", confirmed: true } } }],
};
const CODE = `import { useApp, Fact } from "origami";
import { Button } from "@/components/ui/button";
export default function App() {
  const { items } = useApp();
  return <div className="rounded-2xl bg-mint p-6 text-mint-ink">{items.map((i) => <Button key={i.id}><Fact item={i} field="price" /></Button>)}</div>;
}`;
const post = (body: unknown, origin: string | null = "http://127.0.0.1:4747") =>
  new Request("http://127.0.0.1:4747/api/sandbox", {
    method: "POST",
    headers: { "content-type": "application/json", host: "127.0.0.1:4747", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });

describe("POST /api/sandbox", () => {
  it("turns the code into runnable JS and only the CSS it uses, without being signed in", async () => {
    const res = await POST(post({ code: CODE, data }));
    expect(res.status).toBe(200);
    const got = (await res.json()) as { js: string; css: string };
    expect(Object.keys(got).sort()).toEqual(["css", "js"]);
    expect(got.js).toContain("require('origami')");
    expect(got.js).not.toContain("import ");
    expect(got.css).toContain(".bg-mint");
    expect(got.css).toContain(".text-mint-ink");
    expect(got.css).not.toContain(".bg-strawberry");
  }, 60_000);

  it("refuses another site", async () => {
    const res = await POST(post({ code: CODE, data }, "https://evil.test"));
    expect(res.status).toBe(403);
  });

  it("refuses a body without code or data", async () => {
    expect((await POST(post({ code: CODE }))).status).toBe(400);
    expect((await POST(post({ code: "", data }))).status).toBe(400);
  });

  it("names what's wrong with code that fails its checks", async () => {
    const res = await POST(post({ code: CODE.replace('import { Button } from "@/components/ui/button";', 'import leftPad from "left-pad";'), data }));
    expect(res.status).toBe(422);
    const got = (await res.json()) as { error: string; errors: string[] };
    expect(got.errors.join(" ")).toContain("left-pad");
    expect(got.error).toContain("left-pad");
  });
});

it("keeps cached CSS isolated and coalesces identical renders", async () => {
  const code = CODE.replace("bg-mint", "bg-strawberry");
  const results = await Promise.all([POST(post({ code, data })), POST(post({ code, data }))]);
  const [first, second] = await Promise.all(results.map(async res => res.json()));
  expect(first).toEqual(second);
  expect(first.css).toContain(".bg-strawberry");
  expect(first.css).not.toContain(".bg-mint");
  expect((await (await POST(post({ code: CODE, data }))).json()).css).not.toContain(".bg-strawberry");
});
