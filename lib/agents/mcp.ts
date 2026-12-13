import { z } from "zod";
import { availabilityChecker } from "../concierge/availability";
import { identity, whatsappUrl } from "@/content/identity";
import { policies } from "@/content/stay";
import { directLinks } from "../booking/direct";
import type { AvailabilityDeps } from "../booking/handler";
import { MAX_GUESTS } from "../booking/types";
import { json, readJsonBody, rejectCrossSite } from "../http";
import { nightsBetween } from "../dates";
import { buildLlmsFullTxt } from "../llms";
import { clientKey } from "../rate-limit";
import { pages } from "../site";
import type { ShadowConfig } from "../inquiry/submit";
import { catalogueFor, type CatalogueLookupDeps } from "../trips/handler";
import { describeTrips, houseContacts, priceLines, tripBookingUrl, tripRulesLines } from "../trips/describe";
import { canBook, durationText, findOption, firstBookableDate, lastBookableDate, routeName, timesText } from "../trips/flow";
import { MAX_TRAVELLERS, type OpenCatalogue } from "../trips/types";

/*
 * The house's door for AI assistants: a Model Context Protocol server
 * (modelcontextprotocol.io), so an assistant acting for a traveller can read
 * the house's facts, look up free beds and hand the traveller a booking link
 * with the stay filled in; where the house sells rides by card, read the
 * rides with both prices and hand over a link to the card form with a
 * departure chosen. Streamable HTTP, stateless: every message is one POST,
 * answered with one JSON response. Nothing here writes: no assistant can
 * book, hold a bed or a seat, pay, send a message or see a bed's price; the
 * traveller finishes on the website, and the team confirms.
 */

/** Newest first: the version a client asks for if we speak it, else our newest. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;

const MAX_MESSAGE_BYTES = 16_384;

const SERVER_INFO = { name: "house-of-jars", title: "House of Jars Hostel, Vientiane", version: "1.1.0" };

interface RateLimiter {
  take(key: string): { allowed: boolean; retryAfterSeconds: number };
}

export interface McpDeps {
  readonly siteUrl: string;
  /** The site takes booking requests online (lib/booking/config.ts): check_availability is offered only then. */
  readonly onlineBooking: () => boolean;
  /** The very lookup /book and Shadow use: same checks, cache and limits. */
  readonly availability: AvailabilityDeps;
  /** Messages per client, before any tool runs. */
  readonly limiter: RateLimiter;
  /** Rides by card (lib/trips/config.ts): the trips tools are offered only when this says so and `trips` is given. */
  readonly tripsByCard?: () => boolean;
  /** The live catalogue, through the one cache and allowance GET /api/trips uses (lib/trips/handler.ts). */
  readonly trips?: TripsLookup;
}

export interface TripsLookup {
  /** Shadow's address and the property's key; null when either is not set. */
  readonly config: () => ShadowConfig | null;
  readonly lookup: CatalogueLookupDeps;
  readonly now?: () => number;
}

const stayInput = {
  type: "object",
  additionalProperties: false,
  properties: {
    check_in: { type: "string", format: "date", description: "Arrival date, YYYY-MM-DD." },
    check_out: { type: "string", format: "date", description: "Departure date, YYYY-MM-DD, after check_in." },
    guests: { type: "integer", minimum: 1, maximum: MAX_GUESTS, description: `Number of guests, 1 to ${MAX_GUESTS}.` },
  },
  required: ["check_in", "check_out", "guests"],
} as const;

const staySchema = z
  .strictObject({ check_in: z.iso.date(), check_out: z.iso.date(), guests: z.number().int().min(1).max(MAX_GUESTS) })
  .refine((stay) => stay.check_out > stay.check_in, { message: "check_out must be after check_in", path: ["check_out"] });

const tripsInput = {
  type: "object",
  additionalProperties: false,
  properties: {
    to: { type: "string", maxLength: 80, description: "Optional: only rides to this destination (part of its name, any case), e.g. \"Vang Vieng\"." },
  },
} as const;

const tripsSchema = z.strictObject({ to: z.string().max(80).optional() });

const tripLinkInput = {
  type: "object",
  additionalProperties: false,
  properties: {
    option_id: { type: "string", format: "uuid", description: "The departure's id, from the trips tool." },
    date: { type: "string", format: "date", description: "Optional: the travel date, YYYY-MM-DD, in the property's time." },
    travellers: {
      type: "integer",
      minimum: 1,
      maximum: MAX_TRAVELLERS,
      description: "Optional: how many are travelling (default 1); the trips tool says the house's limit.",
    },
  },
  required: ["option_id"],
} as const;

const tripLinkSchema = z.strictObject({
  option_id: z.guid(),
  date: z.iso.date().optional(),
  travellers: z.number().int().min(1).max(MAX_TRAVELLERS).optional(),
});

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

