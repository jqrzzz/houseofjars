import { formatDay, isIsoDate } from "../dates";

/*
 * Asking about train, bus, minivan and tour options: what the guest chose,
 * written out as a message to the team and ready to send from their own
 * WhatsApp or mail app, the way booking direct works (lib/booking/direct.ts).
 * The site sends nothing and books nothing: the team replies with the times
 * and the price. Pure and browser-safe (the /trips form runs it as the
 * guest chooses).
 */

export const TRIP_KINDS = ["train", "bus", "tour"] as const;
export type TripKind = (typeof TRIP_KINDS)[number];

export const TRIP_LABELS: Readonly<Record<TripKind, string>> = { train: "Train", bus: "Bus or minivan", tour: "Tour" };

/** The most travellers the form offers. */
export const MAX_TRAVELLERS = 12;
/** Longer than any destination, tour name or note worth writing out. */
const MAX_TEXT = 140;

export interface TripRequest {
  kind: TripKind;
  /** Where to, or which tour: free text, may be empty. */
  where: string;
  /** YYYY-MM-DD, or null while the date is open. */
  date: string | null;
  people: number;
  note: string;
}

/** Places guests often ask for, as suggestions under "Where to?" (the guest may type anything). */
export const TRIP_SUGGESTIONS: Readonly<Record<TripKind, readonly string[]>> = {
  train: ["Vang Vieng", "Luang Prabang", "Kunming, China"],
  bus: ["Vang Vieng", "Luang Prabang", "Phonsavan", "Thakhek", "Pakse", "Nong Khai, Thailand", "Udon Thani, Thailand"],
  tour: [],
};

const tidy = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
const peopleOf = (people: number) => (Number.isInteger(people) && people >= 1 ? Math.min(people, MAX_TRAVELLERS) : 1);
const isKind = (value: string | null): value is TripKind => TRIP_KINDS.includes(value as TripKind);

/** The trip a /trips link asks for (?kind=train&to=Luang+Prabang), else a train with nothing filled in. */
export function tripFromLink(search: string): TripRequest {
  const params = new URLSearchParams(search);
  const kind = params.get("kind");
  return { kind: isKind(kind) ? kind : "train", where: tidy(params.get("to") ?? ""), date: null, people: 1, note: "" };
}

function parts(trip: TripRequest) {
  const people = peopleOf(trip.people);
  const where = tidy(trip.where);
  const when = isIsoDate(trip.date) ? formatDay(trip.date, "long") : null;
  const kind = TRIP_LABELS[trip.kind].toLowerCase();
  const destination = where ? (trip.kind === "tour" ? ` (${where})` : ` to ${where}`) : "";
  return { kind, destination, when, note: tidy(trip.note), who: `${people} ${people === 1 ? "person" : "people"}` };
}

/** Enquiries only. For trains, ask reception where to buy tickets. */
export function tripRequestText(trip: TripRequest): string {
  const { kind, destination, when, note, who } = parts(trip);
  const on = when ? ` on ${when}` : "";
  const ask = `Hello House of Jars! Could you send me ${kind} options${destination} for ${who}${on}, with times and prices?`;
  return [ask, !when && "My date is still open.", trip.kind === "train" && "Where can I buy tickets?", note].filter(Boolean).join(" ");
}

/** The email's subject: "Trip options: train to Luang Prabang, Fri 9 Oct, 2 people". */
export function tripRequestSubject(trip: TripRequest): string {
  const { kind, destination, who } = parts(trip);
  const date = isIsoDate(trip.date) ? `, ${formatDay(trip.date)}` : "";
  return `Trip options: ${kind}${destination}${date}, ${who}`;
}

/** The two ways to send it: WhatsApp with the message written, and an email with it as the body. */
export function tripLinks(trip: TripRequest, contact: { whatsapp: string; email: string }): { whatsapp: string; email: string } {
  const text = encodeURIComponent(tripRequestText(trip));
  return {
    whatsapp: `${contact.whatsapp}?text=${text}`,
    email: `mailto:${contact.email}?subject=${encodeURIComponent(tripRequestSubject(trip))}&body=${text}`,
  };
}
