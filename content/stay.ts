import { fact, type Fact } from "./fact";
import { sources } from "./sources";
import { menu } from "./menu";
import { joinList, orList } from "./text";

const direct = { usd: 9, kip: "205,000 LAK", baht: "300 THB", alipay: "65 CNY" } as const;

export const times = {
  checkIn: fact("14:00", sources.booking, { note: 'Check-in from this time. House rules board: "Check-in: From 2 PM until 9 PM."' }),
  checkInUntil: fact("21:00", sources.signs, { note: 'House rules board: "Check-in: From 2 PM until 9 PM."' }),
  checkOutFrom: fact("08:00", sources.signs, { confirmed: true }),
  checkOut: fact("11:30", sources.booking, {
    note: 'Check-out until this time. The room rate sign and the house rules board: "Check-out: From 8 AM until 11.30 AM."',
  }),
  earlyCheckIn: fact("After 09:00 if your pod is ready", sources.team, { confirmed: true }),
  quietHours: fact("from 22:00", sources.team, { confirmed: true }) as Fact<string> | null,
  frontDoorLocked: fact({ from: "23:30", until: "07:00" }, sources.signs, {
    note: 'House rules board: "Front door is locked from 11.30 PM until 7 AM. If you return late, please knock on the glass door, to wake up the night staff and they will open the door."',
  }),
} as const;

/** What a stay costs beyond the bed, and what happens to a payment (the house rules board). */
export const policies = {
  deposit: fact({ amount: "100,000 kip", covers: "your padlock and towel" }, sources.signs, {
    note: 'House rules board: "Deposit: 100,000 KIP for Padlock and Towel. To be returned at reception at check-out to get refunded."',
  }),
  secondTowel: fact("15,000 kip", sources.signs, { note: 'House rules board: "Pay additional 15,000 KIP for a 2nd towel (not refunded)."' }),
  refunds: fact("No refund once a stay is paid", sources.signs, {
    note: 'House rules board, under Check-in: "If you decide to cancel your stay after payment, you do not get a refund."',
  }),
  nightlyRate: fact(`The direct rate is ${direct.usd} USD per pod per night.`, sources.team, { confirmed: true }),
  directRates: fact(direct, sources.team, { confirmed: true }),
  payment: fact(
    `Card payments have no fee. The cash rates per person per night are ${direct.kip} or ${direct.baht}. Change for baht is given in kip at the daily bank rate. The Alipay rate is ${direct.alipay} per person per night.`,
    sources.team, { confirmed: true },
  ),
  unpaidHold: fact("We hold unpaid direct reservations until 15:00 on your check-in day. If you’ll arrive later, contact reception in advance.", sources.team, { confirmed: true }),
  earlyDeparture: fact(`If you paid a deposit and need to leave before ${times.checkOutFrom.value}, tell reception at check-in or at least a day ahead so we can arrange your refund.`, sources.team, { confirmed: true }),
  directPrice: fact("Breakfast is included and there are no booking-site fees.", sources.team, {
    confirmed: true,
    note: "The house's answer on 4 October 2026: book direct for a lower price.",
  }),
  /** The same, short, for the hero. */
  directPriceShort: fact(`Book direct for US$${direct.usd} per pod per night, breakfast included.`, sources.team, { confirmed: true }),
} as const;

/** What the team does for guests beyond the bed, and what the house leaves to the neighbours. */
export const services = {
  water: fact("Help yourself to free drinking water from the dispenser at the start of the corridor by the café. Glasses are in the cupboard below.", sources.team, { confirmed: true }),
  luggage: fact("You can leave your bags at the ground-floor café before check-in or after check-out.", sources.team, { confirmed: true }),
  laundry: fact(
    {
      summary:
        "The house doesn’t do laundry, but several laundries within a 5-minute walk wash, dry and fold the same day, with detergent and softener included",
      price: "from about 100,000 kip a load",
    },
    sources.team,
    {
      confirmed: true,
      note: 'The team, 4 October 2026: "We don\'t do laundry but within a 5 min walk there are several same day wash and dry options starting at about 100k kip per load. With detergent and softener included plus folding. Prices vary."',
    },
  ),
  bookingHelp: fact("Ask reception about trains, buses, minivans and tours", sources.team, { confirmed: true }),
} as const;

