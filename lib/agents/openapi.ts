import { identity } from "@/content/identity";
import { MAX_GUESTS } from "../booking/types";

/**
 * /openapi.json: the website's public, read-only API, described for AI
 * assistants and tools that read OpenAPI. The free-beds lookup is the one
 * the booking page itself uses (same checks and limits); the MCP server is
 * the richer door (lib/agents/mcp.ts). Booking requests are not listed: the
 * traveller sends those on the website. Where the house sells rides by card,
 * the rides' catalogue (GET /api/trips, the one the trips page reads) is
 * listed too; a trip booking is not: the traveller agrees to the terms and
 * pays on the website.
 */

const deskPrice = {
  type: "object",
  required: ["amount", "currency"],
  properties: {
    amount: { type: "integer", description: "In the currency's smallest unit: whole kip (LAK) and dong (VND); hundredths of baht (THB), riel (KHR) and dollars (USD)." },
    currency: { type: "string", enum: ["LAK", "THB", "VND", "KHR", "USD"] },
  },
} as const;

const clock = { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" } as const;

/** The open catalogue (lib/trips/types.ts, OpenCatalogue), and the answer in every other case. */
const tripSchemas = {
  OpenTripCatalogue: {
    type: "object",
    required: ["online", "test", "timezone", "rules", "pickup_place", "seller", "terms", "routes"],
    properties: {
      online: { const: true },
      test: { type: "boolean", description: "True only on previews: payments go to a test bank and no money moves." },
      timezone: { type: "string", description: "The property's IANA time zone; every time and date is in it." },
      rules: {
        type: "object",
        required: ["cutoff_hours", "window_days", "max_travellers", "pay_minutes", "answer_minutes", "answer_from", "answer_until"],
        properties: {
          cutoff_hours: { type: "integer", description: "Book at least this long before the pick-up (or the departure without one); never the same day." },
          window_days: { type: "integer", description: "At most this many days ahead." },
          max_travellers: { type: "integer", description: "1 to this many travellers per booking." },
          pay_minutes: { type: "integer", description: "How long the traveller has on the payment page." },
          answer_minutes: { type: "integer", description: "The team answers within this many minutes, counted between answer_from and answer_until." },
          answer_from: clock,
          answer_until: clock,
        },
      },
      pickup_place: { type: "string" },
      seller: {
        type: "object",
        properties: { name: { type: ["string", "null"] }, statement: { type: ["string", "null"] } },
        description: "Who takes the card payment (legal name) and what the card statement shows.",
      },
      terms: {
        type: "object",
        required: ["version", "lines"],
        properties: { version: { type: "string" }, lines: { type: "array", items: { type: "string" }, description: "The terms the traveller agrees to, word for word." } },
      },
      routes: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "kind", "region", "from", "to", "note", "options"],
          properties: {
            id: { type: "string", format: "uuid" },
            kind: { type: ["string", "null"], enum: ["bus", "train", "tour", null] },
            region: { type: ["string", "null"] },
            from: { type: "string" },
            to: { type: "string" },
            note: { type: ["string", "null"] },
            options: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "label", "pickup", "departs", "arrives", "arrives_days", "desk", "price"],
                properties: {
                  id: { type: "string", format: "uuid", description: "The departure's id, for the booking link's option parameter." },
                  label: { type: "string", description: "The vehicle or class." },
                  pickup: { ...clock, type: ["string", "null"], description: "Collected at pickup_place; null: the team says when." },
                  departs: clock,
                  arrives: { ...clock, type: ["string", "null"] },
                  arrives_days: { type: "integer", description: "0 the same day, 1 the next day." },
                  desk: { ...deskPrice, description: "The cash price at reception for one traveller: the lower price." },
                  price: { type: "integer", description: "The card price online for one traveller, in US cents: costs more than cash." },
                },
              },
            },
          },
        },
      },
    },
  },
  ClosedTripCatalogue: {
    type: "object",
    required: ["online"],
    properties: { online: { const: false } },
    description: "Rides can't be booked by card just now (not sold online, the booking system out of reach or busy, or this client asking too often): ask the team on WhatsApp or by email.",
  },
} as const;

