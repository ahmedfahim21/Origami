import type { MakeAsk, MacDestination, linkedCard } from "../notch";
import { partsOf } from "../notch";
import type { MacBuild } from "./start";

declare global {
  interface Window { origamiFlush?: () => Promise<void> }
}
type Message =
  | { type: "build"; owner: string }
  | { type: "state"; title: string; busy: boolean; built: boolean; widget?: boolean }
  | { type: "saved"; id: string }
  | { type: "capture" }
  | { type: "controlsSaved"; id: string }
  | { type: "card"; destination: MacDestination; card: ReturnType<typeof linkedCard> }
  | { type: "focus"; app: string; title: string; quote: string | null; value: string | null };

interface Bridge { postMessage(message: Message): Promise<unknown> }

export function workspace(): Bridge | undefined {
  if (typeof window === "undefined" || window !== window.top) return;
  return (window as Window & { webkit?: { messageHandlers?: { origamiWorkspace?: Bridge } } }).webkit?.messageHandlers?.origamiWorkspace;
}

export function notifyWorkspace(message: Message) {
  workspace()?.postMessage(message).catch(error => console.error("Mac workspace message failed", message.type, error));
}

// A source refresh can change a linked value just as a checkbox can. The Mac
// re-reads the saved app and projects only the approved fields for each slot.
export function notifyWidgetSave(saved: { id: string; shareId: string | null }, send = notifyWorkspace) {
  if (saved.shareId === null) send({ type: "controlsSaved", id: saved.id });
}

// The current Mac sends its selection directly to the authenticated main frame, never via a URL.
export async function workspaceInput(owner: string, bridge = workspace()): Promise<MacBuild> {
  if (!bridge) throw new Error("Open the notch and choose sources on your Mac.");
  const ask = await bridge.postMessage({ type: "build", owner }) as MakeAsk;
  const { docs, pictures, toRead } = partsOf(ask.sources);
  if (!docs.length && !pictures.length && !toRead.length) throw new Error("Choose readable text, a page or a capture on your Mac.");
  return { docs, pictures, toRead, goal: ask.goal, question: ask.question || undefined };
}

// A sheet can obscure the web view. Only a targeted revision signal from the
// Mac should bypass visibility, never a pending save or generation.
export function shouldCheckRevision(event: Event | undefined, hidden: boolean, busy: boolean, dirty: boolean) {
  return !busy && !dirty && (!hidden || event?.type === "origamiRevision");
}