export const building = {
  /** The floors of pod dorms, above the café: written as "Two floors of pod dorms above …". */
  floors: fact(2, sources.booking, {
    note: 'Counts the dorm floors above the café on the ground floor, so three storeys in all. The owner, 6 October 2026: the Ground floor, the 1st floor (Dorm H) and the 2nd floor (the second set of dorms). The house rules board puts the dorms on the "2nd & 3rd floor", counting the ground floor as the 1st.',
  }),
  cafe: fact("A café on the ground floor", sources.booking),
  cafeDrinks: fact("08:00–19:00", sources.signs, {
    note: 'Café menu: "Coffee & Tea is served from 8.00 AM till 7.00 PM." Breakfast menu: guests are welcome to relax or work in the café after breakfast hours.',
  }),
} as const;

export const beds = {
  style: fact(
    "Dorms of pod-style beds: each bed is its own cubicle with a privacy curtain",
    sources.booking,
  ),
  perBed: fact(
    ["Privacy curtain", "Reading light", "Personal power socket", "Numbered locker"] as const,
    sources.team, { confirmed: true },
  ),
  guestPods: fact(13, sources.team, { confirmed: true, note: "One pod per dorm stays empty." }),
  preferences: fact("Prefer a lower bunk? Ask reception when you book. Lower bunks are limited and the team will need to confirm.", sources.team, { confirmed: true }),
  /** Physical inventory for Shadow Check-in. */
  podsPerDorm: fact(14, sources.team, {
    confirmed: true,
    note: "The owner's bed register, 2026-10-05: each dorm has 14 pods.",
  }),
  /**
   * The room types guests can book, by name. Search engines read them from
   * the structured data, so list only rooms that certainly exist.
   */
  roomTypes: fact(["Mixed dorm"] as const, sources.team, { confirmed: true, note: "The house offers mixed dorms only." }),
  /** The bed numbers the house skips, and why: written to follow "There is no pod 4, 13 or 14: …". */
  numbering: fact({ skipped: [4, 13, 14] as const, why: "so no guest is given an unlucky bed" }, sources.team, {
    confirmed: true,
    note: "Told by the owner on 2026-10-05, with the bed register: each dorm has 14 pods, numbered 01 to 17 without 4, 13 or 14, because many guests find those numbers unlucky.",
  }),
} as const;

export const bathrooms = {
  shared: fact(true, sources.booking),
  hotShowers: fact(true, sources.booking),
  toiletries: fact("Soap and shampoo are free in the showers.", sources.team, { confirmed: true }),
  cleaning: fact("Cleaned several times a day", sources.reviews),
} as const;

export const breakfast = {
  included: fact(true, sources.booking),
  plate: `${joinList(menu.stayingGuests.plate.value)} with one hot drink of your choice (${orList(menu.stayingGuests.drink.value.map((drink) => drink.replace(/^hot /, "")))})`,
  options: fact("If you don’t eat eggs or baguette, tell reception at check-in so the kitchen can prepare extra fruit and salad. Once morning prep is finished, we can’t add portions.", sources.team, { confirmed: true }),
  items: fact(["Two fried eggs", "Salad", "Baguette", "Fruit", "Coffee or tea"] as const, sources.signs, {
    note: 'Breakfast menu for staying guests: "2 Fried Eggs, Salad, Baguette, Fruit. Hot Americano or Hot Espresso or Hot Lipton Tea." Other drinks cost extra: the menu page (content/menu.ts) has the prices.',
  }),
  hours: fact("08:00–10:30", sources.signs, {
    note: 'Room rate sign and menus: "Breakfast is served from 8 AM to 10:30 AM." House rules board: "Breakfast: From 8 AM until 10.30 AM."',
  }),
} as const;

