# Origami design

The one thing to remember after first use: **"It built that for me."** A real, finished tool appeared for exactly what you were doing. Every decision below serves that moment, and anything that doesn't is cut.

## The notch (Mac, Swift)

Five states, nothing else.

1. **Hidden.** Just the notch. It never opens on hover; that would open by accident while you work.
2. **Ask** (560 pt wide).
   - One input line. Hold ⌃⌥ alone and talk (a level meter moves while it listens), let go and it's heard and made, or type. Speech goes to Sarvam's Saaras through Origami's server, so English mixed into Hindi or Tamil stays as said. ⌃⌥Space and ⌃⌥X still win: a shortcut during the hold is never talk.
   - Under it, chips for what it will use: the front window, your selection, or an area dragged with ⌃⌥X.
   - One suggested app in muted text ("Compare these 4 laptops"). Return accepts it.
3. **Building.** The panel grows to full size at once and fills in honestly:
   - Each source ticks off with what it found ("Amazon · 4 laptops").
   - The facts stream in as they're read: the real values.
   - The app assembles as it's written, then settles.
   - There's no fake progress. Esc stops.
4. **App** (about 880 × 620 pt).
   - The app fills the panel.
   - A thin bar above holds the title, Pin (stays open when you click away), Open full window and Share.
   - One line below takes changes, by voice or text.
5. **Pointing.**
   - Clicking a value that came from a window on this Mac brings that window forward and rings the value in it, with Ori at the ring's corner, for 2.4 s. It's found through Accessibility, value first, then its quote. If it's gone, the notch says so.
   - Not built yet: hovering to point without clicking, and a spoken question ("which is lightest?") pointing at the answer.
   - Clicky points to help you click; Origami points to prove where a number came from.

Shortcuts: ⌃⌥Space opens and closes instantly; ⌃⌥X selects an area. Esc closes. Keyboard-opened states never animate. Other openings grow out of the notch with a strong ease-out, and with Reduce Motion they only fade.

## The web app

