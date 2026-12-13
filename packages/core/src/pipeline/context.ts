import { siteOf } from "./appData";
import type { AppData } from "../types";

export function taskProfile(data: AppData, goal = "") {
  const { title, item, pitch, kind, fields } = data.idea;
  const task = [title, item, goal].join(" ");
  const visual = data.items.some(i => i.image?.startsWith("https://"));
  const coordinates = fields.some(f => /^(lat|latitude)$/i.test(f.label)) && fields.some(f => /^(lng|lon|longitude)$/i.test(f.label));
  if (kind === "learn") return { name: "Recall", widget: "Focus", guidance: "Show one prompt at a time, reveal its supported answer, and let the person retry missed cards." };
  if (kind === "decide") return { name: "Shortlist", widget: "Snapshot", guidance: [
    "Compare like variants. Explain ties, missing fields and conflicting prices. Give the user a shortlist control.",
    visual ? "Use the supplied photos beside the options with AppVisual or item.image." : "Use field labels and units for visual hierarchy.",
  ].join(" ") };
  // The generated pitch often calls packing "trip prep". An explicit
  // checklist takes priority over incidental travel and study keywords.
  if (/\b(?:checklist|packing list|to-do list)\b/i.test(goal || title) ||
      /\bpacking (?:list|checklist)\b/i.test(title)) {
    return { name: "Action list", widget: "Checklist", guidance: "Use one checkable row per supplied task. Preserve the original wording and order. Show the completed count and total. Do not invent days, durations or extra tasks." };
  }
  if (/\b(?:trip|travel|itinerar\w*|vacation|tour|journey|route)\b/i.test(task)) {
    return { name: "Itinerary", widget: "Checklist", guidance: "Arrange stops by day. Preserve booking times. " +
      (coordinates ? "Use Map with confirmed coordinate pairs only." : "Offer an ordered route list. Do not invent coordinates.") };
  }
  if (/\b(?:study|interview|revision|exam|syllabus|practice|learning)\b/i.test(task + " " + pitch)) {
    return { name: "Study schedule", widget: "Focus", guidance: "Use WeekStrip for full weeks, editable pace and topic completion. Use the exact requested duration. Never show filler days or a liquid gauge. Aim for a compact implementation under 150 lines. Distribute the live items programmatically by day and render the selected day once. Do not write separate markup or data arrays per topic or per day." };
  }
  if (/\b(?:expense\w*|invoices?|bills?|receipts?|split|reimburse\w*)\b/i.test(task)) {
    return { name: "Ledger", widget: "Snapshot", guidance: "Total verified amounts by currency, distinguish payer from beneficiary and flag duplicate references before summing." };
  }
  return { name: "Action list", widget: "Checklist", guidance: "Expose the next action, an owner or due date when supplied, and completion controls." };
}

export function sourceIssues(data: AppData, readAt?: string | null, now = Date.now()) {
  const notes: string[] = [];
  const seen = new Set<string>();
  let missing = 0, prices = false;
  for (const item of data.items) {
    const origin = data.tabs.find(t => t.id === item.tabId);
    const name = item.name.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
    const suffix = origin ? " (" + siteOf(origin.url).toLowerCase() + ")" : "";
    const key = suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
    if (seen.has(key)) notes.push("Possible duplicate · " + item.name);
    seen.add(key);
    for (const field of data.idea.fields) {
      const fact = item.facts[field.key];
      if (!fact?.confirmed) { missing++; continue; }
      prices ||= /price|fee|cost|rent|amount|₹/i.test(field.label + " " + (field.unit ?? ""));
      if (fact.alternatives?.length) {
        const readings = [fact.text, ...fact.alternatives.map(a => a.text)];
        notes.push(item.name + " · " + field.label + " differs across sources (" + readings.join(" / ") + ")");
      }
    }
  }
  if (missing) notes.push(missing + (missing === 1 ? " value needs verification" : " values need verification"));
  if (prices && readAt && now - Date.parse(readAt) > 86_400_000) notes.push("Prices were checked over a day ago. Recheck before deciding.");
  return notes;
}
