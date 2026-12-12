import type { Idea } from "@origami/core";

// Bundled illustrations only. Never use a specific city's skyline for an unrelated destination.
export function artFor(idea: Pick<Idea, "kind" | "title" | "item" | "pitch">): string | null {
  const topic = [idea.title, idea.item, idea.pitch].join(" ").toLowerCase();
  if (/\b(colleges?|universit(y|ies)|campus|iit|nit|bits pilani|admissions?)\b/.test(topic)) return "/art/campus.webp";
  if (/\b(kannada|bazaar|vegetable market)\b/.test(topic)) return "/art/market.webp";
  if (/\b(recipes?|meals?|cooking|dinner|lunch|breakfast|food|thali)\b/.test(topic)) return "/art/food.webp";
  if (/\b(jaipur|hawa mahal|amer fort)\b/.test(topic)) return "/art/jaipur.webp";
  if (/\b(bengaluru|bangalore)\b/.test(topic)) return "/art/bengaluru.webp";
  if (/\b(laptops?|phones?|headphones?|gadgets?|computers?|tablets?|smartphones?)\b/.test(topic)) return "/art/technology.webp";
  if (/\b(travel|trip|itinerary|trains?|flights?|packing|holiday|vacation)\b/.test(topic)) return "/art/travel.webp";
  if (idea.kind === "learn" || /\b(study|interview|revision|exams?|jee|neet|upsc|quiz|practice|flashcards?)\b/.test(topic)) return "/art/study.webp";
  return null;
}
