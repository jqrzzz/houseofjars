import { identity, whatsappUrl } from "@/content/identity";
import { joinList } from "@/content/text";
import { pages } from "../site";
import { durationText, formatDesk, formatUsd, routeName, routesByRegion, timesDesk, timesText, tripLinkTo } from "./flow";
import type { OpenCatalogue, TripOption, TripRoute } from "./types";

/*
 * The rides in words, for AI assistants and the files they read: the rules
 * of the trade in a few lines, then every departure with both prices and the
 * link that opens the card form with it chosen. /llms-full.txt and the MCP
 * tools (lib/agents/mcp.ts) both write the rides from here, so they never
 * disagree with each other or with the page, whose wording and helpers
 * (lib/trips/flow.ts) this reuses. Every price and time comes from the
 * catalogue; nothing is added. Pure: no network, no clock.
 */

/** Where the traveller reaches the team, to ask about a ride or pay cash at the desk. */
export interface TripContacts {
  readonly whatsapp: string;
  readonly email: string;
}

/** The house's own WhatsApp and email, from the content layer. */
export function houseContacts(): TripContacts {
  return { whatsapp: whatsappUrl(), email: identity.contact.email.value };
}

const absolute = (siteUrl: string, path: string) => new URL(path, `${siteUrl}/`).toString();

/** The card form with a departure chosen (and the date and travellers when given), as an absolute link. */
export function tripBookingUrl(siteUrl: string, optionId: string, date?: string | null, travellers?: number | null): string {
  return absolute(siteUrl, tripLinkTo(optionId, date, travellers));
}

/** The link template an assistant fills in: the departure's id, the date and the number of travellers. */
export function tripLinkTemplate(siteUrl: string): string {
  return `${absolute(siteUrl, pages.trips.path)}?option=<id>&date=YYYY-MM-DD&travellers=N#card`;
}

/** "bus and train rides", from the kinds the catalogue has; "rides" when it names none. */
export function rideKinds(catalogue: OpenCatalogue): string {
  const kinds = [...new Set(catalogue.routes.flatMap((route) => (route.kind ? [route.kind] : [])))];
  return kinds.length > 0 ? `${joinList(kinds)} rides` : "rides";
}

/** One line saying plainly that a test catalogue moves no money, or nothing. */
function testLine(catalogue: OpenCatalogue): string[] {
  return catalogue.test ? ["- This is a test: card payments go to a test bank and no money moves. No real seat is booked."] : [];
}

/**
 * The rules of the trade, as bullet lines: both prices, how a card booking
 * goes, the dates and travellers it takes, the pick-up place, who takes the
 * card payment, the terms word for word, and what an assistant can't do.
 */
export function tripRulesLines(catalogue: OpenCatalogue, siteUrl: string, contacts: TripContacts): string[] {
  const { rules, seller } = catalogue;
  const zone = catalogue.timezone;
  return [
    ...testLine(catalogue),
    `- Every departure has two prices for one traveller. Cash at reception is the lower price and the way the house prefers: ask the team on WhatsApp (${contacts.whatsapp}) or by email (${contacts.email}), and pay at the desk. By card online, in US dollars, costs more: the card price covers the card company's fees, the currency exchange, taxes and the handling.`,
    `- By card: the traveller books on ${absolute(siteUrl, `${pages.trips.path}#card`)}. Their card is held, not charged, until the team confirms the seat; the team answers within ${durationText(rules.answer_minutes)}, counted between ${rules.answer_from} and ${rules.answer_until} (${zone} time). If there is no seat, nothing is charged. The traveller has ${durationText(rules.pay_minutes)} on the payment page.`,
    `- Book at least ${durationText(rules.cutoff_hours * 60)} before the pick-up (or the departure, when it has no pick-up time), never for the same day, and at most ${rules.window_days} days ahead; 1 to ${rules.max_travellers} travellers. Anyone can book, not only guests staying at the house. Times are the property's time (${zone}).`,
    `- Pick-up: ${catalogue.pickup_place}.`,
    ...(seller.name
      ? [`- Card payments are taken by ${seller.name}${seller.statement ? `; the card statement shows "${seller.statement}"` : ""}.`]
      : seller.statement
        ? [`- The card statement shows "${seller.statement}".`]
        : []),
    "- The terms the traveller agrees to before paying, word for word:",
    ...catalogue.terms.lines.map((line) => `  - ${line}`),
    "- An assistant can't book, hold a seat or pay: it gives the traveller the link. The traveller chooses the date and the number of travellers there, reads the terms, agrees and pays themself on the payment company's page.",
  ];
}

