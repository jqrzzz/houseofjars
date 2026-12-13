import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FAKE_TRIP_ROUTES, startFakeShadow, type FakeShadow } from "@/test/fake-shadow";
import { createAvailabilityCache } from "../booking/cache";
import { createLookupLimiters } from "../booking/limits";
import { addDays } from "../dates";
import { createRateLimiter } from "../rate-limit";
import { createCatalogueCache } from "../trips/cache";
import { createCatalogueLimiters } from "../trips/limits";
import { bookingLink, createMcpHandler, methodNotAllowed, PROTOCOL_VERSIONS, type McpDeps } from "./mcp";

const siteUrl = "https://thehouseofjars.com";
// Saturday 26 September 2026, midday in Vientiane.
const NOW = Date.UTC(2026, 8, 26, 5);
const TODAY = "2026-09-26";

let fake: FakeShadow;
beforeAll(async () => {
  fake = await startFakeShadow({ now: () => NOW });
});
afterAll(async () => {
  await fake.close();
});

function handler(overrides: Partial<McpDeps> & { online?: boolean } = {}) {
  const online = overrides.online ?? false;
  return createMcpHandler({
    siteUrl,
    onlineBooking: () => online,
    availability: {
      config: () => (online ? { apiUrl: fake.url, key: fake.key } : null),
      cache: createAvailabilityCache(() => NOW),
      limiters: createLookupLimiters(() => NOW),
      now: () => NOW,
    },
    limiter: createRateLimiter({ capacity: 100, refillMs: 1_000 }),
    ...overrides,
  });
}

let nextId = 1;
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${siteUrl}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-real-ip": "203.0.113.9", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const call = (method: string, params?: Record<string, unknown>) => post({ jsonrpc: "2.0", id: nextId++, method, ...(params ? { params } : {}) });

async function rpc(response: Response) {
  expect(response.headers.get("content-type")).toContain("application/json");
  return (await response.json()) as { id: unknown; result?: Record<string, unknown>; error?: { code: number; message: string } };
}

const toolText = (result: Record<string, unknown> | undefined) => (result!.content as { type: string; text: string }[])[0]!.text;

