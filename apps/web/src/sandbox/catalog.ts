/**
 * What a generated app may import, and how to use each piece. The model reads `catalogText()`;
 * the checker allows only these paths and names; the sandbox's registry must provide every one
 * (a test holds the three together).
 *
 * The components come from the libraries the site is built with: shadcn/ui, Kokonut UI,
 * Beautiful UI (the Halo set), Cult UI, Motion Primitives and mapcn.
 */

export interface CatalogEntry {
  path: string;
  /** Named exports a generated app may use. */
  names: string[];
  /** The default export's name, when the module has one worth using. */
  defaultName?: string;
  /** How to use it, for the model. */
  doc: string;
}

const shadcn = (file: string, names: string, doc: string): CatalogEntry => ({
  path: `@/components/ui/${file}`,
  names: names.split(",").map((n) => n.trim()),
  doc: `shadcn/ui ${doc}`,
});

export const CATALOG: CatalogEntry[] = [
  // Libraries the model knows well.
  { path: "react", defaultName: "React", names: ["useState", "useMemo", "useEffect", "useRef", "useCallback", "useId", "Fragment"], doc: "React 19." },
  { path: "motion/react", names: ["motion", "AnimatePresence", "LayoutGroup", "useReducedMotion", "useMotionValue", "useTransform", "useSpring", "animate"], doc: "Motion (formerly Framer Motion). Springs with bounce 0 by default; layout animations with `layout`." },
  { path: "lucide-react", names: ["*"], doc: "Any Lucide icon by name, e.g. `import { MapPin, Star } from \"lucide-react\"`." },
  { path: "recharts", names: ["*"], doc: "Recharts 3: ResponsiveContainer, BarChart, LineChart, AreaChart, RadarChart, PieChart, ScatterChart, XAxis, YAxis, Tooltip, Cell and the rest. Prefer wrapping in ChartContainer from @/components/ui/chart." },
  { path: "@/lib/utils", names: ["cn"], doc: "`cn(...classes)` merges Tailwind classes." },

  // shadcn/ui
  shadcn("accordion", "Accordion, AccordionItem, AccordionTrigger, AccordionContent", "Accordion (type=\"single\" collapsible | type=\"multiple\")."),
  shadcn("alert", "Alert, AlertTitle, AlertDescription", "Alert (variant default | destructive)."),
  shadcn("avatar", "Avatar, AvatarImage, AvatarFallback, AvatarGroup, AvatarGroupCount", "Avatar."),
  shadcn("badge", "Badge", "Badge (variant default | secondary | outline | destructive)."),
  shadcn("button", "Button", "Button (variant default | secondary | outline | ghost | link | destructive; size sm | default | lg | icon)."),
  shadcn("card", "Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent", "Card. Use only when a card is the thing you interact with, never as a wrapper for every section."),
  shadcn("carousel", "Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext", "Carousel (Embla)."),
  shadcn("chart", "ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent", "Chart: `<ChartContainer config={{ key: { label, color: \"var(--chart-1)\" } }} className=\"h-64 w-full\">` around a Recharts chart; colors via `var(--color-key)`."),
  shadcn("checkbox", "Checkbox", "Checkbox (checked, onCheckedChange)."),
  shadcn("collapsible", "Collapsible, CollapsibleTrigger, CollapsibleContent", "Collapsible."),
  shadcn("dialog", "Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger", "Dialog (DialogTrigger asChild)."),
  shadcn("drawer", "Drawer, DrawerTrigger, DrawerClose, DrawerContent, DrawerHeader, DrawerFooter, DrawerTitle, DrawerDescription", "Drawer (Vaul), slides up from the bottom."),
  shadcn("dropdown-menu", "DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator", "Dropdown menu."),
  shadcn("hover-card", "HoverCard, HoverCardTrigger, HoverCardContent", "Hover card: details on hover."),
  shadcn("input", "Input", "Input."),
  shadcn("kbd", "Kbd, KbdGroup", "Keyboard key."),
  shadcn("label", "Label", "Label."),
  shadcn("popover", "Popover, PopoverTrigger, PopoverContent", "Popover."),
  shadcn("progress", "Progress", "Progress bar (value 0-100)."),
  shadcn("radio-group", "RadioGroup, RadioGroupItem", "Radio group."),
  shadcn("scroll-area", "ScrollArea, ScrollBar", "Scroll area with a styled scrollbar."),
  shadcn("select", "Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue", "Select."),
  shadcn("separator", "Separator", "Separator (orientation)."),
  shadcn("sheet", "Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription", "Sheet: a side panel (side right | left | top | bottom)."),
  shadcn("skeleton", "Skeleton", "Skeleton."),
  shadcn("slider", "Slider", "Slider (value as an array, onValueChange, min, max, step)."),
  shadcn("switch", "Switch", "Switch (checked, onCheckedChange)."),
  shadcn("table", "Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption", "Table."),
  shadcn("tabs", "Tabs, TabsList, TabsTrigger, TabsContent", "Tabs."),
  shadcn("textarea", "Textarea", "Textarea."),
  shadcn("toggle", "Toggle", "Toggle button (pressed, onPressedChange)."),
  shadcn("toggle-group", "ToggleGroup, ToggleGroupItem", "Toggle group (type single | multiple)."),
  shadcn("tooltip", "Tooltip, TooltipTrigger, TooltipContent, TooltipProvider", "Tooltip (TooltipTrigger asChild). A TooltipProvider already wraps the app."),

  // Maps (mapcn, on MapLibre)
  {
    path: "@/components/ui/map",
    names: ["Map", "MapMarker", "MarkerContent", "MarkerPopup", "MarkerTooltip", "MarkerLabel", "MapPopup", "MapControls", "MapRoute", "MapArc", "MapClusterLayer", "useMap"],
    doc: "Interactive map. `<Map className=\"h-96\" viewport={{ center: [lng, lat], zoom: 11 }}>` with children `<MapMarker longitude latitude><MarkerContent>…any JSX…</MarkerContent><MarkerTooltip>…</MarkerTooltip><MarkerPopup>…</MarkerPopup></MapMarker>`, `<MapRoute coordinates={[[lng, lat], …]} color width />`, `<MapControls />`. Follows light and dark itself. Places have no coordinates in the data: give ones you know for well-known places only, and never show them as facts.",
  },

  // Motion Primitives
  { path: "@/components/ui/motion-primitives/animated-group", names: ["AnimatedGroup"], doc: "Staggers its children in. `<AnimatedGroup preset=\"blur-slide\">` (fade | slide | scale | blur | blur-slide | zoom | flip | bounce | rotate | swing)." },
  { path: "@/components/ui/motion-primitives/text-effect", names: ["TextEffect"], doc: "Reveals text per word or char. `<TextEffect per=\"word\" preset=\"fade-in-blur\" as=\"h1\">text</TextEffect>` (children must be a string)." },
  { path: "@/components/ui/motion-primitives/text-shimmer", names: ["TextShimmer"], doc: "A shimmering string for a live or computing state. `<TextShimmer duration={2}>Ranking…</TextShimmer>`." },
  { path: "@/components/ui/motion-primitives/progressive-blur", names: ["ProgressiveBlur"], doc: "A blur that fades over an edge, e.g. under a scrolling list: `<ProgressiveBlur className=\"pointer-events-none absolute bottom-0 h-16 w-full\" direction=\"bottom\" blurIntensity={1} />`." },

  // Cult UI and others
  { path: "@/components/ui/rolling-number", names: ["RollingNumber"], doc: "A number that rolls to its new value. `<RollingNumber value={n} format={(v) => …} />`. Great for totals and scores that change with input." },
  { path: "@/components/ui/text-animate", names: ["TextAnimate"], doc: "Animated heading text. `<TextAnimate text=\"…\" type=\"calmInUp\" />` (fadeIn | fadeInUp | popIn | shiftInUp | rollIn | whipIn | whipInUp | calmInUp)." },
  { path: "@/components/ui/gradient-heading", names: ["GradientHeading"], doc: "A heading with a soft gradient fill. `<GradientHeading size=\"lg\" variant=\"default\">…</GradientHeading>` (size xxs | xs | sm | md | lg | xl | xxl)." },
  { path: "@/components/ui/border-beam-card", names: ["BorderBeamCard", "BorderBeamCardHeader", "BorderBeamCardTitle", "BorderBeamCardDescription", "BorderBeamCardAction", "BorderBeamCardContent", "BorderBeamCardFooter"], doc: "A card with a light beam running round its border. Use once, for the single most important thing (the recommendation)." },
  { path: "@/components/ui/texture-card", names: ["TextureCard", "TextureCardHeader", "TextureCardTitle", "TextureCardDescription", "TextureCardContent", "TextureCardFooter", "TextureSeparator"], doc: "A tactile, layered card." },
  { path: "@/components/ui/expandable", names: ["Expandable", "ExpandableCard", "ExpandableTrigger", "ExpandableContent", "ExpandableCardHeader", "ExpandableCardContent", "ExpandableCardFooter"], doc: "A card that grows to reveal more. `<Expandable expandDirection=\"vertical\" expandBehavior=\"push\">{({ isExpanded }) => <ExpandableTrigger><ExpandableCard collapsedSize={{ width: 320, height: 160 }} expandedSize={{ width: 320, height: 380 }}><ExpandableCardHeader>…</ExpandableCardHeader><ExpandableCardContent><ExpandableContent preset=\"blur-md\">…</ExpandableContent></ExpandableCardContent></ExpandableCard></ExpandableTrigger>}</Expandable>`." },
  { path: "@/components/ui/direction-aware-tabs", names: ["DirectionAwareTabs"], doc: "Tabs whose content slides in the direction you move. `<DirectionAwareTabs tabs={[{ id: 0, label: \"…\", content: <…/> }]} />`." },
  { path: "@/components/ui/timer", names: ["Timer"], doc: "A running timer pill. `<Timer loading={running} format=\"MM:SS\" />`." },
  { path: "@/components/ui/vote-tally", names: ["VoteTallyRoot", "VoteTallyGroup", "VoteTallyItem", "VoteTallyTrigger", "VoteTallyCount", "VoteTallyTitle", "VoteTallyDescription"], doc: "Upvote list that re-sorts as votes change. `<VoteTallyRoot defaultValue={{ a: 0 }}><VoteTallyGroup sortBy=\"votes-desc\"><VoteTallyItem value=\"a\"><VoteTallyTrigger /><VoteTallyCount /><VoteTallyTitle>…</VoteTallyTitle><VoteTallyDescription>…</VoteTallyDescription></VoteTallyItem></VoteTallyGroup></VoteTallyRoot>`." },
  { path: "@/components/ui/choice-poll", names: ["ChoicePollRoot", "ChoicePollHeader", "ChoicePollTitle", "ChoicePollDescription", "ChoicePollOptions", "ChoicePollOption", "ChoicePollIndicator", "ChoicePollLabel", "ChoicePollProgress", "ChoicePollPercentage", "ChoicePollFooter"], doc: "A poll or single-answer question with animated results. `<ChoicePollRoot showResults={answered} votes={{ a: 3 }} onValueChange={…}><ChoicePollHeader><ChoicePollTitle>…</ChoicePollTitle></ChoicePollHeader><ChoicePollOptions><ChoicePollOption value=\"a\"><ChoicePollIndicator /><ChoicePollLabel>…</ChoicePollLabel><ChoicePollPercentage /><ChoicePollProgress /></ChoicePollOption></ChoicePollOptions></ChoicePollRoot>`. Good for quizzes." },
  { path: "@/components/ui/shift-card", names: ["ShiftCard"], doc: "A card whose content shifts on hover to reveal more: `<ShiftCard topContent={…} middleContent={…} topAnimateContent={…} bottomContent={…} />`." },
  { path: "@/components/ui/analytics-chart", names: ["AnalyticsLineChart"], doc: "A polished line chart with a hover tooltip. `<AnalyticsLineChart data={[{ date: \"2026-01\", label: \"Jan\", value: 12 }]} valueLabel=\"…\" height={240} />`." },

  // Beautiful UI (Halo)
  { path: "@/components/ui/halo-segmented", names: ["HaloSegmented"], doc: "A compact flat segmented control. `<HaloSegmented items={[{ value, label }]} value onValueChange />`. Use for switching views or modes." },
  { path: "@/components/ui/halo-tabs", names: ["HaloTabs", "HaloTabsList", "HaloTabsTrigger", "HaloTabsIndicator", "HaloTabsContent"], doc: "Tabs with a gliding indicator: `<HaloTabs defaultValue=\"a\"><HaloTabsList><HaloTabsTrigger value=\"a\">…</HaloTabsTrigger><HaloTabsIndicator /></HaloTabsList><HaloTabsContent value=\"a\">…</HaloTabsContent></HaloTabs>`." },
  { path: "@/components/ui/halo-progress", names: ["HaloProgress"], doc: "A progress bar with a label and value: `<HaloProgress value={60} label=\"…\" showValue />`." },

  // Kokonut UI
  { path: "@/components/kokonutui/liquid-gauge", names: [], defaultName: "LiquidGauge", doc: "A liquid-filled gauge. `<LiquidGauge value={n} total={max} unit=\"…\" label=\"…\" readOnly />`. Only for actual liquid volumes. For time or money use a horizontal Slider." },
  { path: "@/components/kokonutui/spending-ring", names: [], defaultName: "SpendingRing", doc: "A ring chart of parts of a total with a legend. `<SpendingRing title=\"…\" currency=\"₹\" categories={[{ name, amount, stroke: \"stroke-chart-1\", dot: \"bg-chart-1\" }]} />`. For budgets." },
  { path: "@/components/kokonutui/card-flip", names: [], defaultName: "CardFlip", doc: "A card that flips between front and back. `<CardFlip front={…} back={…} />`. Flashcards, reveal-the-answer." },
  { path: "@/components/kokonutui/smooth-tab", names: [], defaultName: "SmoothTab", doc: "Tabs where content swipes between panels. `<SmoothTab items={[{ id, title, icon: LucideIcon, content: <…/> }]} defaultTabId=\"…\" />`." },
  { path: "@/components/kokonutui/split-flap-text", names: [], defaultName: "SplitFlapText", doc: "A departures-board split-flap display. `<SplitFlapText text=\"GOA\" />` or `words={[…]}` to cycle. Short uppercase words only." },
  { path: "@/components/kokonutui/wheel-picker", names: [], defaultName: "WheelPicker", doc: "An iOS-style wheel picker. `<WheelPicker columns={[{ id, label, options: [{ value, label }] }]} value onValueChange />`." },
  { path: "@/components/kokonutui/liquid-slider", names: [], defaultName: "LiquidSlider", doc: "For measuring actual liquids only, such as water intake. `<LiquidSlider value onValueChange min max step unit label />`. Use Slider for time, budgets, weights and all other numeric input." },
  { path: "@/components/kokonutui/hold-button", names: [], defaultName: "HoldButton", doc: "Press and hold to confirm. `<HoldButton holdDuration={1200} onHoldComplete={…}>Reset</HoldButton>`." },
  { path: "@/components/kokonutui/marker-text", names: ["Mark", "MarkerText"], doc: "Hand-drawn marks on words. `<MarkerText show><span>Pick <Mark type=\"highlight\">this one</Mark></span></MarkerText>` (highlight | underline | circle | box | strike)." },

  // Origami
  {
    path: "origami",
    names: ["useApp", "AppVisual", "CompareBars", "WeekStrip", "StudyPlan", "Fact", "Source", "num", "text", "has", "useSaved", "openSource"],
    doc: [
      "<CompareBars items={filteredItems} field='price' /> compares verified numeric facts by item ID with a metric picker and clickable values. Both props optional. Omit field or use an actual numeric field key. Returns nothing without two comparable values.",
      "For edits to an existing StudyPlan preserve its days (each task is [itemId, suggested action, minutes]), value (day, checked task IDs, pace percentage), onChange and visual. Task IDs are day:index:itemId with one-based days and zero-based indexes.",
      "<WeekStrip start={1} selected={day} onSelect={setDay} completed={[1,2]} /> renders seven equal day buttons. Use start={8} for Week 2. Day numbers are one-based.",
      "<AppVisual className='h-32' /> shows clickable source photos or a decorative paper illustration for the topic. It returns nothing for an unmatched topic without photos.",
      "The data and its sources. Always import from here; never type a fact into the code.",
      "`const { idea, fields, items } = useApp()`: `items` is `{ id, name, image, site, facts }[]`, `fields` is `{ key, label, kind, unit, better }[]`.",
      "`<Fact item={item} field=\"price\" />` shows a value as its page words it; clicking it opens the page at that line. Use it for every value a person reads.",
      "`num(item, \"price\")` is the value as a number (null if missing or not a number): use it for sorting, scoring, totals and charts. `text(item, key)` is the words; `has(item, key)` says whether the page gives it.",
      "`<Source item={item} />` is a small chip naming the page an item came from.",
      "`const [x, setX] = useSaved(\"key\", initial)` is useState that is kept with the app (picks, checked items, weights, notes).",
    ].join(" "),
  },
];

export const ALLOWED: Record<string, { names: Set<string> | "any"; defaultName?: string }> = Object.fromEntries(
  CATALOG.map((e) => [e.path, { names: e.names.includes("*") ? "any" : new Set(e.names), defaultName: e.defaultName }]),
);

/** The catalog as the model reads it. */
export function catalogText(): string {
  // Each module as the exact import line to write, so default and named exports can't be confused.
  return CATALOG.map((e) => {
    const named = e.names.includes("*") ? "{ …any icon }" : e.names.length ? `{ ${e.names.join(", ")} }` : "";
    const what = [e.defaultName ?? "", named].filter(Boolean).join(", ");
    return `- import ${what} from "${e.path}": ${e.doc}`;
  }).join("\n");
}
