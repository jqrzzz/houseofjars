import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FAKE_TRIP_ROUTES, startFakeShadow, type FakeShadow } from "@/test/fake-shadow";
import { createCatalogueCache } from "./cache";
import { createCatalogueHandler, createTripBookingHandler, createTripStatusHandler } from "./handler";
import { TRIP_BOOKING_LIMITS, createCatalogueLimiters, createStatusLimiter, createTripBookingGate } from "./limits";
import { tripText } from "./text";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Sunday 13 December 2026, midday in Vientiane.
const START = Date.UTC(2026, 11, 13, 5);
const minivan = FAKE_TRIP_ROUTES[0]!.options[0]!;
const siteUrl = "https://www.houseofjars.la";

let fake: FakeShadow;
let time = START;
const clock = () => time;

beforeAll(async () => {
  fake = await startFakeShadow({ now: clock });
});
afterAll(async () => {
  await fake.close();
});
beforeEach(() => {
  fake.reset();
  time = START;
});

/** The three routes, sharing a cache and the instance's allowance, as app/api/trips/* wires them. */
function site(overrides: { configured?: boolean; key?: string; testAllowed?: boolean; fetch?: typeof fetch } = {}) {
  const logs: string[] = [];
  const limiters = createCatalogueLimiters(clock);
  const shared = {
    config: () => (overrides.configured === false ? null : { apiUrl: fake.url, key: overrides.key ?? fake.key }),
    testAllowed: () => overrides.testAllowed ?? false,
    cache: createCatalogueCache(clock),
    siteUrl,
    now: clock,
    log: (m: string) => logs.push(m),
    fetch: overrides.fetch,
  };
  return {
    logs,
    catalogue: createCatalogueHandler({ ...shared, limiters }),
    book: createTripBookingHandler({ ...shared, limiters, gate: createTripBookingGate(clock) }),
    status: createTripStatusHandler({ ...shared, limiter: createStatusLimiter(clock) }),
  };
}

const headers = (more: HeadersInit = {}) => ({ "x-forwarded-for": "203.0.113.9", "sec-fetch-site": "same-origin", ...more });

const getCatalogue = (more: HeadersInit = {}) => new Request("http://localhost/api/trips", { headers: headers(more) });

let refs = 0;
const newRef = () => `7c9e6679-7425-40de-944b-${String(++refs).padStart(12, "0")}`;

const booking = (more: Record<string, unknown> = {}) => ({
  client_ref: newRef(),
  option_id: minivan.id,
  date: "2026-12-20",
  travellers: 2,
  name: "Mai",
  email: "mai@example.com",
  phone: null,
  staying: true,
  note: null,
  unit_price: minivan.price,
  terms_version: fake.tripTermsVersion(),
  agree: true,
  ...more,
});

function post(body: unknown, more: HeadersInit = {}) {
  return new Request("http://localhost/api/trips/booking", {
    method: "POST",
    headers: headers({ "content-type": "application/json", origin: siteUrl, ...more }),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const getStatus = (id: string, more: HeadersInit = {}) =>
  new Request(`http://localhost/api/trips/booking/${id}`, { headers: headers(more) });

describe("GET /api/trips", () => {
  it("gives the page the catalogue while Shadow sells trips online", async () => {
    const { catalogue } = site();
    const response = await catalogue(getCatalogue());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      online: true,
      test: false,
      timezone: "Asia/Vientiane",
      seller: { name: "House of Jars Co., Ltd.", statement: "HOUSEOFJARS TRIPS" },
      terms: { version: fake.tripTermsVersion() },
    });
    expect(body.routes.map((r: { to: string }) => r.to)).toEqual(["Vang Vieng", "Pakse", "Udon Thani"]);
    expect(body.routes[2].options[0].desk).toEqual({ amount: 25_000, currency: "THB" });
  });

  it("is { online: false } when not configured, off, unreachable, refused or in test mode", async () => {
    expect(await (await site({ configured: false }).catalogue(getCatalogue())).json()).toEqual({ online: false });

    fake.state.tripsOnline = false;
    expect(await (await site().catalogue(getCatalogue())).json()).toEqual({ online: false });
    fake.reset();

    fake.state.tripsTest = true;
    expect(await (await site().catalogue(getCatalogue())).json()).toEqual({ online: false });
    expect(await (await site({ testAllowed: true }).catalogue(getCatalogue())).json()).toMatchObject({ online: true, test: true });
    fake.reset();

    for (const mode of ["not_configured", "rate_limited", "server_error", "malformed"] as const) {
      fake.state.mode = mode;
      const response = await site().catalogue(getCatalogue());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ online: false });
    }
    fake.reset();

    const wrongKey = site({ key: "sck_wrong" });
    expect(await (await wrongKey.catalogue(getCatalogue())).json()).toEqual({ online: false });
    expect(wrongKey.logs.join("\n")).toContain("[trips]");
    expect(wrongKey.logs.join("\n")).not.toContain("sck_wrong");

    const unreachable = site({ fetch: () => Promise.reject(new TypeError("fetch failed")) });
    expect(await (await unreachable.catalogue(getCatalogue())).json()).toEqual({ online: false });
  });

  it("asks Shadow once a minute at most", async () => {
    const { catalogue } = site();
    await catalogue(getCatalogue());
    await catalogue(getCatalogue());
    time += 30_000;
    await catalogue(getCatalogue());
    const asked = () => fake.calls.filter((c) => c.path === "/api/public/trips").length;
    expect(asked()).toBe(1);
    time += 31_000;
    await catalogue(getCatalogue());
    expect(asked()).toBe(2);
  });

  it("refuses another site's page", async () => {
    const response = await site().catalogue(getCatalogue({ "sec-fetch-site": "cross-site" }));
    expect(response.status).toBe(403);
  });
});