export function openApiDocument(siteUrl: string, onlineBooking: boolean, tripsByCard = false) {
  const date = (description: string) => ({ in: "query", required: true, schema: { type: "string", format: "date" }, description });
  const tripsPath = {
    "/api/trips": {
      get: {
        operationId: "listTrips",
        summary: "Rides and prices",
        description:
          "The bus, minivan, train and other seats the house sells by card, live from its booking system (reused for a minute): " +
          "each departure's times, its cash price at reception (lower; the house prefers it) and its card price online in US " +
          "dollars (costs more). Reads only. Book through the link in info.description; the traveller agrees to the terms and pays themself.",
        responses: {
          "200": {
            description: "The open catalogue, or { \"online\": false } in every case where rides can't be booked by card.",
            content: {
              "application/json": {
                schema: { oneOf: [{ $ref: "#/components/schemas/OpenTripCatalogue" }, { $ref: "#/components/schemas/ClosedTripCatalogue" }] },
              },
            },
          },
          "403": { description: "A browser on another site asked (its Origin or Sec-Fetch-Site said so)." },
        },
      },
    },
  } as const;
  return {
    openapi: "3.1.0",
    info: {
      title: `${identity.fullName.value}: public API`,
      version: "1.0.0",
      description:
        `Read-only doors for assistants acting for a traveller. Facts: ${siteUrl}/llms-full.txt. ` +
        `Booking: send the traveller to ${siteUrl}/book?check_in=YYYY-MM-DD&check_out=YYYY-MM-DD&guests=N, where they ` +
        "send the request themselves; nothing is booked or paid until the team confirms." +
        (tripsByCard
          ? ` Rides: GET /api/trips lists them with both prices; send the traveller to ${siteUrl}/trips?option=<departure id>&date=YYYY-MM-DD&travellers=N#card, ` +
            "which opens the card form with that departure, date and number of travellers chosen (date and travellers may be left out). " +
            "The traveller reads the terms, agrees and pays there themself; the card is held, not charged, until the team confirms the seat."
          : ""),
      contact: { email: identity.contact.email.value, url: `${siteUrl}/` },
    },
    servers: [{ url: siteUrl }],
    paths: {
      "/api/availability": {
        get: {
          operationId: "checkAvailability",
          summary: "Free beds for one stay",
          description: onlineBooking
            ? "Which room types have beds free on every night of the stay, live from the house's booking system, with prices where the house has set them. Reads only: nothing is held."
            : "Online booking isn't open yet: this answers 503 not_configured. Use Booking.com or Agoda, or message the team on WhatsApp or by email.",
          parameters: [
            { name: "check_in", ...date("Arrival date, YYYY-MM-DD.") },
            { name: "check_out", ...date("Departure date, YYYY-MM-DD, after check_in.") },
            { name: "guests", in: "query", required: true, schema: { type: "integer", minimum: 1, maximum: MAX_GUESTS }, description: "Number of guests." },
          ],
          responses: {
            "200": { description: "The stay, the house's limits, and each room type's free beds per night." },
            "400": { description: "The stay isn't valid (issues say why)." },
            "429": { description: "Too many lookups from this client: wait for retry-after seconds." },
            "503": { description: "Online booking isn't open (not_configured), or the booking system is busy." },
          },
        },
      },
      ...(tripsByCard ? tripsPath : {}),
      "/api/mcp": {
        post: {
          operationId: "mcp",
          summary: "Model Context Protocol server (Streamable HTTP, stateless)",
          description:
            "JSON-RPC 2.0 messages per the Model Context Protocol. Tools: house_information, " +
            (onlineBooking ? "check_availability, " : "") +
            "booking_link" +
            (tripsByCard ? ", trips (the rides with both prices) and trip_booking_link (the card form with a departure chosen)" : "") +
            ". All read-only; no sign-in.",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } },
          responses: {
            "200": { description: "The JSON-RPC response." },
            "202": { description: "A notification, accepted." },
            "429": { description: "Too many messages from this client." },
          },
        },
      },
    },
    ...(tripsByCard ? { components: { schemas: tripSchemas } } : {}),
  } as const;
}
