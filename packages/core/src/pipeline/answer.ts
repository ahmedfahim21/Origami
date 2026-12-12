/** The pointer's answers, as both ends see them. Safe anywhere: no keys, no network. */

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export type AskEvent = { type: "delta"; text: string } | { type: "done" } | { type: "error"; message: string };

export interface Answer {
  /** The answer, without its search line. */
  text: string;
  /** Line numbers it cites, in order, without repeats. */
  cited: number[];
  /** A search for what the page doesn't say. */
  search: string | null;
}

/** Split a streamed answer into what to show, where it points, and what to search for. Works on a half-finished answer too. */
export function readAnswer(raw: string): Answer {
  const match = /(?:^|\n)\s*SEARCH:\s*(.*)$/s.exec(raw);
  const text = (match ? raw.slice(0, match.index) : raw.replace(/\n?\s*S(?:E(?:A(?:R(?:C(?:H)?)?)?)?)?$/, "")).trim();
  const cited = [...new Set([...text.matchAll(/\[(\d+)(?:\s*[,–-]\s*\d+)*\]/g)].flatMap((m) => m[0].match(/\d+/g)!.map(Number)))];
  return { text, cited, search: match?.[1]?.trim() || null };
}