function tripTools() {
  return [
    {
      name: "trips",
      title: "Rides and prices",
      description:
        "The bus, minivan, train and other seats House of Jars sells, live from the house's booking system: every " +
        "departure with its times, its cash price at reception and its card price online, and its booking link; and the " +
        "rules (how far ahead, how many travellers, what happens to the card, the terms word for word). Anyone can book, " +
        "not only guests of the hostel. It only reads. Optional `to` keeps the rides to one destination.",
      inputSchema: tripsInput,
      // Live, like check_availability: the answer follows the house's booking system.
      annotations: { ...readOnly, idempotentHint: false, openWorldHint: true },
    },
    {
      name: "trip_booking_link",
      title: "Booking link for a ride",
      description:
        "A link to the House of Jars trips page with a departure (from the trips tool), and optionally the date and the " +
        "number of travellers, chosen; with a summary of the ride, both prices for that many travellers, the rules and " +
        "the terms. It checks the departure and the date against the live list. It books, holds and charges nothing: " +
        "the traveller opens the link, reads the terms, agrees and pays themself.",
      inputSchema: tripLinkInput,
      // Live, like check_availability: the answer follows the house's booking system.
      annotations: { ...readOnly, idempotentHint: false, openWorldHint: true },
    },
  ];
}

function tools(online: boolean, trips: boolean) {
  return [
    {
      name: "house_information",
      title: "About House of Jars",
      description:
        "Everything the House of Jars website says, as plain text: the hostel, its address and how to reach the team " +
        "(WhatsApp, phone, email), check-in and check-out, the pods and dorms, breakfast, house rules, getting there from " +
        "Wattay Airport, what is nearby, entry to Laos, and answers to common questions. Facts that come only from guest " +
        "reviews or general practice say so. Read this before answering a traveller's questions about the house.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      annotations: readOnly,
    },
    ...(online
      ? [
          {
            name: "check_availability",
            title: "Free beds for a stay",
            description:
              "Which beds are free at House of Jars for one stay, live from the house's booking system. It only reads: it " +
              "books nothing, holds nothing and shows no prices. Returns each room type with the fewest free beds across the " +
              "nights and whether it can be booked for that many guests (or why the stay can't be booked online), and a link " +
              "the traveller opens to see prices and send the booking request themselves.",
            inputSchema: stayInput,
            annotations: { ...readOnly, idempotentHint: false, openWorldHint: true },
          },
        ]
      : []),
    {
      name: "booking_link",
      title: "Booking link with the stay filled in",
      description: online
        ? "A link to the House of Jars booking page with the dates and number of guests filled in: the traveller sees the " +
          "free beds and prices there and sends the booking request themselves. Nothing is booked or paid until the team confirms."
        : "How the traveller books these dates directly with the house: its website doesn't take bookings online yet, so " +
          "this gives the booking page with the stay filled in and the team's WhatsApp and email, each with the request " +
          "written out ready to send; the team replies with what is free. Booking.com and Agoda come last, as alternatives.",
      inputSchema: stayInput,
      annotations: readOnly,
    },
    ...(trips ? tripTools() : []),
  ];
}

const messageSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

type Id = string | number;

const result = (id: Id, value: unknown) => json({ jsonrpc: "2.0", id, result: value });
const failure = (id: Id | null, code: number, message: string, status = 200) =>
  json({ jsonrpc: "2.0", id, error: { code, message } }, status);
const text = (value: string, isError = false) => ({ content: [{ type: "text", text: value }], isError });

type Stay = { check_in: string; check_out: string; guests: number };

/** The booking page at the free beds for a stay. */
export function bookingLink(siteUrl: string, stay: Stay): string {
  const query = new URLSearchParams({ check_in: stay.check_in, check_out: stay.check_out, guests: String(stay.guests) });
  return `${new URL(pages.book.path, `${siteUrl}/`)}?${query}`;
}

/**
 * Without online booking: booking direct first (the booking page with the
 * stay filled in, and WhatsApp and email with it written out, as the page
 * writes it: lib/booking/direct.ts), then the booking sites.
 */
function direct(siteUrl: string, stay: Stay): string {
  const links = directLinks(
    { checkIn: stay.check_in, nights: nightsBetween(stay.check_in, stay.check_out), guests: stay.guests },
    { whatsapp: whatsappUrl(), email: identity.contact.email.value },
  );
  return [
    `Book direct with the house. ${policies.directPrice.value} Its website doesn't take bookings online yet: the traveller sends these dates to the team, who reply with what is free. Nothing is booked until the team confirms.`,
    `- The booking page with this stay filled in, to send on WhatsApp or by email: ${bookingLink(siteUrl, stay)}#message`,
    `- WhatsApp, with the request ready to send: ${links.whatsapp}`,
    `- Email, with the request ready to send: ${links.email}`,
    `- Also on Booking.com (live prices and free beds): ${identity.links.booking.value}`,
    `- Also on Agoda (live prices and free beds): ${identity.links.agoda.value}`,
  ].join("\n");
}

