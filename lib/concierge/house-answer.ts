import { faqFor } from "@/content/faq";
import { formatAddress, identity } from "@/content/identity";
import { inlineToTextWithUrls } from "@/content/inline";
import { policies } from "@/content/stay";

// Use the same public FAQ that supplies Shadow Check-in's guest facts.
// Only return house-written text, never a guest's input or staff notes.
const topics: [string, RegExp][] = [
  ["reception", /reception|front desk|\bjuu\b|night (guard|staff)|late (arrival|check|entry)|midnight|after (?:9 ?pm|21)|(?:arriv|check).*?(?:10|11|12) ?pm|(?:check in|arriv\w*).*(late|after|midnight|night)|24\s*(?:h|\/)/],
  ["late-at-night", /come back|return late|locked|curfew/],
  ["check-in-times", /check ?(?:in|out)|early (?:departure|arrival)|leav(?:e|ing) (?:at|early|before)/],
  ["breakfast", /breakfast|\beggs?\b|baguette|espresso|americano|lipton|café|coffee/],
  ["quiet", /quiet|party|noise|noisy|smok/],
  ["luggage", /luggage|bags?|baggage/],
  ["deposit", /deposit|towel|padlock/],
  ["laundry", /laundry|wash.*clothes/],
  ["bathrooms", /shower|bathroom|toilet|soap|shampoo/],
  ["water", /drinking water|refill|water (?:bottle|dispenser)|free water|drink water/],
  ["comfort", /wi ?fi|air con|\bac\b|blanket|chilly/],
  ["cancel", /cancel|refund/],
  ["ldif", /immigration form|ldif/],
  ["passport", /passport/],
  ["shoes", /shoe/],
  ["station", /from (?:the )?(?:vientiane )?(?:train |railway )?station|station to (?:the |your )?(?:hostel|house)|bus (?:no\.? )?28\b/],
  ["bicycles", /bicycle|rent (?:a )?bike/],
  ["train-tickets", /train|railway|rail tickets?|lcr ticket/],
  ["bus-routes", /vang vieng|bus routes?|pakse|konglor|thakhek|4[ ,]?000 islands|hanoi|\bhue\b|da ?nang|\bvinh\b|phnom penh|siem reap/],
  ["book-for-me", /bus tickets?|minivan|tours?\b/],
  ["shadow", /who (?:is shadow|are you)/],
  ["nearby", /nearby|mekong|night market/],
  ["how-to-book", /\bbook\b|availability|available|free beds?|reservation|unpaid|hold my/],
  ["dorms", /dorm|how many|capacity|number of|\d+ (?:pods|beds)|pods per|beds per/],
  ["beds", /pod|bed|locker|(?:lower|bottom) bunk/],
];

export function houseAnswer(question: string, site: string, online: boolean): string {
  const q = question.toLowerCase().replace(/[-‑–]/g, " ");
  const entries = faqFor(online).flatMap((group) => group.entries);
  const exact = entries.find((entry) => entry.question.toLowerCase() === q);
  const fullAnswer = (id: string) => inlineToTextWithUrls(entries.find((entry) => entry.id === id)!.answer, site);
  if (exact) return fullAnswer(exact.id);
  // The guest's question can have the opposite polarity to our FAQ.
  // "No." answers "Is it a party hostel?" but not "Is it quiet?"
  const answer = (id: string) => fullAnswer(id).replace(/^(?:Yes|No)\.\s+/, "");

  const airport = /airport|wattay|\bvte\b/.test(q);
  const transport = airport || /taxi|transfer|train|railway|rail tickets?|station|\bbus\b|minivan|tour|bike|bicycle/.test(q);
  const otherCharge = transport || /deposit|towel|laundry|breakfast|coffee|food|caf[eé]|menu|luggage|storage|water|soap|shampoo/.test(q);
  if (/booking\.com.*(?:declin|card|visa|mastercard)|(?:declin|card|visa|mastercard).*booking\.com/.test(q)) return answer("booking-card");
  const payment = !otherCharge && /\b(?:alipay|cash|pay|payment|cards?|baht|thb|kip|lak|cny|yuan)\b|支付宝/.test(q);

  const rate = /price|\brates?\b|cost|how much|per night|a night|usd|dollar|\$\d/.test(q)
    && (!otherCharge
      || /(?:price|rate|cost|how much).*?(?:bed|pod|dorm)|(?:bed|pod|dorm).*?(?:price|rate|cost)/.test(q));
  const replies: string[] = [];
  if (payment) replies.push(answer("payment"));
  else if (rate) replies.push(policies.nightlyRate.value);
  if (airport) {
    const leaving = /(?:to|for|back to) (?:the )?(?:wattay|airport|vte)|(?:from|leave|leaving) (?:the |your )?(?:hostel|house)|drop off|departure/.test(q);
    const arriving = /from (?:the )?(?:wattay|airport|vte)|pick (?:me |us )?up|pickup|land(?:ing)? at/.test(q);
    if (arriving || !leaving || /distance|how far/.test(q)) replies.push(answer("airport"));
    if (leaving || (!arriving && !/distance|how far/.test(q))) replies.push(answer("to-airport"));
  }
  if (/address|located|where are you/.test(q)) replies.push(formatAddress());
  for (const [id, pattern] of topics) {
    if (!pattern.test(q)) continue;
    if (id === "reception" && transport && !/open|close|hour|late|night|check ?in|juu/.test(q)) continue;
    if (id === "how-to-book" && payment && /unpaid|hold|held/.test(q)) {
      replies.push(policies.unpaidHold.value);
      continue;
    }
    if (id === "bus-routes" && /train|railway/.test(q) && !/bus|minivan/.test(q)) continue;
    if (id === "book-for-me" && replies.includes(answer("bus-routes"))) continue;
    if (id === "train-tickets" && replies.includes(answer("station"))) continue;
    if (id === "cancel" && /deposit|towel|padlock/.test(q) && !/cancel/.test(q)) continue;
    if (id === "how-to-book" && transport && !/bed|pod|dorm/.test(q)) continue;
    if (id === "check-in-times" && /deposit|padlock|towel/.test(q) && !/check ?in/.test(q)) continue;
    if (id === "check-in-times" && replies.includes(answer("reception")) && !/check ?out/.test(q)) continue;
    if (id === "beds" && replies.length && !/locker|lower|bottom/.test(q)) continue;
    if (id === "dorms" && rate && !/how many|capacity|number of|per (floor|dorm)/.test(q)) continue;
    if (id === "dorms" && !/dorm|pods?|beds?|capacity/.test(q)) continue;
    replies.push(answer(id));
  }
  if (replies.length) return replies.join("\n\n");
  if (/\bsolo\b|travell?ing alone/.test(q)) return [answer("dorms"), answer("quiet")].join("\n\n");
  if (/^(hi|hello|hey|sabaidee)\b/.test(q)) return "Sabaidee! Ask me about our pods, rates, breakfast or getting here.";
  return unknownAnswer;
}

export const unknownAnswer = `I don’t have a confirmed answer for that. Please ask the team on WhatsApp at ${identity.contact.phone.value.display} or email ${identity.contact.email.value}. I can still help with check-in, rates and directions.`;
