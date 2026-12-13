import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FAKE_TRIP_ROUTES, startFakeShadow, type FakeShadow } from "@/test/fake-shadow";
import { createCatalogueCache } from "./cache";
import { tripReturnUrl, tripsByCardConfigured } from "./config";
import { readReceipt } from "./contract";
import { createTripBookingHandler, createTripStatusHandler } from "./handler";
import { createCatalogueLimiters, createStatusLimiter, createTripBookingGate } from "./limits";

/*
 * The card's journey: the booking opens the payment company's page, holding
 * the card sends the guest back to the website's own page with ?trip=<id>,
 * and the receipt follows the team's answer. Test payments only where allowed.
 */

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

function site(testAllowed = false) {
  const shared = {
    config: () => ({ apiUrl: fake.url, key: fake.key }),
    testAllowed: () => testAllowed,
    cache: createCatalogueCache(clock),
    siteUrl,
    now: clock,
    log: () => {},
  };
  return {
    book: createTripBookingHandler({ ...shared, limiters: createCatalogueLimiters(clock), gate: createTripBookingGate(clock) }),
    status: createTripStatusHandler({ ...shared, limiter: createStatusLimiter(clock) }),
  };
}

let refs = 0;
async function bookSeat(testAllowed = false) {
  const { book, status } = site(testAllowed);
  const response = await book(
    new Request("http://localhost/api/trips/booking", {
      method: "POST",
      headers: { "content-type": "application/json", origin: siteUrl, "sec-fetch-site": "same-origin", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify({
        client_ref: `0b3a0f2e-5c4d-4e7f-8a9b-${String(++refs).padStart(12, "0")}`,
        option_id: minivan.id,
        date: "2026-12-20",
        travellers: 2,
        name: "Mai",
        email: "mai@example.com",
        phone: null,
        staying: null,
        note: null,
        unit_price: minivan.price,
        terms_version: fake.tripTermsVersion(),
        agree: true,
      }),
    }),
  );
  const receipt = await response.json();
  const look = async () => {
    const answer = await status(new Request(`http://localhost/api/trips/booking/${receipt.id}`, { headers: { "sec-fetch-site": "same-origin" } }), receipt.id);
    return readReceipt(await answer.json());
  };
  return { response, receipt, look };
}

describe("trips by card, switched on", () => {
  it("by the same two Shadow settings as the bed booking", () => {
    expect(tripsByCardConfigured({})).toBe(false);
    expect(tripsByCardConfigured({ SHADOW_API_URL: "https://shadow.example" })).toBe(false);
    expect(tripsByCardConfigured({ SHADOW_API_URL: "https://shadow.example", SHADOW_INQUIRY_KEY: "sck_x" })).toBe(true);
  });

  it("sends the guest back to the website's own page, whatever the browser asked", () => {
    expect(tripReturnUrl(siteUrl)).toBe("https://www.houseofjars.la/trips/booking");
  });
});

describe("the payment page and the way back", () => {
  it("holds the card and returns the guest to /trips/booking?trip=<id>, held, with the team's deadline", async () => {
    const { receipt, look } = await bookSeat();
    expect(receipt.status).toBe("pending");

    const page = await fetch(receipt.payment.url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Hold my card");

    const held = await fetch(receipt.payment.url, { method: "POST", redirect: "manual" });
    expect(held.status).toBe(303);
    expect(held.headers.get("location")).toBe(`${siteUrl}/trips/booking?trip=${receipt.id}`);

    const now = await look();
    expect(now).toMatchObject({ status: "held", payment: null, money: { charged: 0 } });
    // Asked at midday on a Sunday: three working hours later, 15:00 in Vientiane.
    expect(now?.answer_by).toBe("2026-12-13T08:00:00+00:00");
  });

  it("follows the team's answer: confirmed and charged, or declined with another departure, or refunded", async () => {
    const { receipt, look } = await bookSeat();
    fake.setTripStatus(receipt.id, "held");
    fake.setTripStatus(receipt.id, "confirmed");
    expect(await look()).toMatchObject({ status: "confirmed", money: { total: 3200, charged: 3200, refunded: 0 }, answer_by: null });
    fake.setTripStatus(receipt.id, "refunded");
    expect(await look()).toMatchObject({ status: "refunded", money: { refunded: 3200 } });

    const second = await bookSeat();
    fake.setTripStatus(second.receipt.id, "declined", {
      decline: { reason: "full", note: null, suggest: { option_id: minivan.id, date: "2026-12-21" } },
    });
    expect(await second.look()).toMatchObject({
      status: "declined",
      money: { charged: 0 },
      decline: { reason: "full", suggest: { option_id: minivan.id, date: "2026-12-21" } },
    });
  });

  it("shows a payment page that ran out of time, or a team that didn't answer", async () => {
    const { receipt, look } = await bookSeat();
    fake.setTripStatus(receipt.id, "expired");
    expect((await look())?.status).toBe("expired");
    const late = await bookSeat();
    fake.setTripStatus(late.receipt.id, "lapsed");
    expect((await late.look())?.status).toBe("lapsed");
  });
});

describe("test payments", () => {
  it("are offered only where BOOKING_TEST_PAYMENTS is on, and the receipt says so", async () => {
    fake.state.tripsTest = true;
    const refused = await bookSeat(false);
    expect(refused.response.status).toBe(503);
    const allowed = await bookSeat(true);
    expect(allowed.response.status).toBe(201);
    expect(allowed.receipt.test).toBe(true);
  });
});
