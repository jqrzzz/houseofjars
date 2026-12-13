import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_TRIP_DETAILS,
  arrivesText,
  canBook,
  checkTrip,
  fetchTripCatalogue,
  fieldOf,
  firstBookableDate,
  formatDesk,
  formatUsd,
  lastBookableDate,
  postTripBooking,
  routesByRegion,
  timesDesk,
  timesText,
  tripBody,
  tripClientRef,
  departsText,
  routeFares,
  routeSummary,
  sharedNote,
  sharedOrigin,
  tripLink,
  tripLinkTo,
  vehiclesText,
  zonedInstant,
} from "./flow";
import { tripText } from "./text";
import type { OpenCatalogue, TripOption, TripRoute } from "./types";

const ZONE = "Asia/Vientiane";
// Sunday 13 December 2026, midday in Vientiane.
const NOW = Date.UTC(2026, 11, 13, 5);

const minivan: TripOption = {
  id: "b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa102",
  label: "Minivan",
  pickup: "08:30",
  departs: "09:00",
  arrives: "11:00",
  arrives_days: 0,
  desk: { amount: 200_000, currency: "LAK" },
  price: 1600,
};
const sleeper: TripOption = {
  id: "e5b7c9d1-5f6a-4b8c-8d9e-1f2a3b4c5d05",
  label: "Sleeping bus",
  pickup: null,
  departs: "20:00",
  arrives: "06:30",
  arrives_days: 1,
  desk: { amount: 300_000, currency: "LAK" },
  price: 2400,
};
const route = (more: Partial<TripRoute>): TripRoute => ({
  id: "a1d3e5f7-1b2c-4d3e-8f4a-5b6c7d8e9f01",
  kind: "bus",
  region: "Laos",
  from: "Vientiane",
  to: "Vang Vieng",
  note: null,
  options: [minivan],
  ...more,
});
const rules = { cutoff_hours: 24, window_days: 60, max_travellers: 12, pay_minutes: 30, answer_minutes: 180, answer_from: "08:00", answer_until: "20:00" };
const catalogue: OpenCatalogue = {
  online: true,
  test: false,
  timezone: ZONE,
  rules,
  pickup_place: "House of Jars reception",
  seller: { name: null, statement: null },
  terms: { version: "0123456789ab", lines: ["One."] },
  routes: [route({}), route({ id: "d4a6b8c0-4e5f-4a7b-9c8d-0e1f2a3b4c04", to: "Pakse", options: [sleeper] })],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("money, as the guest reads it", () => {
  it("writes dollars from cents, and kip and baht as the house takes them", () => {
    expect(formatUsd(1600)).toBe("$16");
    expect(formatUsd(1650)).toBe("$16.50");
    expect(formatUsd(320_000)).toBe("$3,200");
    expect(formatDesk({ amount: 200_000, currency: "LAK" })).toBe("₭200,000");
    expect(formatDesk({ amount: 120_000, currency: "THB" })).toBe("฿1,200");
    expect(formatDesk({ amount: 120_050, currency: "THB" })).toBe("฿1,200.50");
    expect(formatDesk({ amount: 350_000, currency: "VND" })).toBe("VND 350,000");
    expect(formatDesk({ amount: 4_000_000, currency: "KHR" })).toBe("KHR 40,000");
    expect(formatDesk({ amount: 1_650, currency: "USD" })).toBe("$16.50");
    expect(formatDesk(timesDesk({ amount: 200_000, currency: "LAK" }, 2))).toBe("₭400,000");
  });
});

describe("the dates a departure can be booked", () => {
  it("never the same day, and the pick-up at least 24 hours away in the house's time", () => {
    expect(canBook("2026-12-13", minivan, rules, ZONE, NOW)).toBe(false);
    // Monday 08:30 is 20½ hours away.
    expect(canBook("2026-12-14", minivan, rules, ZONE, NOW)).toBe(false);
    expect(canBook("2026-12-15", minivan, rules, ZONE, NOW)).toBe(true);
    expect(firstBookableDate(minivan, rules, ZONE, NOW)).toBe("2026-12-15");
  });

  it("judges a departure with no pick-up time by its departure", () => {
    // Monday 20:00 is 32 hours away.
    expect(canBook("2026-12-14", sleeper, rules, ZONE, NOW)).toBe(true);
    expect(firstBookableDate(sleeper, rules, ZONE, NOW)).toBe("2026-12-14");
  });

  it("stops at the house's window", () => {
    expect(lastBookableDate(rules, ZONE, NOW)).toBe("2027-02-11");
    expect(canBook("2027-02-11", minivan, rules, ZONE, NOW)).toBe(true);
    expect(canBook("2027-02-12", minivan, rules, ZONE, NOW)).toBe(false);
    expect(firstBookableDate(minivan, { ...rules, window_days: 1 }, ZONE, NOW)).toBeNull();
  });

  it("reads wall-clock time in the property's zone", () => {
    expect(zonedInstant("2026-12-14", "08:30", ZONE)).toBe(Date.UTC(2026, 11, 14, 1, 30));
    expect(zonedInstant("2026-12-14", "08:30", "Asia/Bangkok")).toBe(Date.UTC(2026, 11, 14, 1, 30));
  });
});

describe("words", () => {
  it("says the times, and when the bus arrives the next day", () => {
    expect(timesText(minivan)).toBe("Pick-up 08:30, departs 09:00, arrives about 11:00");
    expect(timesText(sleeper)).toBe("Pick-up time from the team, departs 20:00, arrives about 06:30 the next day");
    expect(arrivesText({ arrives: null, arrives_days: 0 })).toBeNull();
  });

  it("groups routes by region in Shadow's order, the rest last", () => {
    const thai = route({ id: "f6c8d0e2-6a7b-4c9d-9e0f-2a3b4c5d6e06", region: "Thailand", to: "Udon Thani" });
    const loose = route({ id: "a7d9e1f3-7b8c-4dae-8f1a-3b4c5d6e7f07", region: null, to: "Nong Khai" });
    expect(routesByRegion([thai, loose, route({})]).map((g) => [g.region, g.routes.length])).toEqual([
      ["Thailand", 1],
      ["Laos", 1],
      ["Other trips", 1],
    ]);
    expect(routesByRegion([loose]).map((g) => g.region)).toEqual(["Trips"]);
  });
});

describe("the guest's booking", () => {
  const choice = { optionId: minivan.id, date: "2026-12-20", travellers: 2 };
  const details = { ...EMPTY_TRIP_DETAILS, name: " Mai ", email: "mai@example.com ", agree: true };

  it("checks what the server checks, in the same words", () => {
    expect(checkTrip(choice, details, catalogue, NOW)).toEqual({});
    expect(checkTrip({ optionId: null, date: "", travellers: 0 }, EMPTY_TRIP_DETAILS, catalogue, NOW)).toEqual({
      option: tripText.option,
      date: tripText.date,
      travellers: tripText.travellers,
      name: tripText.name,
      email: tripText.email,
      agree: tripText.agree,
    });
    expect(checkTrip({ ...choice, date: "2026-12-14" }, details, catalogue, NOW)).toEqual({ date: tripText.dateRefused });
    expect(checkTrip({ ...choice, travellers: 13 }, details, catalogue, NOW)).toEqual({ travellers: tripText.travellers });
    expect(checkTrip(choice, { ...details, phone: "12" }, catalogue, NOW)).toEqual({ phone: tripText.phone });
  });

  it("builds the contract's body with no return_url, blanks as null", () => {
    const body = tripBody("7c9e6679-7425-40de-944b-e07fc1f90ae7", choice, { ...details, staying: "no" }, 1600, "0123456789ab");
    expect(body).toEqual({
      client_ref: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
      option_id: minivan.id,
      date: "2026-12-20",
      travellers: 2,
      name: "Mai",
      email: "mai@example.com",
      phone: null,
      staying: false,
      note: null,
      unit_price: 1600,
      terms_version: "0123456789ab",
      agree: true,
    });
    expect("return_url" in body).toBe(false);
    expect(tripBody("x", choice, details, 1600, "v").staying).toBeNull();
  });

  it("reuses the client_ref only for exactly the same booking", () => {
    let n = 0;
    const next = () => `ref-${++n}`;
    const body = tripBody("ignored", choice, details, 1600, "v");
    const first = tripClientRef(null, body, next);
    expect(tripClientRef(first, { ...body, client_ref: "other" }, next).ref).toBe(first.ref);
    // A new price is a new booking.
    expect(tripClientRef(first, { ...body, unit_price: 1700 }, next).ref).not.toBe(first.ref);
  });

  it("maps the answer's fields onto the form", () => {
    expect(fieldOf("option_id")).toBe("option");
    expect(fieldOf("email")).toBe("email");
    expect(fieldOf("return_url")).toBeNull();
  });
});

describe("links the team sends", () => {
  it("chooses a departure and a date, and ignores anything else", () => {
    expect(tripLink(`?option=${minivan.id}&date=2026-12-20`)).toEqual({ optionId: minivan.id, date: "2026-12-20", travellers: null });
    expect(tripLink("?option=<script>&date=2026-02-30")).toEqual({ optionId: null, date: null, travellers: null });
    expect(tripLinkTo(minivan.id, "2026-12-20")).toBe(`/trips?option=${minivan.id}&date=2026-12-20#card`);
  });

  it("carries the number of travellers when a link names it, and the departure alone when that is all there is", () => {
    expect(tripLinkTo(minivan.id)).toBe(`/trips?option=${minivan.id}#card`);
    expect(tripLinkTo(minivan.id, null, 1)).toBe(`/trips?option=${minivan.id}#card`);
    expect(tripLinkTo(minivan.id, "2026-12-20", 3)).toBe(`/trips?option=${minivan.id}&date=2026-12-20&travellers=3#card`);
    expect(tripLink(`?option=${minivan.id}&travellers=3`)).toEqual({ optionId: minivan.id, date: null, travellers: 3 });
    // Round trip: what one writes, the other reads.
    const written = tripLinkTo(minivan.id, "2026-12-20", 4);
    expect(tripLink(written.slice(written.indexOf("?"), written.indexOf("#")))).toEqual({ optionId: minivan.id, date: "2026-12-20", travellers: 4 });
    // Never more than a house could carry, never a fraction, a sign or words.
    for (const bad of ["0", "-2", "2.5", "51", "999", "two", "", "1e1", " 2"]) {
      expect(tripLink(`?option=${minivan.id}&travellers=${encodeURIComponent(bad)}`).travellers).toBeNull();
    }
  });
});

describe("the rides menu", () => {
  const noon: TripOption = { ...minivan, id: "c3f5a7b9-3d4e-4f6a-8b7c-9d0e1f2a3b03", pickup: "11:30", departs: "12:00", arrives: "14:00" };

  it("says where every trip leaves from only when it is one place", () => {
    expect(sharedOrigin(catalogue.routes)).toBe("Vientiane");
    expect(sharedOrigin([route({}), route({ from: "Vang Vieng", to: "Vientiane" })])).toBeNull();
    expect(sharedOrigin([])).toBeNull();
  });

  it("says a note once under a heading only when every route there carries it", () => {
    const border = "Crosses into Thailand: bring your passport.";
    expect(sharedNote([route({ note: border }), route({ to: "Udon Thani", note: border })])).toBe(border);
    expect(sharedNote([route({ note: border }), route({ to: "Udon Thani", note: null })])).toBeNull();
    expect(sharedNote([route({ note: border }), route({ to: "Udon Thani", note: "Another." })])).toBeNull();
    // One route keeps its own note.
    expect(sharedNote([route({ note: border })])).toBeNull();
    expect(sharedNote([])).toBeNull();
  });

  it("sums a route up in a line: its vehicles, its times, and the least it costs", () => {
    // Three minivans a day at one price: the price as it is, the times earliest first.
    expect(routeSummary(route({ options: [noon, minivan] }))).toEqual({
      labels: ["Minivan"],
      departs: ["09:00", "12:00"],
      cheapest: noon,
      varies: false,
    });
    // Two vehicles at two prices: "from" the cheaper one, by card and in cash alike.
    const mixed = routeSummary(route({ options: [sleeper, minivan] }));
    expect(mixed).toMatchObject({ labels: ["Sleeping bus", "Minivan"], departs: ["09:00", "20:00"], cheapest: minivan, varies: true });
    // The same card price for a different cash price still varies.
    expect(routeSummary(route({ options: [minivan, { ...noon, desk: { amount: 210_000, currency: "LAK" } }] }))?.varies).toBe(true);
    expect(routeSummary(route({ options: [] }))).toBeNull();
  });

  it("gathers a route's departures into fares: the same thing at the same two prices, with its times", () => {
    expect(routeFares(route({ options: [minivan, noon, sleeper] }))).toEqual([
      { label: "Minivan", desk: minivan.desk, price: 1600, options: [minivan, noon] },
      { label: "Sleeping bus", desk: sleeper.desk, price: 2400, options: [sleeper] },
    ]);
    // The same name at another price is another fare; so is another name at the same price.
    const dearer = { ...noon, price: 1700 };
    const coach = { ...noon, label: "Bus" };
    expect(routeFares(route({ options: [minivan, dearer, coach] })).map((fare) => fare.options.length)).toEqual([1, 1, 1]);
    // Every departure is in exactly one fare.
    expect(routeFares(route({ options: [minivan, sleeper, noon] })).flatMap((fare) => fare.options)).toEqual([minivan, noon, sleeper]);
    expect(routeFares(route({ options: [] }))).toEqual([]);
  });

  it("words the vehicles and the times", () => {
    expect(vehiclesText(["Minivan"])).toBe("Minivan");
    expect(vehiclesText(["VIP bus", "Sleeping bus"])).toBe("VIP bus or Sleeping bus");
    expect(vehiclesText(["1st class", "2nd class", "3rd class"])).toBe("3 choices");
    expect(departsText(["20:00"])).toBe("departs 20:00");
    expect(departsText(["09:00", "12:00"])).toBe("departs 09:00 and 12:00");
    expect(departsText(["09:00", "12:00", "14:00"])).toBe("departs 09:00, 12:00 and 14:00");
  });
});

describe("talking to the website's routes", () => {
  it("treats anything but an open catalogue as closed, and never throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(catalogue)));
    expect(await fetchTripCatalogue()).toEqual(catalogue);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })));
    expect(await fetchTripCatalogue()).toEqual({ online: false });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await fetchTripCatalogue()).toEqual({ online: false });
  });

  it("reads each refusal the booking route gives", async () => {
    const body = tripBody("7c9e6679-7425-40de-944b-e07fc1f90ae7", { optionId: minivan.id, date: "2026-12-20", travellers: 1 }, { ...EMPTY_TRIP_DETAILS, name: "Mai", email: "m@example.com", agree: true }, 1600, "v");
    const answer = (status: number, json: unknown, headers: HeadersInit = {}) =>
      vi.stubGlobal("fetch", vi.fn(async () => Response.json(json, { status, headers })));

    answer(409, { error: "price_changed", unit_price: 1700 });
    expect(await postTripBooking(body)).toMatchObject({ ok: false, problem: "price_changed", unitPrice: 1700 });
    answer(409, { error: "terms_changed" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "terms_changed" });
    answer(409, { error: "unavailable" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "sold_out" });
    answer(400, { error: "invalid_request", issues: [{ field: "date", message: tripText.dateRefused }] });
    expect(await postTripBooking(body)).toMatchObject({ problem: "invalid", issues: [{ field: "date", message: tripText.dateRefused }] });
    answer(429, { error: "rate_limited" }, { "retry-after": "120" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "rate_limited", retryAfterSeconds: 120 });
    answer(503, { error: "busy" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "busy" });
    answer(503, { error: "not_configured" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "not_configured" });
    answer(500, { error: "server_error" });
    expect(await postTripBooking(body)).toMatchObject({ problem: "unavailable" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await postTripBooking(body)).toMatchObject({ problem: "unavailable" });
  });
});