- **New app:** the home page is one box. Say what you want and Origami finds the pages (Claude's web search); paste links and it uses those instead, with the rest of the text as the goal. Then it reads them and makes the app in one stream, the same path as the notch, with Ori folding and each source ticking off. No ideas to pick from. A failure keeps what you typed and says why.
- **Library:** under the box, your apps as cards in their flavour, newest first; the sidebar lists them too. Not yet: live previews in the cards.
- **App view:** the app, with a Sources panel listing each page and how many values came from it. Share link.

## Generated apps

The model writes each app as one React file, built from the component catalog in `apps/web/src/sandbox/catalog.ts`: about 60 modules from shadcn/ui, Kokonut UI, Beautiful UI, Cult UI, Motion Primitives, mapcn, Recharts, Motion and Lucide. It runs in a sandboxed frame with no network access and no access to the page around it.

- **Shape follows the task.**
  - Choosing: a ranked shortlist with draggable weights, the pick in a BorderBeamCard, rolling totals.
  - Planning: a map beside the days, a budget ring.
  - Learning: flashcards and quiz polls that keep score.
- **Lead with the answer.** The verdict is computed from the data and shown first. Then the controls that change it, then the evidence.
- **Facts are never typed.** Values come from `origami` (`<Fact>`, `num()`), and each links to its source. The checker rejects code that retypes a value.

### Type
- Hierarchy comes from size and color, never weight: no bold, semibold or medium.
- Headline 36–40 px, section 22–24, body 15, supporting 13 in muted color. Numbers use tabular figures.
- Body and UI are Geist, already loaded. It's a common face, accepted here because this is a tool people work in, not a page that has to persuade.
- A separate display face for headlines is pending a license and loading check (Satoshi from Fontshare is the candidate). Until then headlines use Geist at display sizes with tighter tracking.
- The notch's native chrome uses the system font so it reads as part of macOS.

### Color
- Ink on paper, like Spatial Agents: black ink (#0a0a0a) on Apple's grouped grey (#f5f5f7) with white cards; inverted in dark (white ink on black, #1c1c1e cards). Primary buttons are solid ink. There is no brand hue; the old orange is gone.
- Colour belongs to six ice-cream flavours: mint #A8E6CF, strawberry #FFB5C2, blueberry #A7C7FF, lemon #FFE38A, lavender #CDB8FF, peach #FFC9A3. Each has an ink for text on it (`text-mint-ink` ...); never white or black text on a flavour.
- Each app picks one flavour from its subject as its accent (at most three elements), and colour-codes items in a fixed flavour order. Saved apps show their flavour on their Ori.
- Charts use the flavours a step deeper (`--chart-1` to `--chart-5`) so thin marks hold on white.
- The notch is dark (it sits in the black around the camera); its colour is Ori's flavour and nothing else. The web follows the system or your choice.

### Ori, the mascot and logo
- Ori is a stack of ivory, saffron and teal paper with a red-orange double fold and two ink eyes. The master cutout lives in `apps/mac/Resources/Ori.png`. The web mark uses the favicon. Small animated versions simplify the creases, and the menu bar uses a monochrome template.
- Moods: idle (blinks), reading (eyes scan while the screen is read), folding (while the app is made), done (happy eyes, one hop), stuck (flat eyes, on errors).
- Empty states are small scenes built from Ori, never stock art. Ori's moods are the only things that loop; all stop under Reduce Motion.

### Don't
- Cards as the container for everything, or a card inside a card.
- Gradient text, glows, decorative blobs, emoji, kicker labels above headings.
- A grid of identical cards for items of unequal weight.
- Fake progress, spinners with no information, or a happy path only: empty, loading and error states are designed too.

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-12 | Apps are model-written React on the site's component libraries, in a sandbox | The fixed 11-component kit made every app look the same |
| 2026-12-12 | Ink on paper with ice-cream flavours and Ori the folded-paper mascot replace the orange | Matches Spatial Agents' look; colour belongs to the apps, not the chrome |
| 2026-12-12 | Pointing at the screen proves provenance | Beats Clicky's pointing by tying it to trust in the numbers |
| 2026-12-12 | No hover-to-open | Opening by accident while working costs more than a keypress |
| 2026-12-12 | Voice goes through Sarvam (Saaras v4, code-mix), not Apple's recogniser | Indian users mix languages in one sentence; the key stays on the server |
| 2026-12-12 | The web goes straight from one box to an app; the task conversation and idea picking are gone | Five steps before anything appeared was what made it feel slow and flat |
| 2026-12-12 | Slower, better output is acceptable | The output moment is the product |### Motion (Emil Kowalski's rules, for the site, the notch and every generated app)
- Animate only for orientation, feedback or continuity. When in doubt, don't.
- Ease-out (cubic-bezier(0.23, 1, 0.32, 1)) to enter and exit, ease-in-out (cubic-bezier(0.77, 0, 0.175, 1)) to move, never ease-in. Springs with bounce 0.
- Under 300 ms for UI: press 100 to 160 ms, reveals 150 to 220 ms, panels and re-sorts 200 to 300 ms. Only an app's single entrance may reach 500 ms.
- Transform and opacity only; layout animation for size and order. Never scale from 0 (start at 0.95). Popovers grow from their trigger.
- Presses answer on touch-down: scale 0.97. Things done many times in a row (typing, stepping a slider, the notch shortcut) don't animate; the result settles instead.
- Lists stagger 30 to 50 ms an item, done within 400 ms. State changes are interruptible transitions; keyframes only for one-time entrances.
- Hover only for a real mouse. Nothing loops except Ori's moods. Reduce Motion keeps fades and drops movement.
- Notch panel: open 240 ms, close 180 ms, resize 260 ms; content fades in over 180 ms. The writer's system prompt carries these same rules (`packages/core/src/react/prompt.ts`).

### Don't
- Cards as the container for everything, or a card inside a card.
- Gradient text, glows, decorative blobs, emoji, kicker labels above headings.
- A grid of identical cards for items of unequal weight.
- Fake progress, spinners with no information, or a happy path only: empty, loading and error states are designed too.

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-12 | Apps are model-written React on the site's component libraries, in a sandbox | The fixed 11-component kit made every app look the same |
| 2026-12-12 | Ink on paper with ice-cream flavours and Ori the folded-paper mascot replace the orange | Matches Spatial Agents' look; colour belongs to the apps, not the chrome |
| 2026-12-12 | Pointing at the screen proves provenance | Beats Clicky's pointing by tying it to trust in the numbers |
| 2026-12-12 | No hover-to-open | Opening by accident while working costs more than a keypress |
| 2026-12-12 | Voice goes through Sarvam (Saaras v4, code-mix), not Apple's recogniser | Indian users mix languages in one sentence; the key stays on the server |
| 2026-12-12 | The web goes straight from one box to an app; the task conversation and idea picking are gone | Five steps before anything appeared was what made it feel slow and flat |
| 2026-12-12 | Slower, better output is acceptable | The output moment is the product |

## Interaction review

Reviewed against the [22 Emil Kowalski skills](https://github.com/emilkowalski/skills/tree/8191efe/skills). The Mac client uses SwiftUI and AppKit. The web and sandbox use React. The checks below cover this change.

| Skills | Decision and regression check |
| --- | --- |
| ask-emil, improve-animations, find-animation-opportunities | Focus motion on the thing that changed. Switch comparison fields and watch the bar lengths, while names and source values remain readable. |
| animate, animation-vocabulary, animation-performance, interrupt-ui | Use a 200 ms ease-out transform for the bars. Change the metric twice in quick succession. The second choice should apply immediately. |
| choreograph, review-animations, remove-animations | Remove the competing typewriter and moving backgrounds on sign-in. Reserve space for the paper illustration. Reduced motion should leave the guide artwork and chart still. |
| apple-design, gestures, mobile-native | Use native selects for comparison metrics and preserve scrolling and zoom. Check touch targets and the system picker on a phone. |
| break-ui, fix-layout-shift | Check long unbroken names, a missing value, conflicting quotes, two different currencies and a single remaining row. The chart must never turn missing evidence into a zero. Check both themes at narrow and wide widths. |
| emil-design-eng, learn-taste, prototype | Keep Indian examples and paper artwork. Compare the first-use guide with the actual Mac flow and keep the prompts selectable. |
| ask-sonner, pick-ui-library | Keep the existing toast provider for workspace copy actions. The guide reports clipboard success or failure beside the prompt with a live status region. |
| write-swift, animate-expo | Keep native comparisons as value types. Check the two metric labels in VoiceOver and re-sort under Reduce Motion. Expo is outside the current stack. |

For an end-to-end generation check, compare two flats with rent and commute from selected listings. Switch metrics, follow a rent value back to its quote and filter down to a single flat. The evidence should remain usable when the comparison disappears. A source photo should open its page. The decorative paper house should never open a citation.