export const staff = {
  hours: fact({
    summary: "Reception closes at night",
    late: `Last check-in is at ${times.checkInUntil.value}. There is no regular check-in after that, so please plan to arrive earlier. Reservations close then too. If you’ve already booked and are delayed, arrange late check-in with reception before ${times.checkInUntil.value} so JUU, our night guard, can let you in. JUU doesn’t speak English, so please arrange any details with reception before you arrive.`,
  }, sources.team, { confirmed: true }),
  languages: fact(["English", "Lao", "Thai"] as const, sources.booking),
  replies: fact("Quick replies to messages", sources.reviews),
  /** Written to follow "The team looks over and cleans the house …". */
  housekeepingRound: fact("about every hour", sources.team, {
    confirmed: true,
    note: "Told by the owner on 2026-10-05: housekeeping takes a look and cleans about every hour, and takes a photo after each clean.",
  }),
} as const;

/**
 * Amenities as listed publicly. `schemaName` feeds schema.org amenityFeature.
 */
export const amenities = [
  fact({ name: "Strong air-conditioning", schemaName: "Air conditioning" }, sources.reviews),
  fact({ name: "Free Wi-Fi", schemaName: "Free Wi-Fi" }, sources.booking),
  fact({ name: "Breakfast included", schemaName: "Free breakfast" }, sources.booking),
  fact({ name: "Café on the ground floor", schemaName: "Café" }, sources.booking),
  fact({ name: "Luggage storage", schemaName: "Luggage storage" }, sources.booking),
  fact({ name: "Late check-in by arrangement", schemaName: "Late check-in by arrangement" }, sources.team, { confirmed: true }),
  fact({ name: "A numbered locker for every pod", schemaName: "Lockers" }, sources.team, { confirmed: true }),
  fact({ name: "Free drinking water", schemaName: "Drinking water" }, sources.team, { confirmed: true }),
  fact({ name: "Hot showers", schemaName: "Hot water" }, sources.booking),
  fact({ name: "Non-smoking throughout", schemaName: "Non-smoking" }, sources.booking),
] as const;

export const atmosphere = {
  summary: fact(
    "Calm, quiet and respectful. Guests describe it as a place to rest, not a party hostel.",
    sources.reviews,
  ),
} as const;

export interface HouseRule {
  readonly rule: string;
  readonly why: string;
}

const door = times.frontDoorLocked.value;

