import { createLibrary, defineComponent } from "@openuidev/lang-core";
import { z } from "zod";

/**
 * The components the model builds apps from. No React here: the server prompts
 * and checks against `appCore`, and the extension renders the same specs.
 *
 * The model refers to facts by item id ("i3") and field key ("price") and never
 * writes a value itself; components look values up in AppData. All behaviour
 * (ranking, totals, dragging, saving) lives in the components.
 */

const itemId = z.string().describe("An item id, e.g. \"i1\"");
const itemIds = z.array(z.string());

export const TakeSpec = defineComponent({
  name: "Take",
  description:
    "Your own judgement in 1-3 short sentences, shown labelled as the AI's opinion. Put values in as {i1.price} tokens. items are the items it's about.",
  props: z.object({ text: z.string(), items: itemIds }),
  component: null,
});

export const CriterionSpec = defineComponent({
  name: "Criterion",
  description: "One thing to rank by: the key of a number field that has a better direction, and how much it matters to start with, 1 to 5.",
  props: z.object({ field: z.string(), weight: z.number() }),
  component: null,
});

export const RankerSpec = defineComponent({
  name: "Ranker",
  description: "A live ranking. The user drags a slider per criterion and the items re-order. Needs 2 or more items and 1 to 5 criteria.",
  props: z.object({ items: itemIds, criteria: z.array(CriterionSpec.ref) }),
  component: null,
});

export const CompareTableSpec = defineComponent({
  name: "CompareTable",
  description: "Items as rows against fields as columns, sortable, with every value linked to its source.",
  props: z.object({ items: itemIds, fields: z.array(z.string()) }),
  component: null,
});

export const StopSpec = defineComponent({
  name: "Stop",
  description: "One thing to do in a day: a time of day, the item, and a short note or \"\".",
  props: z.object({ time: z.string(), item: itemId, note: z.string() }),
  component: null,
});

export const DaySpec = defineComponent({
  name: "Day",
  description: "One day (or phase) of a plan.",
  props: z.object({ label: z.string(), stops: z.array(StopSpec.ref) }),
  component: null,
});

export const ItinerarySpec = defineComponent({
  name: "Itinerary",
  description: "A day-by-day plan. The user drags stops between days.",
  props: z.object({ days: z.array(DaySpec.ref) }),
  component: null,
});

export const CheckSpec = defineComponent({
  name: "Check",
  description: "One thing to tick off, and the item it comes from.",
  props: z.object({ text: z.string(), item: itemId }),
  component: null,
});

export const ChecklistSpec = defineComponent({
  name: "Checklist",
  description: "Things to buy, do or pack. Ticks are saved.",
  props: z.object({ title: z.string(), checks: z.array(CheckSpec.ref) }),
  component: null,
});

export const BudgetLineSpec = defineComponent({
  name: "BudgetLine",
  description: "One cost: an item, the key of a number field holding its price, and a starting quantity.",
  props: z.object({ item: itemId, field: z.string(), quantity: z.number() }),
  component: null,
});

export const BudgetSpec = defineComponent({
  name: "Budget",
  description: "A running total. The user changes quantities. Use only for fields that are prices in one currency.",
  props: z.object({ title: z.string(), lines: z.array(BudgetLineSpec.ref) }),
  component: null,
});

export const McqSpec = defineComponent({
  name: "Mcq",
  description: "A question with 3 or 4 distinct options, the 0-based index of the right one, why it's right, and the item it's about.",
  props: z.object({ question: z.string(), options: z.array(z.string()), answerIndex: z.number(), explanation: z.string(), item: itemId }),
  component: null,
});

export const QuizSpec = defineComponent({
  name: "Quiz",
  description: "A short quiz that keeps score, 3 to 8 questions.",
  props: z.object({ questions: z.array(McqSpec.ref) }),
  component: null,
});

export const CardSpec = defineComponent({
  name: "Card",
  description: "A flashcard: a question or term, its answer, and the item it's about.",
  props: z.object({ front: z.string(), back: z.string(), item: itemId }),
  component: null,
});

export const FlashcardsSpec = defineComponent({
  name: "Flashcards",
  description: "Cards to flip through, 4 to 12.",
  props: z.object({ cards: z.array(CardSpec.ref) }),
  component: null,
});

export const MomentSpec = defineComponent({
  name: "Moment",
  description: "One point in time: when, what happened in one sentence, and the item it's about.",
  props: z.object({ when: z.string(), what: z.string(), item: itemId }),
  component: null,
});

export const TimelineSpec = defineComponent({
  name: "Timeline",
  description: "Events in the order they happened.",
  props: z.object({ title: z.string(), moments: z.array(MomentSpec.ref) }),
  component: null,
});

const Part = z.union([
  TakeSpec.ref,
  RankerSpec.ref,
  CompareTableSpec.ref,
  ItinerarySpec.ref,
  ChecklistSpec.ref,
  BudgetSpec.ref,
  QuizSpec.ref,
  FlashcardsSpec.ref,
  TimelineSpec.ref,
]);

export const SectionSpec = defineComponent({
  name: "Section",
  description: "A heading over a few parts. Only for apps with several distinct topics.",
  props: z.object({ heading: z.string(), parts: z.array(Part) }),
  component: null,
});

export const AppSpec = defineComponent({
  name: "App",
  description: "The whole app: a short title, then its parts, most useful first.",
  props: z.object({ title: z.string(), parts: z.array(z.union([SectionSpec.ref, Part])) }),
  component: null,
});

export const APP_SPECS = [
  AppSpec,
  SectionSpec,
  TakeSpec,
  RankerSpec,
  CriterionSpec,
  CompareTableSpec,
  ItinerarySpec,
  DaySpec,
  StopSpec,
  ChecklistSpec,
  CheckSpec,
  BudgetSpec,
  BudgetLineSpec,
  QuizSpec,
  McqSpec,
  FlashcardsSpec,
  CardSpec,
  TimelineSpec,
  MomentSpec,
];

export const APP_GROUPS = [
  { name: "Frame", components: ["App", "Section", "Take"] },
  { name: "Deciding", components: ["Ranker", "Criterion", "CompareTable"] },
  { name: "Planning", components: ["Itinerary", "Day", "Stop", "Checklist", "Check", "Budget", "BudgetLine"] },
  { name: "Learning", components: ["Quiz", "Mcq", "Flashcards", "Card", "Timeline", "Moment"] },
];

export const appCore = createLibrary({ root: "App", components: APP_SPECS, componentGroups: APP_GROUPS });
