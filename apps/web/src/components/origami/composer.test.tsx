import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { appendSuggestion, Composer } from "./composer";

it("keeps long suggestions out of the editor row and disables them while saving", () => {
  const onSend = vi.fn();
  const suggestion = "Reschedule unfinished days and push their topics to the next open slot";
  const view = (busy: string | null, suggestions?: string[]) => renderToStaticMarkup(
    <Composer compact placeholder="Change" initial="Keep day 1" busy={busy} suggestions={suggestions} onSend={onSend} />);
  const idle = view(null, [suggestion]);
  expect(idle).toContain('aria-label="Suggestions"');
  expect(idle).toContain('aria-haspopup="menu"');
  expect(idle).toContain("Keep day 1");
  expect(idle).not.toContain(suggestion);
  expect(idle).not.toContain("overflow-x-auto");
  expect(view("Saving", [suggestion])).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Suggestions"/);
  expect(view(null, [" "])).not.toContain('aria-label="Suggestions"');
  expect(onSend).not.toHaveBeenCalled();
});

it("preserves the existing request and never inserts a cut-off suggestion", () => {
  expect(appendSuggestion("Keep day 1  ", " Add reviews ")).toBe("Keep day 1\nAdd reviews");
  expect(appendSuggestion("", "Add reviews")).toBe("Add reviews");
  expect(appendSuggestion("a".repeat(496), "Add")).toHaveLength(500);
  expect(appendSuggestion("a".repeat(497), "Add")).toBeNull();
});
