import Anthropic from "@anthropic-ai/sdk";
import { ZodError } from "zod";

import { SarvamError } from "./sarvam/client";

/** A failure in words for the person using the app, and the HTTP status to send with it. */
export function explain(err: unknown): { status: number; message: string } {
  if (err instanceof SarvamError) {
    if (err.status === 402) return { status: 402, message: "Your Sarvam credits have run out. Add more at dashboard.sarvam.ai." };
    if (err.status === 429) return { status: 429, message: "Sarvam is limiting requests. Try again in a minute." };
    if (err.status === 403) return { status: 502, message: "Sarvam rejected the API key. Check SARVAM_API_KEY in apps/web/.env." };
    return { status: 502, message: err.message };
  }
  if (err instanceof Anthropic.APIError) {
    if (err.status === 401) return { status: 502, message: "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in apps/web/.env." };
    if (err.status === 429) return { status: 429, message: "Claude is limiting requests. Try again in a minute." };
    if (err.status === 529) return { status: 503, message: "Claude is overloaded right now. Try again shortly." };
    if (/credit balance/i.test(err.message)) return { status: 402, message: "Your Anthropic credits have run out. Add more at console.anthropic.com." };
    return { status: 502, message: `Claude failed (HTTP ${err.status ?? "?"}): ${err.message}` };
  }
  if (err instanceof ZodError) return { status: 502, message: `The model's reply had the wrong shape: ${err.issues[0]?.message ?? "unknown"}` };
  return { status: 500, message: err instanceof Error ? err.message : String(err) };
}
