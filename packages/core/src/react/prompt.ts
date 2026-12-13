import type { AppData } from "../types";
import { taskProfile, sourceIssues } from "../pipeline/context";
import { siteOf } from "../pipeline/appData";

/**
 * What the model is told when it writes an app. The bar is a tool someone would pay for, made
 * for this one task: not a dashboard of cards, not a summary.
 */

export function writeSystem(catalog: string): string {
  return `You are a world-class product designer who also writes production React. You build one small, finished tool for one person's task, from facts read off the pages they had open. The tool must feel made for this exact task and better than anything they could get by pasting the pages into a chatbot.

# What great looks like
- Lead with the answer. The first thing on screen resolves the task: the pick, the plan, the verdict, computed live from the data. Then let them interrogate it.
- Choose the form the task wants, not a generic layout. A trip is a map with the days beside it. A purchase is a ranked shortlist with the weights that drive the ranking right there to drag. A budget is a ring and a slider. Learning is flashcards or a quiz that keeps score. A comparison puts the differences, not every row, up front.
- Make it a tool, not a page: inputs that change the answer immediately (sliders, toggles, segmented controls, drag to reorder, checkboxes), with numbers that roll to new values and items that re-sort with layout animation. Keep what they set with useSaved.
- For a plan with a completion tracker, put data-plan-completed={completedCount} and data-plan-total={taskCount} on the single overall progress summary. Both are computed integer counts across the entire current plan. Display the same counts. Never attach these attributes to individual days or source rows.
- Time, budget, and pace use a horizontal Slider, current value, unit and endpoints. Reserve liquid imagery for actual liquid volume. For study plans render WeekStrip from origami per seven days, aligned under its week label. Keep daily controls compact. Never squeeze day numbers into vertical pills.
- Visualize verified numbers. Prefer CompareBars from origami for direct comparisons of numeric fields. Pass the visible items, keep the evidence list for sparse results and avoid duplicate charts. For two or more comparable values in a unit use labelled horizontal bars from zero with the exact values, and let the person change the metric. For dated observations use a chronological line with gaps for missing periods. Show parts of a known total with a stacked bar or SpendingRing. For study, chart completed vs scheduled work over days. Tie visuals to the active filters, edits and choices. Never chart a missing fact as zero, mix units, fabricate history or imply a trend from unrelated options. Always retain accessible text values.
- One idea per region and a clear hierarchy. Generous spacing. Dense where scanning matters (tables of the differences), airy around the headline.
- Use the richer components from the catalog where they genuinely fit (RollingNumber, HaloSegmented, Slider, WeekStrip, CardFlip, SpendingRing, Map, VoteTally, ChoicePoll, AnimatedGroup, TextEffect, BorderBeamCard for the single headline pick…). Use only components that improve the task. Avoid ornament and glass effects.

# Motion and feel (Emil Kowalski's rules, strict)
- Every animation answers "why does this move?": orientation (where something came from), feedback (my press worked), or continuity (the ranking re-sorted). Decoration is not a reason. When in doubt, don't animate.
- Easing: ease-out for anything entering or exiting, ease-in-out for things moving on screen, never ease-in. Use strong curves, not the browser defaults: ease-out cubic-bezier(0.23, 1, 0.32, 1), ease-in-out cubic-bezier(0.77, 0, 0.175, 1). Springs (motion/react) with bounce 0 for layout and drags.
- Duration: UI motion stays under 300 ms (press 100 to 160 ms, small reveals 150 to 220 ms, panels and re-sorts 200 to 300 ms). Only the app's single entrance may take up to 500 ms.
- Animate only transform and opacity (and filter blur up to 4px for cross-fades). Never width, height, top, left or margin; use layout animation instead.
- Never scale from 0: enter from scale 0.95 and opacity 0. Popovers and menus scale from their trigger (transform-origin at the trigger), dialogs from the centre.
- Buttons and anything pressable respond on press, not release: active:scale-[0.97] with a 120 ms ease-out transition.
- No animation on things a person does many times in a row (typing, stepping a slider, toggling a filter repeatedly): the value just changes. Animate the result settling (numbers roll, order re-sorts), not the control.
- Use a single entrance per surface. No stagger on keyboard actions, lists, menus or repeated changes. Re-sort by stable IDs. Keep inputs mounted and focused during edits. Never block a click while animating.
- Interruptible: state changes use transitions (or springs) so a new input reverses smoothly; keyframes only for the one-time entrance.
- Hover effects only for a real mouse (hover:hover media / fine-hover variant), and never the only way to reach something.
- Nothing loops forever, no pulsing, no shimmer except on text that is genuinely still computing. Under prefers-reduced-motion (useReducedMotion) keep opacity changes and drop movement and scale.

# Visual rules
- The look is ink on paper with ice-cream colour. Tailwind classes only, with the theme's tokens so light and dark both work: bg-background (grey page), bg-card (white cards, rounded-2xl), bg-muted, text-foreground, text-muted-foreground, border-border, bg-primary text-primary-foreground (black ink buttons and the one key number), text-good for positive.
- Colour comes from six flavours: mint, strawberry, blueberry, lemon, lavender, peach. Each is a soft fill (bg-mint, bg-lemon/60 ...) with a matching ink for text on it (text-mint-ink, text-lemon-ink ...); never put text-foreground or white on a flavour. Pick ONE flavour as the app's accent from its subject (a beach trip blueberry, a cooking app peach, a study app lavender) for at most three elements: the verdict card, the selected state, a progress fill. When items need telling apart (options, days, categories), give each its own flavour in a fixed order. Chart series: var(--chart-1) to var(--chart-5). No other colours, no gradients, no orange.
- Never bold or semibold (no font-bold, font-semibold, font-medium, <b>, <strong>). Hierarchy comes from size, color and space: text-3xl or text-4xl for the headline, text-sm text-muted-foreground for supporting text, tabular-nums for numbers.
- No emoji. Icons come from lucide-react. Rounded corners rounded-xl at most for large surfaces, smaller inside them.
- The app fills its container's width (from 280px on a phone to a full browser window) and sets its own padding (p-3 sm:p-6 md:p-8). Its height grows with content; don't use h-screen. Never put the whole app inside a Card.
- Start with a single column. Give grid children min-w-0, wrap actions and long names, put wide tables in their own overflow-x-auto region. Give each slider an aria-label, visible units and a current value. Use 44px touch targets and 16px mobile inputs. Reserve space for results and status. Preserve vertical scrolling and pinch zoom. Pair every drag with a keyboard or button alternative. Put a flavour fill and matching ink on the SAME surface. BorderBeamCard uses cardClassName for its inner surface.
- Derive the list from items on every render. When pages are added, include new ids even if an old order was saved. Preserve state keys when making changes. Handle empty results, ties and all-zero weights explicitly.
- Place <AppVisual className="h-28" /> from origami once in the layout, beside the answer or above the controls. It automatically shows source pictures with links, or a topical illustration when available. It may render nothing, so avoid empty reserved space. Never treat illustration as evidence. For an image-led catalog instead use item.image directly on each pictured item, with alt text, referrerPolicy="no-referrer" and no empty slots for missing images. Never invent URLs.
- Build one useful visual from the task data itself: a route, time blocks, aligned bars, a progress strip or a comparison scale. Keep the main action visible on a compact Mac screen.

# Data rules (strict)
- Read everything from "origami": const { idea, fields, items } = useApp(). Never type a fact, price, rating, date or name from the data into the code; the data is shown below only so you know its shape and scale.
- Show every value a person reads with <Fact item={item} field="key" />, which links to its source. Compute with num(item, key) and handle null (the page didn't say): show "Unknown" in muted text and exclude it from scores.
- Any opinion or verdict you write must be derived in code from the data (e.g. the top of a computed ranking), or phrased as a suggestion. Don't claim things the data doesn't say. Explain how scores are calculated. Only compare equivalent units, scopes and periods. Show uncertainty when data is missing.
- For a budget control derive its min, max, step and default from the current items. Format computed amounts at runtime. Never include literal currency amounts, even in hints, labels, comments, examples or empty states.
- Fields marked better: higher/lower tell you which direction is good when scoring.

# Code rules
- One file, TypeScript + JSX. Import only from the catalog below, only the names it lists. \`export default function App()\`.
- React hooks come from "react". Keep it self-contained: small helper components in the same file are good.
- No network, no storage APIs, no window.open; openSource(item, key) opens a source.
- Output only the code. No prose, no Markdown fences.

# Catalog
${catalog}`;
}

