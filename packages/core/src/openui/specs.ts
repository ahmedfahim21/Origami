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

export const TileSpec = defineComponent({
  name: "Tile",
  description: "One card in a Gallery: the item, and one short sentence about it or \"\".",
  props: z.object({ item: itemId, note: z.string() }),
  component: null,
});

export const GallerySpec = defineComponent({
  name: "Gallery",
  description: "Picture cards, one per item, each with its picture from the page, its name, the given fields and a note. Best for places, products, dishes. Only for items marked [has picture].",
  props: z.object({ title: z.string(), fields: z.array(z.string()), tiles: z.array(TileSpec.ref) }),
  component: null,
});

export const MapSpec = defineComponent({
  name: "Map",
  description: "Places pinned on a map. near: the city or region they're all in, to find them, e.g. \"Osaka, Japan\". Only for items that are real places.",
  props: z.object({ title: z.string(), items: itemIds, near: z.string() }),
  component: null,
});

export const TipSpec = defineComponent({
  name: "Tip",
  description: "One piece of advice: a short heading, 1-3 sentences, and the item it comes from.",
  props: z.object({ title: z.string(), text: z.string(), item: itemId }),
  component: null,
});

export const TipsSpec = defineComponent({
  name: "Tips",
  description: "Advice that opens one at a time, 2 to 8 tips.",
  props: z.object({ title: z.string(), tips: z.array(TipSpec.ref) }),
  component: null,
});

export const StatsSpec = defineComponent({
  name: "Stats",
  description: "One item's key numbers as big figures, 2 to 4 fields. Good at the top of an app about one thing.",
  props: z.object({ item: itemId, fields: z.array(z.string()) }),
  component: null,
});

export const BarChartSpec = defineComponent({
  name: "BarChart",
  description: "Items as bars for one number field, best first. Needs 2 or more items with that number.",
  props: z.object({ title: z.string(), items: itemIds, field: z.string() }),
  component: null,
});

export const ProsConsSpec = defineComponent({
  name: "ProsCons",
  description: "What's good and bad about one item, 1 to 4 short points each, from its facts.",
  props: z.object({ item: itemId, pros: z.array(z.string()), cons: z.array(z.string()) }),
  component: null,
});

export const ListSpec = defineComponent({
  name: "List",
  description: "One item's list field (such as ingredients or steps) shown as a list that can be copied. numbered: true for steps.",
  props: z.object({ title: z.string(), item: itemId, field: z.string(), numbered: z.boolean() }),
  component: null,
});

export const FiltersSpec = defineComponent({
  name: "Filters",
  description:
    "Controls that narrow the items: a range slider per number field and choices per short text field. Every Ranker, CompareTable, Gallery, BarChart, Scatter and Calculator in the app follows them. For when the user has limits, such as a budget or a must-have.",
  props: z.object({ title: z.string(), items: itemIds, fields: z.array(z.string()) }),
  component: null,
});

export const FinderSpec = defineComponent({
  name: "Finder",
  description:
    "A decision tree: asks one question per field, with answers taken from the items' own values, and narrows to the items that fit. For helping someone who doesn't know what they want yet.",
  props: z.object({ title: z.string(), items: itemIds, fields: z.array(z.string()) }),
  component: null,
});

export const ScatterSpec = defineComponent({
  name: "Scatter",
  description: "Items plotted by two number fields, such as price against battery, to show trade-offs. Clicking a point shows its values and sources. Needs 3 or more items with both numbers.",
  props: z.object({ title: z.string(), items: itemIds, x: z.string(), y: z.string() }),
  component: null,
});

export const LinkSpec = defineComponent({
  name: "Link",
  description: "How one item relates to another, in a few words, such as \"influenced\", \"same chip as\" or \"near\".",
  props: z.object({ from: itemId, to: itemId, label: z.string() }),
  component: null,
});

