/** Short enough to tap on a phone. Each question also works with the house FAQ if AI is busy. */
const price = "How much is a bed?";
const late = "Can I check in after 21:00?";
const lower = "Can I request a lower bunk?";
const quiet = "When do quiet hours start?";
const food = "Is breakfast included?";
const arriving = "How do I get here from the airport?";
const departing = "Can you help me get to the airport?";
const pay = "How can I pay?";
const deposit = "Is there a deposit?";
const station = "How do I get here from the train station?";
const train = "Where can I buy train tickets?";
const nearby = "What’s nearby?";
const van = "Is there a minivan to Vang Vieng?";
const stay = ["Is it good for solo travellers?", price, food, late];

const examples: Record<string, string[]> = {
  "/book": [late, pay, deposit, lower],
  "/arrival": [late, "What if the door is locked?", station, "Can I leave my bags?"],
  "/the-house": [lower, "How many pods are in each dorm?", "Are there lockers?", quiet],
  "/house-rules": [quiet, "Where do I leave my shoes?", "What if I come back late at night?", deposit],
  "/trips": [van, train, "Which bus routes can I ask about?", station],
  "/menu": ["Can I have breakfast without eggs?", "When is breakfast?", "Can I pay by card at the café?"],
  "/vientiane": [arriving, departing, station, nearby],
  "/guides/from-wattay-airport": [arriving, late, departing],
  "/guides/laos-china-railway-tickets": [train, station, van],
  "/guides/quiet-hostel-vientiane": [quiet, lower, "What are the dorms like?"],
  "/guides/money-in-vientiane": [pay, deposit, price],
  "/guides/lao-digital-immigration-form": ["Do I need an immigration form?", "Do I need my passport?", late],
  "/faq": [price, late, food, "What time is check-out?"],
};

export function starterQuestions(path: string) {
  return examples[path] ?? (path.startsWith("/guides") ? [nearby, van, departing] : stay);
}