export const rules = {
  house: [
    fact<HouseRule>(
      {
        rule: "No shoes upstairs: wear them on the ground floor, then take them off at the foot of the stairs before you go up.",
        why: "Clean floors where everyone sleeps, as in most Lao homes.",
      },
      sources.signs,
      {
        confirmed: true,
        note: 'House rules board: "Shoes on 2nd & 3rd floor" are not allowed (the board counts the ground floor as the 1st). The signs on the stairs and the dorm doors ask for it too. The owner, 6 October 2026: shoes are fine on the ground floor; take them off before going upstairs.',
      },
    ),
    fact<HouseRule>(
      { rule: "No smoking anywhere in the house.", why: "Clean air in every dorm, and beds that smell fresh." },
      sources.booking,
      { note: "The house rules board lists smoking as not allowed too." },
    ),
    fact<HouseRule>(
      {
        rule: "Smoke out past the terrace, by the small jar for cigarette butts, not on the terrace itself.",
        why: "Smoke from the terrace drifts straight into the café.",
      },
      sources.team,
      { confirmed: true, note: "Told by the owner on 2026-10-05." },
    ),
    fact<HouseRule>(
      {
        rule: "No outside guests upstairs: the dorm floors are for registered guests, one to a pod.",
        why: "Everyone sleeps among people the house knows.",
      },
      sources.signs,
      { note: 'House rules board: "Un-registered guests on 2nd & 3rd floor" are not allowed. The board counts the ground floor as the 1st, so these are the 1st and 2nd floors, the dorm floors.' },
    ),
    fact<HouseRule>(
      { rule: "No outside food or drink in the house.", why: "So the house stays clean and fresh." },
      sources.signs,
      { note: 'House rules board: "Consuming outside food and drinks inside the hostel" is not allowed.' },
    ),
    fact<HouseRule>(
      { rule: "Eat and drink in the café on the ground floor, not in the dorms.", why: "Clean dorms, with no crumbs or smells." },
      sources.signs,
    ),
    fact<HouseRule>(
      { rule: "No strong-smelling food, such as durian or kimchi.", why: "A smell carries through a whole shared house." },
      sources.signs,
    ),
    fact<HouseRule>({ rule: "No pets.", why: "The house is shared, and the dorms are for sleeping." }, sources.signs),
    fact<HouseRule>(
      { rule: "No drugs, weapons, flammable items or chemicals.", why: "For everyone’s safety." },
      sources.signs,
      { note: 'House rules board: "Prohibited drugs, weapons, flammable items & chemicals" are not allowed.' },
    ),
    fact<HouseRule>(
      { rule: "No hen or stag parties.", why: "The house is built for rest, not for parties." },
      sources.booking,
    ),
    fact<HouseRule>(
      { rule: "Leaving very early? Pack your bag on the ground floor.", why: "So the dorm can sleep on." },
      sources.signs,
    ),
    fact<HouseRule>(
      { rule: "Keep your voice down at all times.", why: "Most guests come here to sleep well." },
      sources.signs,
    ),
    fact<HouseRule>(
      {
        rule: `The front door is locked from ${door.from} until ${door.until}. Back late? Knock on the glass door and the night staff will let you in.`,
        why: "The house stays locked while guests sleep, and someone is always there to open it.",
      },
      sources.signs,
    ),
  ],
  stay: [
    fact<HouseRule>(
      { rule: `Check-in from ${times.checkIn.value} until ${times.checkInUntil.value}. Last check-in is at ${times.checkInUntil.value}.`, why: "We clean and make up every bed before you arrive, and reception closes at night." },
      sources.signs,
    ),
    fact<HouseRule>(
      { rule: `Delayed past ${times.checkInUntil.value}? If you’ve already booked, message reception before ${times.checkInUntil.value}.`, why: "There is no regular check-in after that. JUU, our night guard, can let in booked guests we’re expecting." },
      sources.team, { confirmed: true },
    ),
    fact<HouseRule>(
      {
        rule: `Early check-in is possible ${times.earlyCheckIn.value.toLowerCase()}.`,
        why: "If we’re still getting your pod ready, leave your bags at the café and enjoy the city.",
      },
      sources.team, { confirmed: true },
    ),
    fact<HouseRule>(
      { rule: "Bring your passport to check-in.", why: "Guesthouses in Laos register foreign guests with the local authorities." },
      sources.laoLaw,
      { note: "Please confirm this matches how the house registers guests." },
    ),
    fact<HouseRule>(
      {
        rule: `A deposit of ${policies.deposit.value.amount} per person for ${policies.deposit.value.covers}, refunded at reception when you return them at check-out.`,
        why: `Both are lent to you for your stay. A second towel is ${policies.secondTowel.value}, not refunded.`,
      },
      sources.signs,
    ),
    fact<HouseRule>(
      { rule: `Check-out from ${times.checkOutFrom.value} until ${times.checkOut.value}.`, why: "So beds are ready for the guests arriving that afternoon." },
      sources.signs,
    ),
    fact<HouseRule>(
      { rule: `Leaving before ${times.checkOutFrom.value}? If you paid a deposit, tell reception at check-in or at least a day ahead.`, why: "We’ll arrange your deposit refund before you go." },
      sources.team, { confirmed: true },
    ),
    fact<HouseRule>(
      { rule: "If you cancel your stay after paying, there is no refund.", why: "Your bed is kept for you from the moment you pay." },
      sources.signs,
      { note: policies.refunds.note },
    ),
    fact<HouseRule>(
      { rule: "Coming by motorbike or bicycle? Tell reception.", why: "Overnight parking outside is not allowed." },
      sources.signs,
    ),
  ],
} as const;
