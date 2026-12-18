export interface OpenQuestion {
  /** What the house should tell us. */
  readonly ask: string;
  /** How a guest might ask about it; Shadow says it doesn't know. Null if guests wouldn't ask. */
  readonly guestTopic: string | null;
}

/**
 * Things the site deliberately leaves out until the house tells us.
 * `npm run content:check` prints these alongside unconfirmed facts.
 */
export const openQuestions: readonly OpenQuestion[] = [
  {
    ask: "Map coordinates of the front door, and the house's Google Maps link (they add a map pin and a map link to the structured data search engines read).",
    guestTopic: "the exact map pin",
  },
  {
    ask: "Typical fare and journey time from the hostel to Wattay Airport.",
    guestTopic: "the fare to the airport from the hostel and how long the ride takes",
  },
  {
    ask: "Other places guests often walk to from the house, with walking times (for the guide to what is nearby).",
    guestTopic: "walking times to places the website doesn't list",
  },
  { ask: "Is luggage storage free and how long can bags stay?", guestTopic: "luggage storage fees and time limits" },
  { ask: "Can guests get breakfast to go before 08:00?", guestTopic: "breakfast before 08:00 or to go" },
  { ask: "Late check-out: possible or not, and on what terms.", guestTopic: "late check-out" },
  {
    ask: "Photos of the bathrooms and showers, the café and breakfast, and the outside in daylight (the dorms, pods, stairs and front of the house have photos; drawings stand in for the rest).",
    guestTopic: null,
  },
  {
    ask: "2nd floor: photos of Dorm J, its landing and the men's bathroom. The house drawing on /the-house (from lib/house) copies the 1st floor for it and says so; the photos would confirm it.",
    guestTopic: "what the 2nd floor looks like (it is drawn as a copy of the 1st floor)",
  },
  {
    ask: "Where the team likes to eat nearby: a few local places, what to order there, roughly what it costs and when they are open (for Shadow and a food guide).",
    guestTopic: "local places to eat that the team recommends",
  },
  {
    ask: "The night market: which days and hours, and whether guests mean the riverside night market or a food market next door.",
    guestTopic: "the night market's days and hours",
  },
  {
    ask: "The nearest BRT bus stop to the house, the fare, and whether the airport shuttle bus still runs (the guides leave them out until checked).",
    guestTopic: "the nearest BRT stop, bus fares and the airport shuttle bus",
  },
  {
    ask: "How to get from the house to the Laos–China Railway station and to the Friendship Bridge, and roughly what each ride costs.",
    guestTopic: "what a ride to the railway station or the Friendship Bridge costs",
  },
  {
    ask: "Today's entry fees and opening hours at Wat Si Saket, Haw Phra Kaew, Patuxai, Pha That Luang, COPE and the Lao National Museum (sources online disagree, so the guides leave them out).",
    guestTopic: "entry fees and opening hours of the temples and museums",
  },
  {
    ask: "Where guests can buy a SIM card, change money and find a cash machine near the house.",
    guestTopic: "SIM cards, changing money and cash machines nearby",
  },
  {
    ask: "Which bicycle or scooter shops nearby do you recommend, and on what terms?",
    guestTopic: "recommended bicycle and scooter shops and their terms",
  },
  // The menu cards give hours, not days (content/menu.ts, content/stay.ts).
  {
    ask: "Is the café open every day at its menu hours (coffee and tea 08:00–19:00, breakfast 08:00–10:30), holidays included?",
    guestTopic: "whether the café is open every day, holidays included",
  },
  // The breakfast card's "Change your coffee or tea" names "Americano iced" and no other iced drink.
  {
    ask: "When a staying guest changes the breakfast drink to a cappuccino, latte, mocha or chocolate (18,000), does that price cover the iced drink too? The breakfast menu names the iced Americano but not the others.",
    // Not "the breakfast": the content audit reads those words as the guests' praise in content/reviews.ts.
    guestTopic: "whether an iced cappuccino, latte, mocha or chocolate can replace a staying guest's breakfast drink, and what it adds",
  },
  {
    ask: "Before launch: the home page quotes three Agoda reviews the owner picked (Jie, Satoshi, Joyce; content/reviews.ts, consent \"owner\"). Ask those guests, or swap in quotes guests have agreed to share (consent \"guest\").",
    guestTopic: null,
  },
  { ask: "A link to the Hostelz ranking page.", guestTopic: null },
  { ask: "The real story behind the name House of Jars (identity.nameStory).", guestTopic: null },
];
