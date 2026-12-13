import type { Idea } from "@origami/core";

// Bundled illustrations only. Never use a specific city's skyline for an unrelated destination.
export function artFor(idea: Pick<Idea, "kind" | "title" | "item" | "pitch">): string | null {
  return artwork([idea.title, idea.item].join(" ").toLowerCase()) ?? artwork(idea.pitch.toLowerCase()) ??
    (idea.kind === "learn" ? "/art/study.webp" : null);
}

function artwork(topic: string): string | null {
  if (/\b(cricket|ipl|ranji|t20|odi)\b/.test(topic)) return "/art/cricket.webp";
  if (/\b(flats?|apartments?|housing|house hunting|bhk|\d+bhk|real estate|home loans?)\b/.test(topic)) return "/art/housing.webp";
  if (/\b(cars?|hatchbacks?|sedans?|suvs?|evs?|test drives?)\b/.test(topic)) return "/art/car.webp";
  if (/\b(gardens?|gardening|houseplants?|plant care|balcony plants|watering)\b/.test(topic)) return "/art/garden.webp";
  if (/\b(weddings?|shaadi|sangeet|mehendi)\b/.test(topic)) return "/art/wedding.webp";
  if (/\b(movies?|films?|cinema|bollywood|tollywood)\b/.test(topic)) return "/art/cinema.webp";
  if (/\b(astronomy|stargazing|telescopes?|solar system|planets?)\b/.test(topic)) return "/art/astronomy.webp";
  if (/\b(cameras?|photography|dslr|mirrorless)\b/.test(topic)) return "/art/camera.webp";
  if (/\b(colleges?|universit(y|ies)|campus|iit|nit|bits pilani|admissions?)\b/.test(topic)) return "/art/campus.webp";
  if (/\b(kannada|bazaar|vegetable market)\b/.test(topic)) return "/art/market.webp";
  if (/\b(recipes?|meals?|cooking|dinner|lunch|breakfast|food|thali)\b/.test(topic)) return "/art/food.webp";
  if (/\b(jaipur|hawa mahal|amer fort)\b/.test(topic)) return "/art/jaipur.webp";
  if (/\b(fitness|workouts?|gym|exercise|marathon|running|5k|10k|strength training|cycling)\b/.test(topic)) return "/art/fitness.webp";
  if (/\b(music|songs?|playlists?|albums?|concerts?|guitar|piano)\b/.test(topic)) return "/art/music.webp";
  if (/\b(follow[- ]?ups?|emails?|meetings?|action items|inbox|standup|project tasks|deadlines?)\b/.test(topic)) return "/art/work.webp";
  if (/\b(invoices?|receipts?|reimbursements?|expenses?|spending|savings|payments?|bills?|budgeting|split costs)\b/.test(topic)) return "/art/budget.webp";
  if (/\b(bengaluru|bangalore)\b/.test(topic)) return "/art/bengaluru.webp";
  if (/\b(laptops?|iphones?|galaxy s\d+|phones?|headphones?|gadgets?|computers?|tablets?|smartphones?)\b/.test(topic)) return "/art/technology.webp";
  if (/\b(travel|trip|itinerary|trains?|flights?|packing|holiday|vacation)\b/.test(topic)) return "/art/travel.webp";
  if (/\b(study|interview|revision|exams?|jee|neet|upsc|quiz|practice|flashcards?)\b/.test(topic)) return "/art/study.webp";
  return null;
}