describe("the MCP server for AI assistants", () => {
  it("introduces itself and agrees on a protocol version", async () => {
    const reply = await rpc(await handler()(call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })));
    expect(reply.result).toMatchObject({
      protocolVersion: "2025-06-18",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "house-of-jars" },
    });
    const newer = await rpc(await handler()(call("initialize", { protocolVersion: "2099-01-01" })));
    expect(newer.result!.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it("offers free beds only when the site takes bookings online, and every tool only reads", async () => {
    const offline = await rpc(await handler()(call("tools/list")));
    const online = await rpc(await handler({ online: true })(call("tools/list")));
    const names = (reply: Awaited<ReturnType<typeof rpc>>) => (reply.result!.tools as { name: string }[]).map((tool) => tool.name);
    expect(names(offline)).toEqual(["house_information", "booking_link"]);
    expect(names(online)).toEqual(["house_information", "check_availability", "booking_link"]);
    for (const tool of online.result!.tools as { annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[]) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
  });

  it("tells the house's facts", async () => {
    const reply = await rpc(await handler()(call("tools/call", { name: "house_information", arguments: {} })));
    expect(reply.result!.isError).toBe(false);
    expect(toolText(reply.result)).toContain("House of Jars");
    expect(toolText(reply.result)).toContain("Check-in from 14:00");
  });

  it("gives the booking page at the free beds when booking is online, otherwise booking direct first, then the booking sites", async () => {
    const stay = { check_in: "2026-10-10", check_out: "2026-10-12", guests: 2 };
    const online = await rpc(await handler({ online: true })(call("tools/call", { name: "booking_link", arguments: stay })));
    expect(toolText(online.result).split("\n")[0]).toBe(`${siteUrl}/book?check_in=2026-10-10&check_out=2026-10-12&guests=2`);
    expect(bookingLink(siteUrl, stay)).toBe(`${siteUrl}/book?check_in=2026-10-10&check_out=2026-10-12&guests=2`);

    const offline = toolText((await rpc(await handler()(call("tools/call", { name: "booking_link", arguments: stay })))).result);
    expect(offline.startsWith("Book direct with the house.")).toBe(true);
    expect(offline).toContain(`${siteUrl}/book?check_in=2026-10-10&check_out=2026-10-12&guests=2#message`);
    expect(offline).toMatch(/https:\/\/wa\.me\/\d+\?text=/);
    expect(offline).toContain("mailto:");
    expect(decodeURIComponent(offline)).toContain("2 beds from Saturday 10 October 2026 to Monday 12 October 2026 (2 nights)");
    // The booking sites come after the house's own ways.
    expect(offline.indexOf("booking.com")).toBeGreaterThan(offline.indexOf("wa.me"));
    expect(offline).toContain("agoda");
  });

  it("refuses a stay that makes no sense, as a tool error the assistant can read", async () => {
    const reply = await rpc(
      await handler()(call("tools/call", { name: "booking_link", arguments: { check_in: "2026-10-12", check_out: "2026-10-10", guests: 1 } })),
    );
    expect(reply.result!.isError).toBe(true);
    expect(toolText(reply.result)).toContain("check_out must be after check_in");
  });

  it("looks up free beds through the booking form's own path, without prices, with the link to book", async () => {
    const stay = { check_in: addDays(TODAY, 7), check_out: addDays(TODAY, 9), guests: 1 };
    const reply = await rpc(await handler({ online: true })(call("tools/call", { name: "check_availability", arguments: stay })));
    expect(reply.result!.isError).toBe(false);
    const content = toolText(reply.result);
    const facts = JSON.parse(content.split("\n\n")[0]!) as Record<string, unknown>;
    expect(facts).toMatchObject({ check_in: stay.check_in, check_out: stay.check_out, guests: 1 });
    expect(content).not.toMatch(/"price"/);
    expect(content).toContain(`${siteUrl}/book?check_in=${stay.check_in}&check_out=${stay.check_out}&guests=1`);
  });

  it("answers unknown methods and tools as JSON-RPC errors", async () => {
    expect((await rpc(await handler()(call("resources/list")))).error!.code).toBe(-32601);
    expect((await rpc(await handler()(call("tools/call", { name: "book_now", arguments: {} })))).error!.code).toBe(-32602);
  });

  it("accepts notifications without a reply, and refuses batches and malformed messages", async () => {
    expect((await handler()(post({ jsonrpc: "2.0", method: "notifications/initialized" }))).status).toBe(202);
    expect((await handler()(post([{ jsonrpc: "2.0", id: 1, method: "ping" }]))).status).toBe(400);
    expect((await handler()(post("{not json"))).status).toBe(400);
    expect((await handler()(post({ id: 1, method: "ping" }))).status).toBe(400);
  });

  it("keeps browsers on other sites out, and speaks only the versions it knows", async () => {
    expect((await handler()(post({ jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await handler()(post({ jsonrpc: "2.0", id: 1, method: "ping" }, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await handler()(post({ jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "1999-01-01" }))).status).toBe(400);
    expect((await handler()(post({ jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "2025-06-18" }))).status).toBe(200);
  });

  it("limits how fast one client can ask", async () => {
    const strict = handler({ limiter: createRateLimiter({ capacity: 1, refillMs: 60_000 }) });
    expect((await strict(call("ping"))).status).toBe(200);
    const limited = await strict(call("ping"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
  });

  it("keeps no stream or session: anything but POST is refused", () => {
    const response = methodNotAllowed();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});

describe("rides for AI assistants", () => {
  // Sunday 13 December 2026, midday in Vientiane.
  const TRIPS_NOW = Date.UTC(2026, 11, 13, 5);
  const minivan = FAKE_TRIP_ROUTES[0]!.options[0]!;
  const sleeper = FAKE_TRIP_ROUTES[1]!.options[0]!;
  let rides: FakeShadow;
  beforeAll(async () => {
    rides = await startFakeShadow({ now: () => TRIPS_NOW });
  });
  afterAll(async () => {
    await rides.close();
  });

  function tripsHandler(options: { tripsByCard?: boolean; configured?: boolean; perInstance?: number } = {}) {
    const limiters = createCatalogueLimiters(() => TRIPS_NOW);
    return handler({
      online: true,
      tripsByCard: () => options.tripsByCard ?? true,
      trips: {
        config: () => (options.configured === false ? null : { apiUrl: rides.url, key: rides.key }),
        lookup: {
          cache: createCatalogueCache(() => TRIPS_NOW),
          limiters:
            options.perInstance === 0 ? { perInstance: { take: () => ({ allowed: false, retryAfterSeconds: 60 }) } } : limiters,
          testAllowed: () => false,
        },
        now: () => TRIPS_NOW,
      },
    });
  }
  const tool = async (h: ReturnType<typeof handler>, name: string, args: Record<string, unknown>) =>
    (await rpc(await h(call("tools/call", { name, arguments: args })))).result!;

  it("offers the trips tools only when rides are sold by card, and they only read", async () => {
    const names = async (h: ReturnType<typeof handler>) =>
      ((await rpc(await h(call("tools/list")))).result!.tools as { name: string }[]).map((t) => t.name);
    expect(await names(tripsHandler())).toEqual(["house_information", "check_availability", "booking_link", "trips", "trip_booking_link"]);
    expect(await names(tripsHandler({ tripsByCard: false }))).toEqual(["house_information", "check_availability", "booking_link"]);
    expect(await names(handler({ online: true }))).toEqual(["house_information", "check_availability", "booking_link"]);
    const listed = (await rpc(await tripsHandler()(call("tools/list")))).result!.tools as { name: string; annotations: Record<string, boolean> }[];
    for (const t of listed.filter((t) => t.name.startsWith("trip"))) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    // Not offered, not answered.
    expect((await rpc(await tripsHandler({ tripsByCard: false })(call("tools/call", { name: "trips", arguments: {} })))).error!.code).toBe(-32602);
  });

  it("mentions the rides in its instructions only when it offers them", async () => {
    const instructions = async (h: ReturnType<typeof handler>) =>
      (await rpc(await h(call("initialize", { protocolVersion: "2025-06-18" })))).result!.instructions as string;
    expect(await instructions(tripsHandler())).toContain("trip_booking_link");
    expect(await instructions(handler())).not.toContain("trip");
  });

  it("lists the rides live, with both prices and their links, and keeps to one destination when asked", async () => {
    const all = await tool(tripsHandler(), "trips", {});
    expect(all.isError).toBe(false);
    const text = toolText(all);
    expect(text).toContain("## Laos");
    expect(text).toContain("Cash at reception ₭200,000; by card $16.");
    expect(text).toContain(`${siteUrl}/trips?option=${minivan.id}#card`);
    expect(text).toContain("Anyone can book, not only guests staying at the house.");
    const pakse = toolText(await tool(tripsHandler(), "trips", { to: "pakse" }));
    expect(pakse).toContain("Vientiane to Pakse");
    expect(pakse).not.toContain("Vientiane to Vang Vieng");
    expect((await tool(tripsHandler(), "trips", { from: "x" })).isError).toBe(true);
  });

  it("answers calmly, with the team's ways, when the rides can't be read", async () => {
    for (const h of [tripsHandler({ configured: false }), tripsHandler({ perInstance: 0 })]) {
      const reply = await tool(h, "trips", {});
      expect(reply.isError).toBe(false);
      expect(toolText(reply)).toMatch(/https:\/\/wa\.me\/\d+/);
      expect(toolText(reply)).not.toContain("₭");
    }
    expect(toolText(await tool(tripsHandler({ perInstance: 0 }), "trip_booking_link", { option_id: minivan.id }))).toContain("try again in a minute");
  });

  it("gives the card form with a departure, date and travellers chosen, with both prices for them, the rules and the terms", async () => {
    const reply = await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, date: "2026-12-20", travellers: 2 });
    expect(reply.isError).toBe(false);
    const text = toolText(reply);
    expect(text.split("\n")[0]).toBe(
      `Booking link (the card form with this departure, the date and the travellers chosen): ${siteUrl}/trips?option=${minivan.id}&date=2026-12-20&travellers=2#card`,
    );
    expect(text).toContain("- Route: Vientiane to Vang Vieng");
    expect(text).toContain("- Departure: Minivan. Pick-up 08:30, departs 09:00, arrives about 11:00 (Asia/Vientiane time)");
    expect(text).toContain("- Pick-up place: House of Jars reception");
    expect(text).toContain("- Cash at reception: ₭400,000 for 2 travellers (₭200,000 each).");
    expect(text).toContain("- By card online: $32 for 2 travellers ($16 each), in US dollars.");
    expect(text).toContain("The terms the traveller agrees to before paying, word for word:");
    expect(text).toContain("the traveller opens the link, reads the terms, agrees and pays themself");
  });

  it("leaves the date to the traveller when none is given, and says which dates can be booked", async () => {
    const text = toolText(await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id }));
    expect(text).toContain(`${siteUrl}/trips?option=${minivan.id}#card`);
    expect(text).toContain("- Date: not chosen; the traveller chooses it on the form. The first date this departure can be booked by card is 2026-12-15; the last is 2027-02-11.");
  });

  it("explains a date the house can't take, and offers the link without it", async () => {
    for (const date of ["2026-12-13", "2026-12-14", "2027-03-01"]) {
      const reply = await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, date });
      expect(reply.isError).toBe(false);
      const text = toolText(reply);
      expect(text).toContain(`${date} can't be booked by card for this departure: a seat must be booked at least 24 hours before the pick-up`);
      expect(text).toContain("The first date this departure can be booked by card is 2026-12-15; the last is 2027-02-11.");
      expect(text).toContain(`${siteUrl}/trips?option=${minivan.id}#card`);
    }
    // The sleeping bus leaves at 20:00: tomorrow evening is more than 24 hours away.
    expect(toolText(await tool(tripsHandler(), "trip_booking_link", { option_id: sleeper.id, date: "2026-12-14" }))).toMatch(/^Booking link/);
  });

  it("refuses a departure it doesn't know and too many travellers, inventing nothing", async () => {
    const unknown = await tool(tripsHandler(), "trip_booking_link", { option_id: "00000000-0000-4000-8000-000000000000" });
    expect(unknown.isError).toBe(true);
    expect(toolText(unknown)).toContain("No departure with the id 00000000-0000-4000-8000-000000000000 is sold by card just now.");
    expect(toolText(unknown)).not.toContain("₭");
    const group = toolText(await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, travellers: 20 }));
    expect(group).toContain("Card booking takes 1 to 12 travellers.");
    // The link for fewer travellers keeps a date the house takes, and drops one it doesn't.
    const groupLater = toolText(await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, date: "2026-12-20", travellers: 20 }));
    expect(groupLater).toContain(`${siteUrl}/trips?option=${minivan.id}&date=2026-12-20#card`);
    const groupToday = toolText(await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, date: "2026-12-13", travellers: 20 }));
    expect(groupToday).toContain(`${siteUrl}/trips?option=${minivan.id}#card`);
    expect(groupToday).not.toContain("date=");
    expect((await tool(tripsHandler(), "trip_booking_link", { option_id: "not-a-uuid" })).isError).toBe(true);
    expect((await tool(tripsHandler(), "trip_booking_link", { option_id: minivan.id, date: "20/12/2026" })).isError).toBe(true);
    expect((await tool(tripsHandler(), "trip_booking_link", {})).isError).toBe(true);
  });
});

