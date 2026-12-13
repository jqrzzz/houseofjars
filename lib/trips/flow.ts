import { addDays, isIsoDate } from "../dates";
import { tripText } from "./text";
import {
  MAX_NAME,
  MAX_NOTE,
  MAX_TRAVELLERS,
  PHONE_LENGTH,
  type DeskPrice,
  type FieldIssue,
  type OpenCatalogue,
  type TripBookingRequest,
  type TripCatalogue,
  type TripOption,
  type TripProblem,
  type TripReceipt,
  type TripRoute,
  type TripRules,
} from "./types";

/*
 * The card block's logic, apart from React: talking to the website's own
 * trips routes, wording prices, times and rules, the first date a departure
 * can be booked, checking the guest's details, and the deep links the team
 * sends. Browser-safe and free of zod.
 */

/* ---------- Talking to the website's routes ---------- */

/**
 * The website's clock, from the Date header of its last answer, and when this
 * device received it: "today at the house" then follows the server, which
 * checks the dates, even when this device's clock is off.
 */
let serverClock: { readonly server: number; readonly received: number } | null = null;

function learnClock(response: Response): void {
  const server = Date.parse(response.headers.get("date") ?? "");
  if (!Number.isNaN(server)) serverClock = { server, received: Date.now() };
}

/** Now, by the website's clock once it has answered (this device's until then). */
export function siteNow(): number {
  return serverClock ? serverClock.server + (Date.now() - serverClock.received) : Date.now();
}

/** GET /api/trips. Never throws: anything but an open catalogue is closed, and the page shows no card block. */
export async function fetchTripCatalogue(signal?: AbortSignal): Promise<TripCatalogue> {
  try {
    const response = await fetch("/api/trips", { cache: "no-store", signal });
    learnClock(response);
    if (!response.ok) return { online: false };
    const body = (await response.json()) as TripCatalogue;
    return body?.online === true && Array.isArray(body.routes) ? body : { online: false };
  } catch {
    return { online: false };
  }
}

export interface TripFailure {
  readonly ok: false;
  readonly problem: TripProblem;
  readonly issues: readonly FieldIssue[];
  /** From Retry-After, when the website asked the guest to wait (rate_limited). */
  readonly retryAfterSeconds: number | null;
  /** With price_changed: the card price for one traveller now (null: it can't be priced now). */
  readonly unitPrice: number | null;
}

export type TripOutcome<T> = ({ readonly ok: true } & T) | TripFailure;

const failure = (problem: TripProblem, more: Partial<Omit<TripFailure, "ok" | "problem">> = {}): TripFailure => ({
  ok: false,
  problem,
  issues: more.issues ?? [],
  retryAfterSeconds: more.retryAfterSeconds ?? null,
  unitPrice: more.unitPrice ?? null,
});

async function problemFrom(response: Response): Promise<TripFailure> {
  const body = (await response.json().catch(() => null)) as { error?: unknown; issues?: unknown; unit_price?: unknown } | null;
  const issues = Array.isArray(body?.issues) ? (body.issues as FieldIssue[]) : [];
  const wait = Number(response.headers.get("retry-after"));
  const retryAfterSeconds = wait > 0 ? wait : null;
  switch (response.status) {
    case 400:
      return failure("invalid", { issues });
    case 404:
      return failure("not_found");
    case 409:
      if (body?.error === "price_changed") {
        return failure("price_changed", { unitPrice: typeof body.unit_price === "number" ? body.unit_price : null });
      }
      return failure(body?.error === "terms_changed" ? "terms_changed" : "sold_out");
    case 429:
      return failure("rate_limited", { retryAfterSeconds });
    case 503:
      return failure(body?.error === "busy" ? "busy" : "not_configured", { retryAfterSeconds });
    default:
      return failure("unavailable");
  }
}