export const GraphSpec = defineComponent({
  name: "Graph",
  description: "A relationship graph and entity explorer: items as nodes joined by Links. Selecting one highlights what it's connected to and shows its facts. For ideas, people, papers or places that relate to each other.",
  props: z.object({ title: z.string(), links: z.array(LinkSpec.ref) }),
  component: null,
});

export const BoardSpec = defineComponent({
  name: "Board",
  description:
    "A kanban board: items as cards the user moves between 2 to 5 columns, such as [\"Shortlist\", \"Applied\", \"Interview\"] for jobs or [\"Maybe\", \"Visit\", \"Booked\"]. Cards show the given fields. Everything starts in the first column.",
  props: z.object({ title: z.string(), items: itemIds, columns: z.array(z.string()), fields: z.array(z.string()) }),
  component: null,
});

export const CalculatorSpec = defineComponent({
  name: "Calculator",
  description:
    "An adjustable cost calculator: each item's price field times a quantity the user slides (per is the unit priced, such as \"night\", \"month\" or \"person\"; start is where the slider begins), with a budget box that marks what fits. Only for a field marked [can be budgeted].",
  props: z.object({ title: z.string(), items: itemIds, field: z.string(), per: z.string(), start: z.number() }),
  component: null,
});

/** Parts that hold no other parts. */
const Leaf = z.union([
  TakeSpec.ref,
  RankerSpec.ref,
  CompareTableSpec.ref,
  ItinerarySpec.ref,
  ChecklistSpec.ref,
  BudgetSpec.ref,
  QuizSpec.ref,
  FlashcardsSpec.ref,
  TimelineSpec.ref,
  GallerySpec.ref,
  MapSpec.ref,
  TipsSpec.ref,
  StatsSpec.ref,
  BarChartSpec.ref,
  ProsConsSpec.ref,
  ListSpec.ref,
  FiltersSpec.ref,
  FinderSpec.ref,
  ScatterSpec.ref,
  GraphSpec.ref,
  BoardSpec.ref,
  CalculatorSpec.ref,
]);

export const TabSpec = defineComponent({
  name: "Tab",
  description: "One tab: a short label, such as \"Day 1\" or an item's name, and its parts.",
  props: z.object({ label: z.string(), parts: z.array(Leaf) }),
  component: null,
});

export const TabsSpec = defineComponent({
  name: "Tabs",
  description: "Parts split into 2 to 8 tabs, one showing at a time. For days of a plan, or one tab per item.",
  props: z.object({ tabs: z.array(TabSpec.ref) }),
  component: null,
});

const Part = z.union([Leaf, TabsSpec.ref]);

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
  GallerySpec,
  TileSpec,
  MapSpec,
  TipsSpec,
  TipSpec,
  StatsSpec,
  BarChartSpec,
  ProsConsSpec,
  ListSpec,
  FiltersSpec,
  FinderSpec,
  ScatterSpec,
  GraphSpec,
  LinkSpec,
  BoardSpec,
  CalculatorSpec,
  TabsSpec,
  TabSpec,
];

export const APP_GROUPS = [
  { name: "Frame", components: ["App", "Section", "Tabs", "Tab", "Take"] },
  { name: "Showing", components: ["Gallery", "Tile", "Map", "Stats", "BarChart", "ProsCons", "List", "Tips", "Tip"] },
  { name: "Deciding", components: ["Ranker", "Criterion", "CompareTable", "Filters", "Finder", "Scatter", "Calculator"] },
  { name: "Planning", components: ["Itinerary", "Day", "Stop", "Checklist", "Check", "Budget", "BudgetLine", "Board"] },
  { name: "Exploring", components: ["Graph", "Link"] },
  { name: "Learning", components: ["Quiz", "Mcq", "Flashcards", "Card", "Timeline", "Moment"] },
];

export const appCore = createLibrary({ root: "App", components: APP_SPECS, componentGroups: APP_GROUPS });
