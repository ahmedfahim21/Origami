/**
 * Apps worth offering from the tabs someone already has open, worked out from
 * their addresses and titles alone: no page is read and no model is asked until
 * they pick one.
 */

export type Archetype = "products" | "papers" | "jobs" | "travel" | "docs" | "property" | "recipes";

const KINDS: { type: Archetype; host?: RegExp; path?: RegExp; title?: RegExp }[] = [
  { type: "papers", host: /(^|\.)(arxiv\.org|semanticscholar\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|openreview\.net|biorxiv\.org|medrxiv\.org|ssrn\.com|sciencedirect\.com|dl\.acm\.org|ieeexplore\.ieee\.org|scholar\.google\.com|jstor\.org)$/, path: /\/(doi|abs|pdf|article|articles)\//, title: /\b(a study|we propose|meta-analysis|randomi[sz]ed)\b/i },
  { type: "jobs", host: /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|naukri\.com|indeed\.com|wellfound\.com|myworkdayjobs\.com|instahyre\.com|glassdoor\.[a-z.]+)$/, path: /\/(jobs?|careers?|positions?|openings?)(\/|$)/, title: /\b(hiring|job|careers?|engineer|manager|developer|designer|analyst)\b.*\b(at|-|–|\|)\b/i },
  { type: "property", host: /(^|\.)(zillow\.com|redfin\.com|realtor\.com|rightmove\.co\.uk|zoopla\.co\.uk|99acres\.com|magicbricks\.com|housing\.com|nobroker\.in|squareyards\.com|commonfloor\.com|trulia\.com)$/, title: /\b(\d\s?bhk|for rent|for sale|apartment|flat|villa|sq\.? ?ft)\b/i },
  { type: "recipes", host: /(^|\.)(allrecipes\.com|seriouseats\.com|bbcgoodfood\.com|epicurious\.com|food52\.com|cooking\.nytimes\.com|tasty\.co|hebbarskitchen\.com|indianhealthyrecipes\.com|budgetbytes\.com)$/, path: /\/recipes?\//, title: /\brecipe\b/i },
  { type: "travel", host: /(^|\.)(tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|lonelyplanet\.com|expedia\.[a-z.]+|agoda\.com|wikivoyage\.org|japan-guide\.com|makemytrip\.com|timeout\.com|atlasobscura\.com)$/, title: /\b(things to do|itinerary|travel guide|places to visit|day trip|where to stay)\b/i },
  { type: "docs", host: /^(docs|developer|developers|devdocs)\.|(^|\.)(readthedocs\.io|developer\.mozilla\.org)$/, path: /\/(docs|api|reference|guide)(\/|$)/ },
  { type: "products", host: /(^|\.)(amazon\.[a-z.]+|flipkart\.com|bestbuy\.com|croma\.com|reliancedigital\.in|gsmarena\.com|rtings\.com|newegg\.com|walmart\.com|target\.com|myntra\.com|nykaa\.com|apple\.com|samsung\.com)$/, path: /\/(dp|gp\/product|product|products|p|buy|shop)\//, title: /\b(buy|price|review|specs?|vs\.?)\b/i },
];

/** What kind of page this is, if it's one Origami makes apps from. */
export function archetypeOf(url: string, title: string): Archetype | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // Not a web address (a chrome:// page, say): nothing to offer.
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, "");
  // The site says most; the path and title only count where the site alone doesn't.
  for (const k of KINDS) if (k.host?.test(host)) return k.type;
  for (const k of KINDS) if (k.path?.test(parsed.pathname) && (k.title === undefined || k.title.test(title))) return k.type;
  for (const k of KINDS) if (k.title?.test(title) && k.type !== "docs") return k.type;
  return null;
}

const OFFERS: Record<Archetype, { title: (n: number) => string; goal: string }> = {
  products: { title: (n) => `Compare these ${n} products`, goal: "Compare these side by side and help me choose, with my limits like budget" },
  papers: { title: (n) => `An evidence matrix from ${n} papers`, goal: "Compare what these papers claim, their methods, sample sizes and how they relate" },
  jobs: { title: (n) => `Compare ${n} job openings`, goal: "Compare these jobs and help me track where I am with each" },
  travel: { title: (n) => `Plan a trip from ${n} pages`, goal: "Plan an itinerary from these, with a map" },
  docs: { title: (n) => `A quick reference from ${n} docs pages`, goal: "Make an interactive reference of the key concepts and how they relate, with a quiz" },
  property: { title: (n) => `Weigh up ${n} properties`, goal: "Compare these properties on price, size and location, with my limits" },
  recipes: { title: (n) => `A meal plan from ${n} recipes`, goal: "Make a meal plan with the ingredients and steps for each recipe" },
};

export interface Offer {
  type: Archetype;
  title: string;
  goal: string;
  tabIds: number[];
}

/** Groups of 2 or more open tabs of one kind, biggest first, at most 3, each with an app to offer. */
export function offersFor(tabs: { id: number; url: string; title: string }[], max = 12): Offer[] {
  const groups = new Map<Archetype, number[]>();
  for (const t of tabs) {
    const type = archetypeOf(t.url, t.title);
    if (type) groups.set(type, [...(groups.get(type) ?? []), t.id]);
  }
  return [...groups]
    .filter(([, ids]) => ids.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 3)
    .map(([type, ids]) => {
      const tabIds = ids.slice(0, max);
      return { type, title: OFFERS[type].title(tabIds.length), goal: OFFERS[type].goal, tabIds };
    });
}
