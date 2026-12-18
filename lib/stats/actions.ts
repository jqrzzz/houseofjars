/** Fixed categories shared with Shadow. Free text, dates and addresses never cross this boundary. */
export const bookingLinks = ["whatsapp", "email", "booking", "agoda"] as const;
export const destinations = [
  "vang-vieng", "luang-prabang", "pakse", "konglor", "thakhek", "4000-islands", "hanoi", "hue", "da-nang",
  "vinh", "phnom-penh", "siem-reap", "phonsavan", "nong-khai", "udon-thani", "kunming", "bangkok", "other",
] as const;

/** On the trip form, reduce a typed place to one known route before it reaches the click counter. */
export function tripDestination(where: string) {
  const place = where.trim().toLowerCase().replaceAll("đ", "d").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/4[,\s]?000/, "4000").replace(/[^a-z0-9]+/g, "-");
  if (!place) return undefined;
  if (/^(si-phan-don|don-det|don-khon)(-|$)/.test(place)) return "4000-islands";
  return destinations.find((slug) => place === slug || place.startsWith(slug + "-")) ?? "other";
}

const topics = {
  transport: /airport|wattay|station|train|bus\b|taxi|tuk|transfer|pickup|tour|minivan|ticket|transport|bike|scooter/,
  food: /breakfast|caf[eé]|coffee|drink|food|meal|eggs?|diet|allerg|vegan|menu|kitchen|gluten/,
  arrival: /check[ -]?(in|out)|arriv|late|door|reception|address|location|luggage|baggage/,
  policies: /polic|cancel|refund|rules?|quiet|smok|passport|age limit|curfew|pets?\b|children/,
  booking: /book|reserv|pay|card|cash|price|cost|deposit|rate\b|charge|availability/,
  facilities: /bunk|dorm|room|pod|bed|locker|bath|shower|laundry|towel|wi[ -]?fi|air[ -]?con|pool|parking|desk|gym/,
} as const;

export type Topic = keyof typeof topics | "other";

/** Called server-side only for a factual gap. Never return any part of the question. */
export function unansweredTopic(question: string): Topic {
  const words = question.toLowerCase();
  for (const key of Object.keys(topics) as (keyof typeof topics)[]) {
    if (topics[key].test(words)) return key;
  }
  return "other";
}