describe("POST /api/trips/booking", () => {
  it("holds a seat: Shadow gets the guest's booking with the website's own return_url", async () => {
    const { book } = site();
    const body = booking({ phone: "+856 20 5555 1234", note: "Two big bags." });
    const response = await book(post(body));
    expect(response.status).toBe(201);
    const receipt = await response.json();
    expect(receipt).toMatchObject({
      status: "pending",
      test: false,
      trip: { from: "Vientiane", to: "Vang Vieng", date: "2026-12-20", travellers: 2 },
      money: { currency: "USD", unit_price: 1600, total: 3200, charged: 0, desk: { amount: 200_000, currency: "LAK" } },
    });
    expect(receipt.payment.url).toBe(`${fake.url}/pay/trips/${receipt.id}`);

    const sent = fake.tripBookings.get(body.client_ref)!.request;
    expect(sent).toEqual({ ...body, return_url: `${siteUrl}/trips/booking` });
    expect(Object.keys(sent).at(-1)).toBe("return_url");
  });

  it("sends the same booking again (its client_ref) as one booking, with its payment page", async () => {
    const { book } = site();
    const body = booking();
    const first = await (await book(post(body))).json();
    const again = await book(post(body));
    expect(again.status).toBe(200);
    expect((await again.json()).id).toBe(first.id);
    expect(fake.tripBookings.size).toBe(1);
  });

  it("passes on a booking whose payment page couldn't be opened, so the guest can try again", async () => {
    const { book } = site();
    fake.state.tripsPaymentDown = true;
    const body = booking();
    const first = await (await book(post(body))).json();
    expect(first.payment.url).toBeNull();
    fake.state.tripsPaymentDown = false;
    const again = await (await book(post(body))).json();
    expect(again.payment.url).toBe(`${fake.url}/pay/trips/${first.id}`);
  });

  it("never takes a return_url, or another key, from the browser", async () => {
    const { book } = site();
    const response = await book(post({ ...booking(), return_url: "https://evil.example/steal" }));
    expect(response.status).toBe(400);
    expect(fake.tripBookings.size).toBe(0);
  });

  it("says when the price has changed, with the new one", async () => {
    const { book } = site();
    fake.setTripPrice(minivan.id, 1700);
    const response = await book(post(booking()));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "price_changed", unit_price: 1700 });
    // A new client_ref with the new price goes through.
    expect((await book(post(booking({ unit_price: 1700 })))).status).toBe(201);
  });

  it("says when the terms have changed, and when the departure is gone", async () => {
    const { book, catalogue } = site();
    await catalogue(getCatalogue());
    const old = fake.tripTermsVersion();
    fake.setTripTerms(["New terms."]);
    const changed = await book(post(booking({ terms_version: old })));
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ error: "terms_changed" });
    // The next look at the catalogue shows the new terms, not the cached ones.
    expect((await (await catalogue(getCatalogue())).json()).terms.lines).toEqual(["New terms."]);

    fake.setTripPrice(minivan.id, null);
    const gone = await book(post(booking()));
    expect(gone.status).toBe(409);
    expect(await gone.json()).toEqual({ error: "unavailable" });
  });

  it("puts Shadow's refusals on the guest's fields", async () => {
    const { book } = site();
    // A day Shadow refuses: tomorrow's 08:30 pick-up is less than 24 hours away.
    const response = await book(post(booking({ date: "2026-12-14" })));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request", issues: [{ field: "date", message: tripText.dateRefused }] });
  });

  it("checks the booking before Shadow sees it", async () => {
    const { book } = site();
    const response = await book(post(booking({ email: "", agree: false })));
    expect(response.status).toBe(400);
    expect((await response.json()).issues.map((i: { field: string }) => i.field)).toEqual(["email", "agree"]);
    expect((await book(post("{not json"))).status).toBe(400);
    expect((await book(post({ ...booking(), note: "x".repeat(20_000) }))).status).toBe(413);
    expect(fake.calls.filter((c) => c.path === "/api/public/trip-bookings")).toEqual([]);
  });

  it("refuses another site, a form post and a site with no Shadow", async () => {
    const { book } = site();
    expect((await book(post(booking(), { "sec-fetch-site": "cross-site", origin: "https://evil.example" }))).status).toBe(403);
    expect((await book(post(booking(), { "content-type": "text/plain" }))).status).toBe(415);
    const response = await site({ configured: false }).book(post(booking()));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "not_configured" });
  });

  it("takes no booking while the website offers no trips by card", async () => {
    fake.state.tripsOnline = false;
    expect((await site().book(post(booking()))).status).toBe(503);
    fake.reset();
    fake.state.tripsTest = true;
    expect((await site().book(post(booking()))).status).toBe(503);
    expect(fake.tripBookings.size).toBe(0);
    expect((await site({ testAllowed: true }).book(post(booking()))).status).toBe(201);
  });

  it("lets a guest book three times an hour and six a day; sending the same booking again never counts", async () => {
    const { book } = site();
    const first = booking();
    for (let i = 0; i < TRIP_BOOKING_LIMITS.perClientHour.limit; i += 1) {
      expect((await book(post(i === 0 ? first : booking()))).status).toBe(201);
    }
    expect((await book(post(first))).status).toBe(200);
    const refused = await book(post(booking()));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    // Another guest is not held back.
    expect((await book(post(booking(), { "x-forwarded-for": "198.51.100.4" }))).status).toBe(201);

    time += HOUR + MINUTE;
    for (let i = 0; i < 3; i += 1) expect((await book(post(booking()))).status).toBe(201);
    time += HOUR + MINUTE;
    expect((await book(post(booking()))).status).toBe(429);
  });

  it("keeps the whole instance inside Shadow's 20 an hour", async () => {
    const { book } = site();
    const statuses: number[] = [];
    for (let i = 0; i < 25; i += 1) {
      statuses.push((await book(post(booking(), { "x-forwarded-for": `198.51.100.${i + 1}` }))).status);
    }
    expect(statuses.filter((s) => s === 201).length).toBeLessThanOrEqual(20);
    expect(statuses).toContain(503);
    expect(fake.calls.filter((c) => c.status === 429)).toEqual([]);
  });

  it("maps Shadow's failures", async () => {
    for (const [mode, status, error] of [
      ["rate_limited", 503, "busy"],
      ["not_configured", 503, "not_configured"],
      ["server_error", 502, "unavailable"],
    ] as const) {
      const { book, catalogue } = site();
      await catalogue(getCatalogue());
      fake.state.mode = mode;
      const response = await book(post(booking()));
      expect([mode, response.status]).toEqual([mode, status]);
      expect(await response.json()).toEqual({ error });
      fake.reset();
    }
  });
});

