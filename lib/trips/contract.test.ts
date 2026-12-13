import { describe, expect, it } from "vitest";
import { isTripBookingId, parseTripBooking, readCatalogue, readConflict, readReceipt, refusedTripIssues, shadowBody } from "./contract";
import { tripText } from "./text";

// Sunday 13 December 2026, midday in Vientiane.
const NOW = Date.UTC(2026, 11, 13, 5);

const option = {
  id: "b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa102",
  label: "Minivan",
  pickup: "08:30",
  departs: "09:00",
  arrives: "11:00",
  arrives_days: 0,
  desk: { amount: 200000, currency: "LAK" },
  price: 1600,
};
const route = { id: "a1d3e5f7-1b2c-4d3e-8f4a-5b6c7d8e9f01", kind: "bus", region: "Laos", from: "Vientiane", to: "Vang Vieng", note: null, options: [option] };
const catalogue = (more: Record<string, unknown> = {}) => ({
  property: { name: "House of Jars", timezone: "Asia/Vientiane" },
  online: true,
  test: false,
  currency: "USD",
  rules: { cutoff_hours: 24, window_days: 60, max_travellers: 12, pay_minutes: 30, answer_minutes: 180, answer_from: "08:00", answer_until: "20:00" },
  pickup_place: "House of Jars reception",
  seller: { name: null, statement: null },
  terms: { version: "0123456789ab", lines: ["One sentence per line.", "  ", "Another."] },
  routes: [route],
  ...more,
});

describe("the catalogue, as the page gets it", () => {
  it("keeps what the page needs, and drops the property's name and the currency", () => {
    const read = readCatalogue(catalogue(), false);
    expect(read).toEqual({
      online: true,
      test: false,
      timezone: "Asia/Vientiane",
      rules: catalogue().rules,
      pickup_place: "House of Jars reception",
      seller: { name: null, statement: null },
      terms: { version: "0123456789ab", lines: ["One sentence per line.", "Another."] },
      routes: [route],
    });
  });

  it("is closed when Shadow sells no trips online, or in test mode where test payments aren't allowed", () => {
    expect(readCatalogue(catalogue({ online: false, routes: [] }), true)).toEqual({ online: false });
    expect(readCatalogue(catalogue({ test: true }), false)).toEqual({ online: false });
    expect(readCatalogue(catalogue({ test: true }), true)).toMatchObject({ online: true, test: true });
  });

  it("leaves out a departure or a route that doesn't fit the contract, and closes when nothing is left", () => {
    const broken = { ...option, id: "c3f5a7b9-3d4e-4f6a-8b7c-9d0e1fa2b303", desk: { amount: 5, currency: "EUR" } };
    const read = readCatalogue(catalogue({ routes: [{ ...route, options: [option, broken] }, { ...route, id: "nope" }] }), false);
    expect(read?.online && read.routes.map((r) => r.options.map((o) => o.id))).toEqual([[option.id]]);
    expect(readCatalogue(catalogue({ routes: [{ ...route, options: [broken] }] }), false)).toEqual({ online: false });
    // No terms to agree to: nothing can be booked.
    expect(readCatalogue(catalogue({ terms: { version: "x", lines: [] } }), false)).toEqual({ online: false });
  });

  it("shows no kind it doesn't know, and treats a catalogue off the contract as Shadow unavailable", () => {
    const read = readCatalogue(catalogue({ routes: [{ ...route, kind: "boat" }] }), false);
    expect(read?.online && read.routes[0]!.kind).toBeNull();
    expect(readCatalogue({ online: true }, false)).toBeNull();
    expect(readCatalogue(catalogue({ currency: "EUR" }), false)).toBeNull();
  });
});

const booking = {
  client_ref: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  option_id: option.id,
  date: "2026-12-20",
  travellers: 2,
  name: "  Mai  ",
  email: " mai@example.com ",
  phone: "",
  staying: true,
  note: "",
  unit_price: 1600,
  terms_version: "0123456789ab",
  agree: true,
};