describe("the API description", async () => {
  const { openApiDocument } = await import("./openapi");

  it("describes the read-only doors, and no way to book", () => {
    const document = openApiDocument(siteUrl, false);
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths)).toEqual(["/api/availability", "/api/mcp"]);
    expect(JSON.stringify(document)).not.toContain("/api/booking");
    expect(JSON.stringify(document)).not.toContain("/api/inquiry");
    expect(document.paths["/api/availability"].get.description).toContain("not_configured");
    expect(openApiDocument(siteUrl, true).paths["/api/mcp"].post.description).toContain("check_availability");
    expect(JSON.stringify(document)).not.toContain("/api/trips");
    expect(document).not.toHaveProperty("components");
  });

  it("describes the rides, read-only, and the link to book one, only when rides are sold by card", () => {
    const document = openApiDocument(siteUrl, true, true);
    expect(Object.keys(document.paths)).toEqual(["/api/availability", "/api/trips", "/api/mcp"]);
    const trips = (document.paths as Record<string, { get?: { responses: Record<string, unknown> } }>)["/api/trips"]!;
    expect(Object.keys(trips)).toEqual(["get"]);
    expect(JSON.stringify(trips.get!.responses["200"])).toContain("#/components/schemas/ClosedTripCatalogue");
    expect(document.info.description).toContain(`${siteUrl}/trips?option=<departure id>&date=YYYY-MM-DD&travellers=N#card`);
    expect(document.paths["/api/mcp"].post.description).toContain("trip_booking_link");
    expect(JSON.stringify(document)).not.toContain("/api/trips/booking");
    expect(JSON.stringify(document)).not.toMatch(/mark-?up|%/i);
  });
});
