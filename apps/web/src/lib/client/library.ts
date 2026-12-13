import type { ApiAppSummary } from "../rows";

function normalize(value: string) {
  return value.normalize("NFKC")
    .toLowerCase().replace(/[-_\s]+/g, " ").trim();
}

// Search only the existing summary. Keep Unicode marks (for example Kannada vowel signs).
export function searchLibrary(apps: ApiAppSummary[], query: string) {
  const phrase = normalize(query);
  const words = phrase.split(" ");
  const built = apps.filter(app => app.built);
  if (!phrase) return built.map(app => ({ app, matches: [], rank: 0 }));
  return built.flatMap(app => {
    const { idea } = app;
    const title = normalize(app.title);
    const fields = idea.fields.map(field => ({
      field, text: normalize([field.label, field.key, field.key.replace(/([a-z])([A-Z])/g, "$1 $2"), field.unit].join(" ")),
    }));
    const about = normalize([title, idea.pitch, idea.item, idea.kind].join(" "));
    const haystack = [about, ...fields.map(f => f.text)].join(" ");
    if (!words.every(word => haystack.includes(word))) return [];
    const matches = fields.filter(({ text }) => words.some(word => text.includes(word)))
      .sort((a, b) => Number(b.text.includes(phrase)) - Number(a.text.includes(phrase)))
      .map(({ field }) => field);
    const rank = title === phrase ? 0 : title.includes(phrase) ? 1 :
      matches.some(field => normalize(field.label) === phrase) ? 2 : matches.length ? 3 : 4;
    return [{ app, matches, rank }];
  }).sort((a, b) => a.rank - b.rank);
}

export function fieldFragment(key: string) {
  return "#field=" + encodeURIComponent(key);
}

// Resolve against the current schema, never against a selector from the URL.
export function fieldFromFragment(idea: ApiAppSummary["idea"], fragment: string) {
  return idea.fields.find(field => fieldFragment(field.key) === fragment);
}