describe("GET /api/trips/booking/{id}", () => {
  it("shows where a booking stands, with no personal data", async () => {
    const { book, status } = site();
    const receipt = await (await book(post(booking()))).json();
    let response = await status(getStatus(receipt.id), receipt.id);
    expect(response.status).toBe(200);
    const pending = await response.json();
    expect(pending.status).toBe("pending");
    expect(JSON.stringify(pending)).not.toContain("mai@example.com");
    expect(JSON.stringify(pending)).not.toContain("Mai");

    fake.setTripStatus(receipt.id, "held");
    response = await status(getStatus(receipt.id), receipt.id);
    const held = await response.json();
    expect(held).toMatchObject({ status: "held", payment: null });
    expect(held.answer_by).toMatch(/^2026-12-13T/);

    fake.setTripStatus(receipt.id, "confirmed");
    expect(await (await status(getStatus(receipt.id), receipt.id)).json()).toMatchObject({
      status: "confirmed",
      money: { charged: 3200 },
    });
  });

  it("is not found for an unknown id or anything that isn't one, without asking Shadow for the latter", async () => {
    const { status } = site();
    const unknown = "0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b";
    expect((await status(getStatus(unknown), unknown)).status).toBe(404);
    const before = fake.calls.length;
    expect((await status(getStatus("..%2Fadmin"), "../admin")).status).toBe(404);
    expect(fake.calls.length).toBe(before);
  });

  it("refuses another site and a site with no Shadow", async () => {
    const id = "0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b";
    expect((await site().status(getStatus(id, { "sec-fetch-site": "cross-site" }), id)).status).toBe(403);
    expect((await site({ configured: false }).status(getStatus(id), id)).status).toBe(503);
  });
});