/** POST /api/trips/booking. Never throws: a network failure is "unavailable" (and the same client_ref is safe to resend). */
export async function postTripBooking(body: TripBookingRequest): Promise<TripOutcome<{ receipt: TripReceipt }>> {
  try {
    const response = await fetch("/api/trips/booking", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    learnClock(response);
    if (response.ok) return { ok: true, receipt: (await response.json()) as TripReceipt };
    return await problemFrom(response);
  } catch {
    return failure("unavailable");
  }
}

/** GET /api/trips/booking/{id}. Never throws: "not_found" for an id Shadow doesn't know, else "unavailable" and the page asks again. */
export async function fetchTripReceipt(id: string): Promise<TripOutcome<{ receipt: TripReceipt }>> {
  try {
    const response = await fetch(`/api/trips/booking/${encodeURIComponent(id)}`, { cache: "no-store" });
    learnClock(response);
    if (response.ok) return { ok: true, receipt: (await response.json()) as TripReceipt };
    return await problemFrom(response);
  } catch {
    return failure("unavailable");
  }
}

/* ---------- Money ---------- */

const grouped = (amount: number, fraction: number) =>
  new Intl.NumberFormat("en-GB", { minimumFractionDigits: fraction, maximumFractionDigits: fraction }).format(amount);

/** "$16" from 1600 cents; "$16.50" when there are cents. */
export function formatUsd(cents: number): string {
  return `$${grouped(cents / 100, cents % 100 === 0 ? 0 : 2)}`;
}

/** An amount kept in hundredths: "1,200", or "1,200.50" when there is a part. */
const hundredths = (amount: number) => grouped(amount / 100, amount % 100 === 0 ? 0 : 2);

/**
 * The cash price at the house: "₭200,000" (whole kip), "฿1,200" (from satang),
 * "$16" (from cents). Dong and riel, rare on this board, by their codes, which
 * every phone can show: "VND 350,000" (whole dong), "KHR 40,000" (from sen).
 */
export function formatDesk(desk: DeskPrice): string {
  switch (desk.currency) {
    case "LAK":
      return `₭${grouped(desk.amount, 0)}`;
    case "THB":
      return `฿${hundredths(desk.amount)}`;
    case "VND":
      return `VND ${grouped(desk.amount, 0)}`;
    case "KHR":
      return `KHR ${hundredths(desk.amount)}`;
    case "USD":
      return formatUsd(desk.amount);
  }
}

/**
 * The cash price as a plain number in its currency's main unit, for data a
 * machine reads (lib/structured-data.ts): 200000 kip, 320.5 baht, 12.5 dollars.
 */
export function deskMajorUnits(desk: DeskPrice): number {
  switch (desk.currency) {
    case "LAK":
    case "VND":
      return desk.amount;
    case "THB":
    case "KHR":
    case "USD":
      return desk.amount / 100;
  }
}

/** The same price for several travellers. */
export function timesDesk(desk: DeskPrice, travellers: number): DeskPrice {
  return { amount: desk.amount * travellers, currency: desk.currency };
}

/* ---------- Time at the property ---------- */

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

function zoneFormat(zone: string): Intl.DateTimeFormat {
  let format = zoneFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    zoneFormats.set(zone, format);
  }
  return format;
}