/** Whether the trips tools are offered: rides by card configured, and a way to look the rides up. */
const tripsOffered = (deps: McpDeps) => Boolean(deps.trips && deps.tripsByCard?.());

/** What an assistant hears when the rides can't be read just now: calm, with the team's ways, never a stack of errors. */
function tripsOffline(reason: "off" | "busy"): string {
  const { whatsapp, email } = houseContacts();
  const why =
    reason === "busy"
      ? "The list of rides can't be read just now (the house's booking system is busy or out of reach); try again in a minute."
      : "Rides aren't sold by card on the website just now.";
  return `${why} The traveller can ask the team about rides, times and prices on WhatsApp (${whatsapp}) or by email (${email}), and pay cash at reception. Don't quote a price or a time from elsewhere.`;
}

type LiveTrips = { ok: true; catalogue: OpenCatalogue } | { ok: false; text: string };

async function liveTrips(deps: McpDeps): Promise<LiveTrips> {
  const config = deps.trips?.config();
  if (!deps.trips || !config) return { ok: false, text: tripsOffline("off") };
  const result = await catalogueFor(config, deps.trips.lookup);
  if (!result.ok) return { ok: false, text: tripsOffline(result.error === "not_configured" ? "off" : "busy") };
  if (!result.catalogue.online || result.catalogue.routes.length === 0) return { ok: false, text: tripsOffline("off") };
  return { ok: true, catalogue: result.catalogue };
}

const issuesOf = (error: z.ZodError) => error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ");

async function tripsTool(args: unknown, deps: McpDeps) {
  const input = tripsSchema.safeParse(args ?? {});
  if (!input.success) return text(`Invalid input: ${issuesOf(input.error)}`, true);
  const live = await liveTrips(deps);
  if (!live.ok) return text(live.text);
  return text(describeTrips(live.catalogue, deps.siteUrl, houseContacts(), { to: input.data.to, level: 2 }));
}

async function tripLinkTool(args: unknown, deps: McpDeps) {
  const input = tripLinkSchema.safeParse(args ?? {});
  if (!input.success) return text(`Invalid input: ${issuesOf(input.error)}`, true);
  const live = await liveTrips(deps);
  if (!live.ok) return text(live.text);
  const { catalogue } = live;
  const { option_id: optionId, date } = input.data;
  const travellers = input.data.travellers ?? 1;
  const found = findOption(catalogue, optionId);
  if (!found) {
    return text(
      `No departure with the id ${optionId} is sold by card just now. Use the trips tool for the current departures and their ids.`,
      true,
    );
  }
  const { route, option } = found;
  const { rules, timezone } = catalogue;
  const now = deps.trips?.now?.() ?? Date.now();
  const first = firstBookableDate(option, rules, timezone, now);
  const last = lastBookableDate(rules, timezone, now);
  const window = first
    ? `The first date this departure can be booked by card is ${first}; the last is ${last}.`
    : "No date in the house's window can be booked by card for this departure just now: ask the team.";
  const { whatsapp, email } = houseContacts();

  const dateFits = !date || canBook(date, option, rules, timezone, now);
  if (travellers > rules.max_travellers) {
    return text(
      `Card booking takes 1 to ${rules.max_travellers} travellers. For a group of ${travellers}, the traveller can ask the team on WhatsApp (${whatsapp}) or by email (${email}). Link for fewer travellers: ${tripBookingUrl(deps.siteUrl, option.id, dateFits ? date : null)}`,
    );
  }
  if (date && !dateFits) {
    return text(
      `${date} can't be booked by card for this departure: a seat must be booked at least ${durationText(rules.cutoff_hours * 60)} before the pick-up (or the departure, when it has no pick-up time), never for the same day, and at most ${rules.window_days} days ahead, in the property's time (${timezone}). ${window} Link without a date, where the traveller chooses one: ${tripBookingUrl(deps.siteUrl, option.id, null, travellers)}`,
    );
  }

  const link = tripBookingUrl(deps.siteUrl, option.id, date, travellers);
  return text(
    [
      `Booking link (the card form with this departure${date ? ", the date" : ""}${travellers > 1 ? " and the travellers" : ""} chosen): ${link}`,
      "",
      `- Route: ${routeName(route)}${route.note ? `. ${route.note}` : ""}`,
      `- Departure: ${option.label}. ${timesText(option)} (${timezone} time)`,
      date ? `- Date: ${date}` : `- Date: not chosen; the traveller chooses it on the form. ${window}`,
      `- Pick-up place: ${catalogue.pickup_place}`,
      ...priceLines(option, travellers),
      "",
      "Rules:",
      ...tripRulesLines(catalogue, deps.siteUrl, houseContacts()),
      "",
      "Nothing is booked, held or paid yet: the traveller opens the link, reads the terms, agrees and pays themself on the payment company's page, and the team confirms the seat.",
    ].join("\n"),
  );
}

