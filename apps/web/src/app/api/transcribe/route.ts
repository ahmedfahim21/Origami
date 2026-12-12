import { transcribe } from "@origami/core/server";

import { own } from "@/lib/handle";

/** Sarvam takes up to 30 seconds per clip; the Mac stops recording there. 16 kHz mono WAV is 32 KB a second. */
export const MAX_AUDIO_BYTES = 1_200_000;

const fail = (status: number, error: string) => Response.json({ error }, { status });

/**
 * What the person said while holding ⌃⌥ in the notch, as text. Signed in, and no allowance
 * spent: what's said becomes an ask, and making the app is what counts.
 */
export const POST = own(async (caller, _params, req) => {
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return fail(400, "Send the recording as the form field “audio”.");
  if (audio.size > MAX_AUDIO_BYTES) return fail(413, "That recording is longer than 30 seconds. Say it more briefly.");
  const { transcript, languageCode } = await transcribe(audio, { signal: caller.signal, filename: "ask.wav" });
  return Response.json({ transcript, languageCode });
});