/** The wall-clock date and time in a time zone for an instant. */
export function zonedClock(instant: number, zone: string): { date: string; time: string } {
  const parts = zoneFormat(zone).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/** The instant a wall-clock date and time in a time zone stands for. */
export function zonedInstant(date: string, time: string, zone: string): number {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  // The zone's offset at that moment, read back from the formatter; a second pass settles a change of offset.
  let instant = asUtc;
  for (let pass = 0; pass < 2; pass++) {
    const seen = zonedClock(instant, zone);
    const offset = Date.parse(`${seen.date}T${seen.time}:00Z`) - instant;
    instant = asUtc - offset;
  }
  return instant;
}

/** The time a departure is judged by: its pick-up, or its departure when it has no pick-up time. */
export function cutoffTime(option: Pick<TripOption, "pickup" | "departs">): string {
  return option.pickup ?? option.departs;
}

/**
 * Whether a departure can be booked for a date: its pick-up (or departure) at
 * least `cutoff_hours` away, never the same day, and the date at most
 * `window_days` from today, all in the property's time. Shadow is the judge;
 * this is what the page offers.
 */
export function canBook(date: string, option: TripOption, rules: TripRules, zone: string, now: number): boolean {
  if (!isIsoDate(date)) return false;
  const today = zonedClock(now, zone).date;
  if (date <= today || date > addDays(today, rules.window_days)) return false;
  return zonedInstant(date, cutoffTime(option), zone) - now >= rules.cutoff_hours * 3_600_000;
}

/** The first date a departure can be booked, or null when none in the window can be. */
export function firstBookableDate(option: TripOption, rules: TripRules, zone: string, now: number): string | null {
  const today = zonedClock(now, zone).date;
  // The cut-off is hours, so the first bookable day is within cutoff_hours / 24 + 2 days of today.
  const reach = Math.min(rules.window_days, Math.ceil(rules.cutoff_hours / 24) + 2);
  for (let day = 1; day <= reach; day++) {
    const date = addDays(today, day);
    if (canBook(date, option, rules, zone, now)) return date;
  }
  return null;
}

/** The last date in the house's window. */
export function lastBookableDate(rules: TripRules, zone: string, now: number): string {
  return addDays(zonedClock(now, zone).date, rules.window_days);
}

/* ---------- Words ---------- */

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "3 hours", "90 minutes". */
export function durationText(minutes: number): string {
  return minutes % 60 === 0 ? plural(minutes / 60, "hour") : plural(minutes, "minute");
}

/** "arrives 11:00", "arrives about 06:30 the next day", or null when not given. */
export function arrivesText(option: Pick<TripOption, "arrives" | "arrives_days">): string | null {
  if (!option.arrives) return null;
  const day = option.arrives_days === 1 ? " the next day" : option.arrives_days > 1 ? ` ${option.arrives_days} days later` : "";
  return `arrives about ${option.arrives}${day}`;
}

/** The departure's times as one line: "Pick-up 08:30, departs 09:00, arrives about 11:00". */
export function timesText(option: Pick<TripOption, "pickup" | "departs" | "arrives" | "arrives_days">): string {
  const parts = [
    option.pickup ? `Pick-up ${option.pickup}` : "Pick-up time from the team",
    `departs ${option.departs}`,
    arrivesText(option),
  ].filter(Boolean);
  return parts.join(", ");
}

/** "Vientiane to Vang Vieng" */
export function routeName(route: Pick<TripRoute, "from" | "to">): string {
  return `${route.from} to ${route.to}`;
}

/** The routes under their region headings, in Shadow's order; routes without a region come last, under "Other trips". */
export function routesByRegion(routes: readonly TripRoute[]): { region: string; routes: TripRoute[] }[] {
  const groups = new Map<string, TripRoute[]>();
  for (const route of routes.filter((r) => r.region)) groups.set(route.region!, [...(groups.get(route.region!) ?? []), route]);
  const rest = routes.filter((r) => !r.region);
  return [
    ...[...groups].map(([region, list]) => ({ region, routes: list })),
    ...(rest.length > 0 ? [{ region: groups.size > 0 ? "Other trips" : "Trips", routes: rest }] : []),
  ];
}

/* ---------- The rides menu ---------- */

/** Where every trip leaves from, when it is the same place for all of them; else null. */
export function sharedOrigin(routes: readonly TripRoute[]): string | null {
  const first = routes[0]?.from ?? null;
  return first !== null && routes.every((route) => route.from === first) ? first : null;
}

/**
 * A note every route under one heading carries (a border crossing, say), to be
 * said once under the heading; null when the notes differ, when a route has
 * none, or when the heading has one route (its note stays with the route).
 */
export function sharedNote(routes: readonly TripRoute[]): string | null {
  const first = routes[0]?.note ?? null;
  return first !== null && routes.length > 1 && routes.every((route) => route.note === first) ? first : null;
}

/** A route as one line of the menu. */
export interface RouteSummary {
  /** The vehicles or classes, each once, in the route's order. */
  readonly labels: readonly string[];
  /** The departure times, each once, earliest first. */
  readonly departs: readonly string[];
  /** The departure that costs least by card: the line's two prices are its prices. */
  readonly cheapest: TripOption;
  /** Whether another departure costs something else: the prices then read "from". */
  readonly varies: boolean;
}

/** One route in a line: its vehicles, its departure times and the least it costs. Null for a route with no departures. */
export function routeSummary(route: Pick<TripRoute, "options">): RouteSummary | null {
  const [first, ...rest] = route.options;
  if (!first) return null;
  const cheapest = rest.reduce((least, option) => (option.price < least.price ? option : least), first);
  const samePrice = (option: TripOption) =>
    option.price === cheapest.price && option.desk.amount === cheapest.desk.amount && option.desk.currency === cheapest.desk.currency;
  return {
    labels: [...new Set(route.options.map((option) => option.label))],
    departs: [...new Set(route.options.map((option) => option.departs))].sort(),
    cheapest,
    varies: !route.options.every(samePrice),
  };
}

/** The departures of a route that are the same thing at the same two prices: one fare, with its times under it. */
export interface RouteFare {
  readonly label: string;
  readonly desk: DeskPrice;
  /** The card price for one traveller, in US cents. */
  readonly price: number;
  readonly options: readonly TripOption[];
}

/** A route's departures gathered into fares, in the route's order: three minivans a day at one price are one fare with three times. */
export function routeFares(route: Pick<TripRoute, "options">): RouteFare[] {
  const fares: { label: string; desk: DeskPrice; price: number; options: TripOption[] }[] = [];
  for (const option of route.options) {
    const fare = fares.find(
      (candidate) =>
        candidate.label === option.label &&
        candidate.price === option.price &&
        candidate.desk.amount === option.desk.amount &&
        candidate.desk.currency === option.desk.currency,
    );
    if (fare) fare.options.push(option);
    else fares.push({ label: option.label, desk: option.desk, price: option.price, options: [option] });
  }
  return fares;
}

/** "Minivan", "VIP bus or Sleeping bus", "5 choices". */
export function vehiclesText(labels: readonly string[]): string {
  return labels.length <= 2 ? labels.join(" or ") : `${labels.length} choices`;
}

/** "departs 20:00", "departs 09:00, 12:00 and 14:00". */
export function departsText(times: readonly string[]): string {
  if (times.length <= 1) return `departs ${times[0] ?? ""}`.trim();
  return `departs ${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}`;
}

/* ---------- The guest's booking ---------- */

export interface TripChoice {
  readonly optionId: string | null;
  readonly date: string;
  readonly travellers: number;
}

export interface TripDetails {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  /** "Are you staying with us?": not asked unless answered. */
  readonly staying: "" | "yes" | "no";
  readonly note: string;
  readonly agree: boolean;
}

export const EMPTY_TRIP_DETAILS: TripDetails = { name: "", email: "", phone: "", staying: "", note: "", agree: false };

export type TripField = "option" | "date" | "travellers" | "name" | "email" | "phone" | "note" | "agree";

/** The fields in the order the form shows them, for the error summary. */
export const TRIP_FIELDS: readonly TripField[] = ["option", "date", "travellers", "name", "email", "phone", "note", "agree"];

/** Where a field of Shadow's (or the website's) answer shows on the form. */
export function fieldOf(field: string): TripField | null {
  if (field === "option_id") return "option";
  return (TRIP_FIELDS as readonly string[]).includes(field) ? (field as TripField) : null;
}

/**
 * The form's own checks before the booking goes, in the same words as the
 * server's (which checks again, strictly; Shadow judges the date last).
 */
export function checkTrip(
  choice: TripChoice,
  details: TripDetails,
  catalogue: OpenCatalogue,
  now: number,
): Partial<Record<TripField, string>> {
  const errors: Partial<Record<TripField, string>> = {};
  const option = findOption(catalogue, choice.optionId)?.option ?? null;
  if (!option) errors.option = tripText.option;
  if (!isIsoDate(choice.date)) errors.date = tripText.date;
  else if (option && !canBook(choice.date, option, catalogue.rules, catalogue.timezone, now)) errors.date = tripText.dateRefused;
  if (!(Number.isInteger(choice.travellers) && choice.travellers >= 1 && choice.travellers <= catalogue.rules.max_travellers)) {
    errors.travellers = tripText.travellers;
  }
  const [name, email, phone] = [details.name.trim(), details.email.trim(), details.phone.trim()];
  if (!name) errors.name = tripText.name;
  else if (name.length > MAX_NAME) errors.name = tripText.nameLong;
  if (!email) errors.email = tripText.email;
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) errors.email = tripText.emailCheck;
  if (phone && (phone.length < PHONE_LENGTH.min || phone.length > PHONE_LENGTH.max)) errors.phone = tripText.phone;
  if (details.note.trim().length > MAX_NOTE) errors.note = tripText.note;
  if (!details.agree) errors.agree = tripText.agree;
  return errors;
}