describe("the browser's booking", () => {
  it("is trimmed, with blanks as null", () => {
    const parsed = parseTripBooking(booking, NOW);
    expect(parsed).toEqual({
      ok: true,
      request: { ...booking, name: "Mai", email: "mai@example.com", phone: null, note: null, agree: true },
    });
    const unsaid = parseTripBooking({ ...booking, staying: null }, NOW);
    expect(unsaid.ok && unsaid.request.staying).toBeNull();
  });

  it("never carries a return_url, or anything else the contract doesn't know", () => {
    const parsed = parseTripBooking({ ...booking, return_url: "https://evil.example/" }, NOW);
    expect(parsed.ok).toBe(false);
    expect(parseTripBooking({ ...booking, extra: 1 }, NOW).ok).toBe(false);
  });

  it("needs an email (the ticket goes there), the terms agreed and a real date from today", () => {
    const issues = (body: Record<string, unknown>) => {
      const parsed = parseTripBooking(body, NOW);
      return parsed.ok ? [] : parsed.issues;
    };
    expect(issues({ ...booking, email: "" })).toEqual([{ field: "email", message: tripText.email }]);
    expect(issues({ ...booking, email: "mai@" })).toEqual([{ field: "email", message: tripText.emailCheck }]);
    expect(issues({ ...booking, agree: false })).toEqual([{ field: "agree", message: tripText.agree }]);
    expect(issues({ ...booking, date: "2026-02-30" })).toEqual([{ field: "date", message: tripText.date }]);
    expect(issues({ ...booking, date: "2026-12-12" })).toEqual([{ field: "date", message: tripText.dateRefused }]);
    expect(issues({ ...booking, travellers: 0 })).toEqual([{ field: "travellers", message: tripText.travellers }]);
    expect(issues({ ...booking, phone: "123" })).toEqual([{ field: "phone", message: tripText.phone }]);
    expect(issues({ ...booking, note: "x".repeat(501) })).toEqual([{ field: "note", message: tripText.note }]);
  });

  it("goes to Shadow in the contract's order, with the website's own return_url last", () => {
    const parsed = parseTripBooking(booking, NOW);
    if (!parsed.ok) throw new Error("expected a booking");
    const body = shadowBody(parsed.request, "https://www.houseofjars.la/trips/booking");
    expect(Object.keys(body)).toEqual([
      "client_ref",
      "option_id",
      "date",
      "travellers",
      "name",
      "email",
      "phone",
      "staying",
      "note",
      "unit_price",
      "terms_version",
      "agree",
      "return_url",
    ]);
    expect(body.return_url).toBe("https://www.houseofjars.la/trips/booking");
  });
});

const receipt = {
  id: "0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b",
  reference: "HOJ-T7K3M9",
  status: "pending",
  test: false,
  trip: {
    kind: "bus",
    from: "Vientiane",
    to: "Vang Vieng",
    label: "Minivan",
    date: "2026-12-20",
    pickup: "08:30",
    departs: "09:00",
    arrives: "11:00",
    arrives_days: 0,
    pickup_place: "House of Jars reception",
    travellers: 2,
  },
  money: { currency: "USD", unit_price: 1600, total: 3200, charged: 0, refunded: 0, desk: { amount: 200000, currency: "LAK" } },
  payment: { url: "https://checkout.example/c/pay_1", expires_at: "2026-12-13T05:30:00+00:00" },
  answer_by: null,
  decline: null,
};

describe("the receipt", () => {
  it("reads every state the contract names", () => {
    expect(readReceipt(receipt)).toEqual(receipt);
    expect(readReceipt({ ...receipt, payment: { ...receipt.payment, url: null } })?.payment?.url).toBeNull();
    expect(readReceipt({ ...receipt, status: "held", payment: null, answer_by: "2026-12-14T04:00:00+00:00" })?.answer_by).toBe(
      "2026-12-14T04:00:00+00:00",
    );
    const declined = readReceipt({
      ...receipt,
      status: "declined",
      payment: null,
      decline: { reason: "full", note: null, suggest: { option_id: option.id, date: "2026-12-21" } },
    });
    expect(declined?.decline).toEqual({ reason: "full", note: null, suggest: { option_id: option.id, date: "2026-12-21" } });
  });

  it("reads a decline reason it doesn't know as other, and refuses what doesn't fit", () => {
    expect(readReceipt({ ...receipt, status: "declined", decline: { reason: "storm", note: " Floods ", suggest: null } })?.decline).toEqual({
      reason: "other",
      note: "Floods",
      suggest: null,
    });
    expect(readReceipt({ ...receipt, status: "cancelled" })).toBeNull();
    expect(readReceipt({ ...receipt, payment: { url: "javascript:alert(1)", expires_at: "2026-12-13T05:30:00+00:00" } })).toBeNull();
    expect(readReceipt({ ...receipt, money: { ...receipt.money, currency: "LAK" } })).toBeNull();
  });

  it("is asked for only by a UUID", () => {
    expect(isTripBookingId(receipt.id)).toBe(true);
    expect(isTripBookingId("../admin")).toBe(false);
  });
});

describe("Shadow's refusals", () => {
  it("tells a new price, new terms and a departure gone apart", () => {
    expect(readConflict({ error: "price_changed", unit_price: 1700 })).toEqual({ kind: "price_changed", unitPrice: 1700 });
    expect(readConflict({ error: "price_changed", unit_price: null })).toEqual({ kind: "price_changed", unitPrice: null });
    expect(readConflict({ error: "terms_changed" })).toEqual({ kind: "terms_changed" });
    expect(readConflict({ error: "unavailable" })).toEqual({ kind: "sold_out" });
    expect(readConflict(null)).toEqual({ kind: "sold_out" });
  });

  it("puts Shadow's 400 issues on the guest's fields, in the guest's words", () => {
    expect(refusedTripIssues({ issues: [{ field: "date", message: "Too close to the departure." }] })).toEqual([
      { field: "date", message: tripText.dateRefused },
    ]);
    expect(refusedTripIssues({ issues: [{ field: "return_url", message: "bad" }] })).toEqual([{ field: "form", message: tripText.checkForm }]);
    expect(refusedTripIssues(null)).toEqual([{ field: "form", message: tripText.checkForm }]);
  });
});