/** "(bus)", "(train)", or nothing when Shadow names no kind this website knows. */
const kindText = (route: TripRoute) => (route.kind ? ` (${route.kind})` : "");

/** One departure on one line: its vehicle or class, times, both prices for one traveller, and its link. */
export function departureLine(option: TripOption, siteUrl: string): string {
  return `- ${option.label}: ${timesText(option)}. Cash at reception ${formatDesk(option.desk)}; by card ${formatUsd(option.price)}. Book by card: ${tripBookingUrl(siteUrl, option.id)}`;
}

/** Every route under its region heading, each departure on its own line. Headings start at `level` (### by default). */
export function tripRouteLines(routes: readonly TripRoute[], siteUrl: string, level = 3): string[] {
  const hashes = (extra: number) => "#".repeat(level + extra);
  return routesByRegion(routes).flatMap((group) => [
    `${hashes(0)} ${group.region}`,
    ...group.routes.flatMap((route) => [
      "",
      `${hashes(1)} ${routeName(route)}${kindText(route)}`,
      ...(route.note ? [route.note] : []),
      ...route.options.map((option) => departureLine(option, siteUrl)),
    ]),
    "",
  ]);
}

export interface DescribeOptions {
  /** Only routes whose destination contains this, ignoring case. */
  readonly to?: string;
  /** Where the headings of the routes start (### by default). */
  readonly level?: number;
}

/** The routes a destination filter keeps: a case-insensitive part of `to`. */
export function routesTo(catalogue: OpenCatalogue, to: string | undefined): readonly TripRoute[] {
  const wanted = to?.trim().toLowerCase();
  if (!wanted) return catalogue.routes;
  return catalogue.routes.filter((route) => route.to.toLowerCase().includes(wanted));
}

/**
 * The rides as markdown: the rules, the link template, then every route by
 * region. With `to`, only the routes to that destination; when none matches,
 * a short answer says so and names the destinations there are.
 */
export function describeTrips(
  catalogue: OpenCatalogue,
  siteUrl: string,
  contacts: TripContacts,
  options: DescribeOptions = {},
): string {
  const routes = routesTo(catalogue, options.to);
  const page = absolute(siteUrl, pages.trips.path);
  if (routes.length === 0) {
    const sold = joinList([...new Set(catalogue.routes.map((route) => route.to))]);
    return `No ride to "${options.to?.trim()}" is sold by card just now. The destinations sold by card: ${sold}. For anywhere else, ask the team on WhatsApp (${contacts.whatsapp}) or by email (${contacts.email}). Page: ${page}`;
  }
  return [
    `Seats on the ${rideKinds(catalogue)} the house sells, with both prices for one traveller. Page: ${page}`,
    "",
    ...tripRulesLines(catalogue, siteUrl, contacts),
    `- The link ${tripLinkTemplate(siteUrl)} opens the card form with a departure, date and number of travellers chosen; each departure below has its own link, to which a date (&date=YYYY-MM-DD) and travellers (&travellers=N) can be added before #card.`,
    "",
    ...tripRouteLines(routes, siteUrl, options.level ?? 3),
  ].join("\n");
}

/** The two prices for a number of travellers, as lines for a summary. */
export function priceLines(option: TripOption, travellers: number): string[] {
  const each = (text: string) => (travellers > 1 ? ` (${text} each)` : "");
  const people = travellers === 1 ? "1 traveller" : `${travellers} travellers`;
  return [
    `- Cash at reception: ${formatDesk(timesDesk(option.desk, travellers))} for ${people}${each(formatDesk(option.desk))}. The lower price, and the way the house prefers: ask the team and pay at the desk.`,
    `- By card online: ${formatUsd(option.price * travellers)} for ${people}${each(formatUsd(option.price))}, in US dollars. It costs more: the card price covers the card company's fees, the currency exchange, taxes and the handling.`,
  ];
}