async function callTool(name: string, args: unknown, client: string, deps: McpDeps) {
  const online = deps.onlineBooking();
  switch (name) {
    case "trips":
      return tripsOffered(deps) ? tripsTool(args, deps) : null;
    case "trip_booking_link":
      return tripsOffered(deps) ? tripLinkTool(args, deps) : null;
    case "house_information":
      return text(buildLlmsFullTxt(deps.siteUrl, { onlineBooking: online }));
    case "booking_link": {
      const stay = staySchema.safeParse(args ?? {});
      if (!stay.success) return text(`Invalid stay: ${stay.error.issues.map((issue) => issue.message).join("; ")}`, true);
      if (!online) return text(direct(deps.siteUrl, stay.data));
      return text(
        `${bookingLink(deps.siteUrl, stay.data)}\n\nThe traveller opens it to see free beds and prices and sends the booking request themselves; the team confirms it.`,
      );
    }
    case "check_availability": {
      if (!online) return text("Online booking isn't open: use booking_link, or Booking.com and Agoda for live availability.", true);
      const outcome = await availabilityChecker(deps.availability, client)(args ?? {});
      if (outcome.isError) return text(outcome.content, true);
      const stay = staySchema.safeParse(args);
      const link = stay.success ? bookingLink(deps.siteUrl, stay.data) : null;
      return text(link ? `${outcome.content}\n\nBooking page with this stay filled in: ${link}` : outcome.content);
    }
    default:
      return null;
  }
}

async function answer(message: z.output<typeof messageSchema>, client: string, deps: McpDeps): Promise<Response> {
  const id = message.id!;
  switch (message.method) {
    case "initialize": {
      const asked = message.params?.protocolVersion;
      const version = PROTOCOL_VERSIONS.find((known) => known === asked) ?? PROTOCOL_VERSIONS[0];
      return result(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          `${identity.fullName.value}: a calm dorm hostel in central Vientiane, Laos. Read house_information for the facts. ` +
          "Assistants can look things up and give the traveller a booking link, but can't book: the traveller sends the " +
          "request themselves (on the website, or on WhatsApp or by email) and the team confirms it. Booking direct with the " +
          `house comes first: ${policies.directPrice.value.charAt(0).toLowerCase()}${policies.directPrice.value.slice(1)} ` +
          "Never quote a price that isn't on the house's own pages or booking sites." +
          (tripsOffered(deps)
            ? " Rides (bus, minivan, train): the trips tool lists them live with both prices, cash at reception (lower, " +
              "the house's preference) and card online; trip_booking_link gives the traveller the card form with a departure " +
              "chosen, where they agree to the terms and pay themself."
            : ""),
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: tools(deps.onlineBooking(), tripsOffered(deps)) });
    case "tools/call": {
      const name = message.params?.name;
      if (typeof name !== "string") return failure(id, -32602, "params.name is required");
      const called = await callTool(name, message.params?.arguments, client, deps);
      return called ? result(id, called) : failure(id, -32602, `Unknown tool: ${name}`);
    }
    default:
      return failure(id, -32601, `Method not found: ${message.method}`);
  }
}

/** POST /api/mcp: one JSON-RPC message in, one response out. */
export function createMcpHandler(deps: McpDeps) {
  return async function POST(request: Request): Promise<Response> {
    const refused = rejectCrossSite(request, deps.siteUrl);
    if (refused) return refused;

    const version = request.headers.get("mcp-protocol-version");
    if (version !== null && !(PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
      return failure(null, -32600, `Unsupported MCP-Protocol-Version: ${version}`, 400);
    }

    const client = clientKey(request.headers);
    const allowed = deps.limiter.take(client);
    if (!allowed.allowed) {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Too many requests" } }, 429, {
        "retry-after": String(allowed.retryAfterSeconds),
      });
    }

    const body = await readJsonBody(request, MAX_MESSAGE_BYTES);
    if (!body.ok) return failure(null, -32700, body.status === 413 ? "Message too large" : "Parse error", body.status);
    if (Array.isArray(body.value)) return failure(null, -32600, "Batches are not supported", 400);
    const message = messageSchema.safeParse(body.value);
    if (!message.success) return failure(null, -32600, "Invalid request", 400);

    // A notification (no id) or a response from the client: accepted, nothing to say.
    if (message.data.id === undefined) return new Response(null, { status: 202 });
    return answer(message.data, client, deps);
  };
}

/** Anything but POST: this server keeps no stream and no session. */
export function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
