import { faqFor } from "@/content/faq";
import { formatAddress, identity } from "@/content/identity";
import { inlineToTextWithUrls } from "@/content/inline";
import { policies } from "@/content/stay";

// Use the same public FAQ that supplies Shadow Check-in's guest facts.
// Only return house-written text, never a guest's input or staff notes.
const topics: [string, RegExp][] = [
  ["airport", /airport|wattay|\bvte\b/],
  ["reception", /reception|front desk|\bjuu\b|night (guard|staff)|late (arrival|check|entry)|midnight|after (?:9 ?pm|21)|(?:arriv|check).*?(?:10|11|12) ?pm|(?:check in|arriv\w*).*(late|after|midnight|night)|24\s*(?:h|\/)/],
  ["late-at-night", /come back|return late|locked|curfew/],
  ["check-in-times", /check ?(?:in|out)/],
  ["breakfast", /breakfast/],
  ["quiet", /quiet|party|noise|noisy|smok/],
  ["luggage", /luggage|bags?|baggage/],
  ["deposit", /deposit|towel|padlock/],
  ["laundry", /laundry|wash.*clothes/],
  ["bathrooms", /shower|bathroom|toilet/],
  ["comfort", /wi ?fi|air con|\bac\b/],
  ["cancel", /cancel|refund/],
  ["passport", /passport/],
  ["shoes", /shoe/],
  ["train-tickets", /train/],
  ["book-for-me", /bus tickets?|tours?\b/],
  ["shadow", /who (?:is shadow|are you)/],
  ["nearby", /nearby|mekong|night market/],
  ["how-to-book", /\bbook\b|availability|available|free beds?|reservation/],
  ["dorms", /dorm|how many|capacity|number of|\d+ (?:pods|beds)|pods per|beds per/],
  ["beds", /pod|bed/],
];

export function houseAnswer(question: string, site: string, online: boolean): string {
  const q = question.toLowerCase().replace(/[-‑–]/g, " ");
  const entries = faqFor(online).flatMap((group) => group.entries);
  const exact = entries.find((entry) => entry.question.toLowerCase() === q);
  const answer = (id: string) => inlineToTextWithUrls(entries.find((entry) => entry.id === id)!.answer, site);
  if (exact) return answer(exact.id);

  const rate = /price|\brates?\b|cost|how much|per night|a night|usd|dollar|\$\d/.test(q)
    && (!/airport|taxi|transfer|deposit|towel|laundry|train|bus|tour|breakfast|coffee|food|café|menu|bike/.test(q)
      || /(?:price|rate|cost|how much).*?(?:bed|pod|dorm)|(?:bed|pod|dorm).*?(?:price|rate|cost)/.test(q));
  const replies: string[] = [];
  if (rate) replies.push(policies.nightlyRate.value);
  if (/airport|wattay/.test(q) && /cost|price|how much|fare/.test(q)) replies.push("Please ask the team for the airport transfer price.");
  if (/address|located|where are you/.test(q)) replies.push(formatAddress());
  for (const [id, pattern] of topics) {
    if (!pattern.test(q)) continue;
    if (id === "check-in-times" && replies.includes(answer("reception")) && !/check ?out/.test(q)) continue;
    if (id === "beds" && replies.length) continue;
    if (id === "dorms" && rate && !/how many|capacity|number of|per (floor|dorm)/.test(q)) continue;
    if (id === "dorms" && !/dorm|pods?|beds?|capacity/.test(q)) continue;
    replies.push(answer(id));
  }
  if (replies.length) return replies.join("\n\n");
  if (/^(hi|hello|hey|sabaidee)\b/.test(q)) return "Sabaidee! Ask me about our pods, rates, breakfast or getting here.";
  return `I don’t have a confirmed answer for that. Please ask the team on WhatsApp at ${identity.contact.phone.value.display} or email ${identity.contact.email.value}. I can still help with check-in, rates and directions.`;
}