/** A departure and its route in the catalogue. */
export function findOption(catalogue: OpenCatalogue, optionId: string | null): { route: TripRoute; option: TripOption } | null {
  if (!optionId) return null;
  for (const route of catalogue.routes) {
    const option = route.options.find((candidate) => candidate.id === optionId);
    if (option) return { route, option };
  }
  return null;
}

/** The request body, in the contract's order; blank optional fields are null. No return_url: the website's server adds it. */
export function tripBody(
  clientRef: string,
  choice: TripChoice & { readonly optionId: string },
  details: TripDetails,
  unitPrice: number,
  termsVersion: string,
): TripBookingRequest {
  const blank = (value: string) => value.trim() || null;
  return {
    client_ref: clientRef,
    option_id: choice.optionId,
    date: choice.date,
    travellers: choice.travellers,
    name: details.name.trim(),
    email: details.email.trim(),
    phone: blank(details.phone),
    staying: details.staying === "" ? null : details.staying === "yes",
    note: blank(details.note),
    unit_price: unitPrice,
    terms_version: termsVersion,
    agree: true,
  };
}

/**
 * One client_ref per distinct booking: sending exactly the same booking again
 * (after a failure whose outcome is unknown, or a payment page that couldn't
 * be opened) reuses it, so Shadow answers with the booking it has; any change,
 * a new price included, gets a new one.
 */