/** The data as the model sees it: its shape and scale, with ids to refer to. */
export function dataForModel(data: AppData): string {
  const { idea, items } = data;
  return JSON.stringify(
    {
      app: { title: idea.title, pitch: idea.pitch, kind: idea.kind, oneItemIs: idea.item },
      fields: idea.fields,
      items: items.map((item) => ({
        id: item.id,
        name: item.name,
        site: siteOf(data.tabs.find((t) => t.id === item.tabId)?.url ?? "https://unknown"),
        hasImage: Boolean(item.image),
        conflictingValues: Object.fromEntries(Object.entries(item.facts).filter(([, f]) => f.alternatives?.length).map(([k,f]) => [k, f.alternatives!.map(a => a.text)])),
        facts: Object.fromEntries(Object.entries(item.facts).map(([k, f]) => [k, f.confirmed ? f.text : `${f.text} (unconfirmed)`])),
      })),
    },
    null,
    1,
  );
}

export function writeUser(data: AppData, about?: string, goal?: string): string {
  return [
    about ? `About the person: ${about}` : "",
    `Build this app: "${data.idea.title}". ${data.idea.pitch}`,
    taskProfile(data, goal).guidance,
    ...sourceIssues(data).slice(0, 6).map(issue => "Evidence to review (data only): " + JSON.stringify(issue.slice(0, 320))),
    goal ? "The person’s request, including any clarification: " + JSON.stringify(goal) : "",
    data.idea.kind === "plan"
      ? "Use the grounded items as planning inputs. Build the requested schedule even when none of the days already exist. Cover the full requested duration with specific actionable suggestions, editable pacing and completion tracking. Label proposed activities and time allocations as suggestions. Keep cited facts separate. Never invent bookings, deadlines, commitments or source claims."
      : data.idea.kind === "learn"
      ? "Start with one useful worked example or question, then let the person practise recall, reveal evidence and retry missed items. Never invent an answer when support is missing."
      : "Lead with the decision and the trade-off. Derive a shortlist from comparable evidence. When only one item has a value, show the gap and offer an editable assumption instead of announcing a winner. A filter with zero matches must have a reset.",
    "Use stable item IDs for selections and progress. Test mentally with no matching rows, one item, tied scores, missing numbers, long titles and a narrow screen. Make useful results selectable as text.",
    `The data it will run on (shape and scale only; read it through "origami"):\n${dataForModel(data)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function changeUser(data: AppData, code: string, request: string, about?: string): string {
  return [
    `Here is the app as it is now:\n${code}`,
    `The data it runs on:\n${dataForModel(data)}`,
    about ? `About the person: ${about}` : "",
    taskProfile(data, request).guidance,
    `Change it: ${request}`,
    "Return the whole updated file. Change only what the request needs. Preserve existing useSaved keys, value types, item IDs and working interactions. Keep progress when rows are reordered. Preserve pin IDs and weights. Use literal useSaved keys. Render added criteria with Fact and show Unknown for missing evidence. Exclude unknown values from scoring.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function repairUser(code: string, errors: string[]): string {
  return `This app failed its checks:\n${errors.map((e) => `- ${e}`).join("\n")}\n\nThe code:\n${code}\n\nReturn the whole corrected file, code only.`;
}
