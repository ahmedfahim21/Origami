import { DEMO_CODE, DEMO_DATA } from "@/lib/demo";
import { prepareApp } from "@/lib/prepare";

// Compile the public example once per deployment with the same checks as a saved app.
export const dynamic = "force-static";

export async function GET() {
  const result = await prepareApp(DEMO_CODE, DEMO_DATA);
  if (!result.ok) throw new Error("College demo failed validation. " + result.errors.join(" "));
  return Response.json({ js: result.js, css: result.css });
}
