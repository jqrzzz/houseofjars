import { airportTransport, immigration, location } from "./area";
import { identity } from "./identity";
import type { Inline } from "./inline";
import { atmosphere, bathrooms, beds, breakfast, policies, services, staff, times } from "./stay";
import { joinList, lowerFirst } from "./text";
import { gettingAround, money, railway, seasons, sights, toThailand } from "./travel";

export interface FaqEntry {
  readonly id: string;
  readonly question: string;
  readonly answer: readonly Inline[];
  /** The answer when the site takes bookings online (faqFor). */
  readonly online?: readonly Inline[];
}

export interface FaqGroup {
  readonly title: string;
  readonly entries: readonly FaqEntry[];
}

const { mekong, nightMarket, airport } = location.nearby;

/** Shared with the arrival guide, which already has the address on its driver card. */
export const stationArrival = `A shared minivan can drop you in town, or book your own ride with ${airportTransport.value.apps}. Bus 28 goes to Morning Market Bus Station, about a 1.7 km walk from the hostel. Check fares and stops before you travel.`;

export const faq: readonly FaqGroup[] = [
  {
    title: "Arriving and leaving",
    entries: [
      {
        id: "check-in-times",
        question: "What time is check-in and check-out?",
        answer: [
          `Check-in is ${times.checkIn.value}–${times.checkInUntil.value}. You can check in ${lowerFirst(times.earlyCheckIn.value)}. Last check-in is at ${times.checkInUntil.value}: there is no regular check-in after that. Already booked and delayed? Message reception before ${times.checkInUntil.value}. Check-out is ${times.checkOutFrom.value}–${times.checkOut.value}. ${policies.earlyDeparture.value} If your stay is paid in full and you didn’t leave a deposit, you can leave early at any time.`,
        ],
      },
      {
        id: "late-at-night",
        question: "What if I come back late at night?",
        answer: [
          `The front door is locked from ${times.frontDoorLocked.value.from} until ${times.frontDoorLocked.value.until}. Knock on the glass door and the night staff will let you in.`,
        ],
      },
      {
        id: "shoes",
        question: "Do I take my shoes off?",
        answer: [
          "Yes, before you go upstairs. Shoes are fine on the ground floor, in the café and at the front desk. Take them off at the foot of the stairs and carry them up to the shoe cubbies on the 1st floor landing: the 1st and 2nd floors, where the dorms are, are shoes-off. ",
          { text: "The house rules", href: "/house-rules" },
          ".",
        ],
      },
      {
        id: "deposit",
        question: "Is there a deposit?",
        answer: [
          `Yes. The deposit is ${policies.deposit.value.amount} per person for ${policies.deposit.value.covers}. Return both at check-out for a refund. ${policies.earlyDeparture.value} A second towel costs ${policies.secondTowel.value} and is non-refundable.`,
        ],
      },
      {
        id: "money",
        question: "Where can I get cash in Vientiane?",
        answer: [
          `From cash machines in the centre, or at a bank or an official exchange counter. Carry ${money.currency.value.name} in cash for markets, street food and tuk-tuks, travel guides say. `,
          { text: "Money in Vientiane", href: "/guides/money-in-vientiane" },
          ".",
        ],
      },
      {
        id: "luggage",
        question: "Can I leave my bags before check-in or after check-out?",
        answer: [`Yes. ${services.luggage.value} Ask reception about storage times and any fees.`],
      },
      {
        id: "passport",
        question: "Do I need my passport at check-in?",
        answer: [`Yes. ${immigration.registration.value}`],
      },
      {
        id: "ldif",
        question: "Do I need to fill in an immigration form before arriving in Laos?",
        answer: [
          `${immigration.ldif.value.summary} `,
          { text: "Official information from the Lao Department of Immigration", href: immigration.ldif.value.url },
          ". ",
          { text: "The form, in brief", href: "/guides/lao-digital-immigration-form" },
          ".",
        ],
      },
      {
        id: "airport",
        question: "How far is Wattay Airport, and do you offer pickup?",
        answer: [
          `${airport.value.place} is ${lowerFirst(airport.value.distance)} from the house. ${airportTransport.value.arrival} Try ${airportTransport.value.apps}. ${airportTransport.value.fare} Check the fare in the app. `,
          { text: "Directions and our address", href: "/guides/from-wattay-airport" },
          ".",
        ],
      },
      {
        id: "to-airport",
        question: "Can you help me get from the hostel to the airport?",
        answer: [airportTransport.value.departure],
      },
      {
        id: "reception",
        question: "Is reception open all night?",
        answer: [
          `No. ${staff.hours.value.summary}. ${staff.hours.value.late} Reception staff speak ${joinList(staff.languages.value)}.`,
        ],
      },
    ],
  },
  {
    title: "The house",
    entries: [
      {
        id: "beds",
        question: "What are the beds like?",
        answer: [
          `Each pod has ${joinList(beds.perBed.value.map((item) => `a ${item.toLowerCase()}`))}. The locker number matches your pod. ${beds.preferences.value}`,
        ],
      },
      {
        id: "dorms",
        question: "What kind of dorms do you have?",
        answer: [
          `Each dorm has ${beds.guestPods.value} pods for guests. We keep one extra pod empty on each floor. We have mixed dorms only. For availability, `,
          { text: "ask us", href: "/book" },
          ".",
        ],
      },
      {
        id: "breakfast",
        question: "Is breakfast included?",
        answer: [
          `Yes. Breakfast is included. Join us in the ground-floor café between ${breakfast.hours.value.replace("–", " and ")} for ${breakfast.plate}. ${breakfast.options.value} Other drinks cost extra. The café takes cash only. `,
          { text: "See the café menu", href: "/menu" },
          ".",
        ],
      },
      {
        id: "bathrooms",
        question: "Are the bathrooms shared?",
        answer: [
          `Yes. The shared bathrooms have hot showers and guests say they are ${lowerFirst(bathrooms.cleaning.value)}. ${bathrooms.toiletries.value}`,
        ],
      },
      {
        id: "water",
        question: "Where can I refill my water bottle?",
        answer: [services.water.value],
      },
      {
        id: "comfort",
        question: "Is there air-conditioning and Wi-Fi?",
        answer: [
          "Yes, we have free Wi-Fi. Guests say the air-conditioning is strong. If you feel chilly, ask us for an extra blanket or a pod further from the air conditioner.",
        ],
      },
      {
        id: "quiet",
        question: "Is it a party hostel?",
        answer: [
          `No. ${times.quietHours ? `Quiet hours ${times.quietHours.value}. ` : ""}${atmosphere.summary.value} Hen and stag parties are not accepted, and there is no smoking in the house or on the terrace (smokers go out past it, to the small jar for cigarette butts). `,
          { text: "A quiet stay, in brief", href: "/guides/quiet-hostel-vientiane" },
          ".",
        ],
      },
    ],
  },
  {
    title: "Booking",
    entries: [
      {
        id: "prices",
        question: "How much is a bed?",
        answer: [
          `${policies.nightlyRate.value} This is the card rate, with breakfast included and no card fee. Send us your dates on the `,
          { text: "booking page", href: "/book" },
          " and wait for the team to confirm.",
        ],
        online: [
          `${policies.nightlyRate.value} The `,
          { text: "booking page", href: "/book" },
          ` shows the free beds for your dates, with the price wherever the house has set one; Booking.com and Agoda show live prices too. ${policies.directPrice.value}`,
        ],
      },
      {
        id: "payment",
        question: "How can I pay for a direct booking?",
        answer: [`${policies.nightlyRate.value} That’s the card rate, including breakfast. ${policies.payment.value}`],
      },
      {
        id: "booking-card",
        question: "What if my card is declined on Booking.com?",
        answer: ["We charge the Visa or Mastercard on your Booking.com reservation. If a payment is declined, update your card securely in Booking.com before its deadline so the team can try again. Never share card details in chat."],
      },
      {
        id: "how-to-book",
        question: "How do I book?",
        answer: [
          "Choose your dates on the ",
          { text: "booking page", href: "/book" },
          ` and send them on WhatsApp or by email. Your bed is booked once our team confirms. Reservations close at ${times.checkInUntil.value}. ${policies.unpaidHold.value} You can also book on Booking.com or Agoda.`,
        ],
        online: [
          "Choose your dates on the ",
          { text: "booking page", href: "/book" },
          ` and book directly with the house: you pay when you arrive, or online where your booking offers it. ${policies.directPrice.value} You can also book on Booking.com or Agoda, or send the team a message from the same page.`,
        ],
      },
      {
        id: "cancel",
        question: "Can I cancel?",
        answer: [
          "If you cancel your stay after paying, there is no refund. If you booked on Booking.com or Agoda, check the cancellation terms in your booking there.",
        ],
      },
    ],
  },
  {
    title: "The neighbourhood",
    entries: [
      {
        id: "nearby",
        question: "What is nearby?",
        answer: [
          `The house is in ${location.neighbourhood.value}. The ${mekong.value.place} is ${lowerFirst(mekong.value.distance)}, and guests say the ${lowerFirst(nightMarket.value.place)} is ${lowerFirst(nightMarket.value.distance)}. `,
          { text: "What’s nearby", href: "/guides/whats-nearby" },
          ".",
        ],
      },
      {
        id: "laundry",
        question: "Can I get my clothes washed?",
        answer: [`${services.laundry.value.summary}, ${services.laundry.value.price} (prices vary). Nearby options include Vientiane Laundry, Haisok Dry Cleaner and Anou Laundry.`],
      },
    ],
  },
  {
    title: "Travelling on",
    entries: [
      {
        id: "bicycles",
        question: "Can I rent a bicycle at the hostel?",
        answer: ["We don’t rent out bicycles. There are rental shops nearby."],
      },
      {
        id: "station",
        question: "How do I get from Vientiane’s Laos–China Railway station to the hostel?",
        answer: [
          `${stationArrival} `,
          { text: "Our address", href: "/vientiane#airport" },
          ".",
        ],
      },
      {
        id: "train-tickets",
        question: "How do I buy train tickets to Vang Vieng or Luang Prabang?",
        answer: [
          `Ask reception about train options. Only reception can confirm whether tickets for your route and date are sold at the hostel. You can buy tickets directly through ${railway.app.value.name}, the Laos–China Railway’s official app. Travel sites report that ${lowerFirst(railway.onSale.value.rule)}, so book early. `,
          { text: "How to buy Laos–China Railway tickets", href: "/guides/laos-china-railway-tickets" },
          ".",
        ],
      },
      {
        id: "bus-routes",
        question: "Which buses and minivans can I ask about at reception?",
        answer: [
          "Ask us about Vang Vieng, Konglor Cave, Thakhek, Pakse and the 4,000 Islands, or onward travel to Hanoi, Hue, Da Nang, Vinh, Phnom Penh and Siem Reap. Buy your ticket at reception. We can’t hold seats in advance. Check the latest fare, pickup and departure times with us before you travel.",
        ],
      },
      {
        id: "book-for-me",
        question: "Can the house book tickets or tours for me?",
        answer: [`${services.bookingHelp.value}. Buy bus and minivan tickets at reception. We don’t reserve these seats in advance. For current times, fares and options, `, { text: "send us your trip details", href: "/trips" }, "."],
        online: [
          `${services.bookingHelp.value}, or `,
          { text: "send them your trip", href: "/trips" },
          ". Where the trips page offers it, you can also book a bus or minivan seat there by card. Paying cash at reception costs less.",
        ],
      },
      {
        id: "getting-around",
        question: "How do I get around Vientiane?",
        answer: [
          `Walk around the centre. For longer rides, book a taxi or tuk-tuk in ${gettingAround.loca.value.name}, or ${lowerFirst(gettingAround.tukTuks.value)}, as is usual in Laos. `,
          { text: "Getting around Vientiane", href: "/guides/getting-around-vientiane" },
          ".",
        ],
      },
      {
        id: "one-day",
        question: "What can I do with a day in Vientiane?",
        answer: [
          `Temples in the morning, the ${sights.cope.value.name} at midday (${lowerFirst(sights.cope.value.entry)}), Patuxai and Pha That Luang in the afternoon, and sunset by the Mekong. `,
          { text: "A day in Vientiane, step by step", href: "/guides/one-day-in-vientiane" },
          ".",
        ],
      },
      {
        id: "best-time",
        question: "When is the best time to visit Vientiane?",
        answer: [
          `${seasons.cool.value.months}, weather and travel sites say: the days are dry and at their coolest. The rains fall from ${seasons.rainy.value.months}. `,
          { text: "The best time to visit Vientiane", href: "/guides/best-time-to-visit-vientiane" },
          ".",
        ],
      },
      {
        id: "thailand",
        question: "How do I get to Thailand from Vientiane?",
        answer: [
          `Cross the ${toThailand.bridge.value.name} to Nong Khai: the Lao checkpoint is open daily from ${toThailand.bridge.value.hours}. Fill in the Lao Digital Immigration Form for leaving, and check Thailand’s entry rules first: they changed on ${toThailand.thaiRules.value.changed}. `,
          { text: "Crossing to Thailand", href: "/guides/vientiane-to-thailand" },
          ".",
        ],
      },
    ],
  },
  {
    title: "About us",
    entries: [
      {
        id: "team",
        question: "Who runs the house?",
        answer: [`${identity.name.value} is run by its own team. Reception speaks ${joinList(staff.languages.value)}.`],
      },
      {
        id: "shadow",
        question: "Who is Shadow?",
        answer: [
          "Shadow is the AI concierge on this website. He answers questions about the house. He is an AI, not a person, so he can be wrong: for anything important, ",
          { text: "contact the team", href: "/book#contact" },
          ".",
        ],
      },
      {
        id: "name",
        question: "Why is it called House of Jars?",
        answer: [`${identity.nameStory.value} `, { text: "More about the house", href: "/about" }, "."],
      },
    ],
  },
];

/** The questions and answers as a build shows them: with online booking, the booking answers say so. */
export function faqFor(onlineBooking: boolean): readonly FaqGroup[] {
  if (!onlineBooking) return faq;
  return faq.map((group) => ({
    ...group,
    entries: group.entries.map((entry) => (entry.online ? { ...entry, answer: entry.online } : entry)),
  }));
}