export function tripClientRef(
  previous: { readonly signature: string; readonly ref: string } | null,
  request: TripBookingRequest,
  newRef: () => string,
): { signature: string; ref: string } {
  const signature = JSON.stringify({ ...request, client_ref: null });
  return previous?.signature === signature ? previous : { signature, ref: newRef() };
}

/* ---------- Links ---------- */

/** What a /trips link chooses: the departure, and the date and the number of travellers when it names them. */
export interface TripLink {
  readonly optionId: string | null;
  readonly date: string | null;
  readonly travellers: number | null;
}

/**
 * The departure, date and travellers a /trips link chooses
 * (?option=<id>&date=YYYY-MM-DD&travellers=2), as the rides menu, the team or
 * an assistant acting for a traveller writes it. Anything that isn't a
 * well-formed value is left out, and the form starts as it always does.
 */
export function tripLink(search: string): TripLink {
  const params = new URLSearchParams(search);
  const option = params.get("option");
  const date = params.get("date");
  const travellers = params.get("travellers");
  const count = travellers && /^\d{1,2}$/.test(travellers) ? Number(travellers) : 0;
  return {
    optionId: option && /^[0-9a-f-]{36}$/i.test(option) ? option : null,
    date: isIsoDate(date) ? date : null,
    travellers: count >= 1 && count <= MAX_TRAVELLERS ? count : null,
  };
}

/**
 * The card form with a departure chosen: "/trips?option=…#card", with the
 * date and the travellers when given ("&date=…&travellers=2"). The traveller
 * still reads the terms, agrees and pays there themself.
 */
export function tripLinkTo(optionId: string, date?: string | null, travellers?: number | null): string {
  const query = new URLSearchParams({ option: optionId });
  if (date) query.set("date", date);
  if (travellers && travellers > 1) query.set("travellers", String(travellers));
  return `/trips?${query}#card`;
}
