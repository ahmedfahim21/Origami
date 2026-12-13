import type { ComposeEvent } from "@origami/core";
import { planProgressKey } from "../planProgress";

type StudyEvent = Extract<ComposeEvent, { type: "study" }>;
export type Days = NonNullable<StudyEvent["day"]>[];
export type StudyControls = { day: number; checked: string[]; pace: number };
export type StudyDraft = {
  total: number | null;
  days: Days;
  value: StudyControls;
  onChange: (value: StudyControls) => void;
};

export const taskKey = (day: number, index: number, item: string) => [day, index, item].join(":");

export function counts(days: Days, checked: string[]) {
  const done = new Set(checked);
  const keys = days.flatMap((tasks, d) => tasks.map(([item], i) => taskKey(d + 1, i, item)));
  return { current: keys.filter(k => done.has(k)).length, total: keys.length };
}

// The stream and the reader advance independently. Each report is immutable,
// including when a click lands between the last day and the save request.
export function studyStream(report: (draft: StudyDraft) => void, previous?: StudyDraft) {
  let draft: StudyDraft | undefined;
  let saving = false;
  function onChange(value: StudyControls) {
    if (!draft || saving) return;
    report(draft = { ...draft, value });
  }
  return {
    receive(event: StudyEvent) {
      if (!event.day && !draft) {
        if (previous?.days.length && previous.total !== event.total) throw new Error("The resumed schedule changed length.");
        draft = { total: event.total, days: previous?.days ?? [], value: previous?.value ?? { day: 1, checked: [], pace: 100 }, onChange };
      } else {
        if (!draft || !event.day || !event.total || (draft.total && draft.total !== event.total) || draft.days.length >= event.total)
          throw new Error("The schedule changed while it was loading. Retry with the same sources.");
        draft = { ...draft, total: event.total, days: [...draft.days, event.day] };
      }
      report(draft);
    },
    finish() {
      if (!draft) return;
      if (!draft.total || draft.days.length !== draft.total) throw new Error("The schedule is incomplete. Retry with the same sources.");
      saving = true;
      return { study: draft.value, [planProgressKey]: counts(draft.days, draft.value.checked) };
    },
  };
}
