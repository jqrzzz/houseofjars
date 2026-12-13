import { describe, expect, it } from "vitest";
import {
  departureLine,
  describeTrips,
  priceLines,
  rideKinds,
  routesTo,
  tripBookingUrl,
  tripLinkTemplate,
  tripRulesLines,
} from "./describe";
import { tripLink } from "./flow";
import type { OpenCatalogue, TripOption, TripRoute } from "./types";

const site = "https://www.houseofjars.la";
const contacts = { whatsapp: "https://wa.me/8562023978946", email: "hello@example.org" };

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
const udon: TripOption = {
  id: "a7d9e1f3-7b8c-4dae-8f1a-3b4c5d6e7f07",
  label: "International bus",
  pickup: "07:30",
  departs: "08:00",
  arrives: null,
  arrives_days: 0,
  desk: { amount: 32_050, currency: "THB" },
  price: 1650,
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
const catalogueFixture: OpenCatalogue = {
  online: true,
  test: false,
  timezone: "Asia/Vientiane",
  rules: { cutoff_hours: 24, window_days: 60, max_travellers: 12, pay_minutes: 30, answer_minutes: 180, answer_from: "08:00", answer_until: "20:00" },
  pickup_place: "House of Jars reception",
  seller: { name: null, statement: null },
  terms: { version: "0123456789ab", lines: ["A confirmed seat can’t be cancelled, changed or refunded.", "Bring your passport."] },
  routes: [
    route({}),
    route({ id: "d4a6b8c0-4e5f-4a7b-9c8d-0e1f2a3b4c04", to: "Pakse", options: [sleeper] }),
    route({ id: "f6c8d0e2-6a7b-4c9d-9e0f-2a3b4c5d6e06", region: "Thailand", to: "Udon Thani", note: "Crosses into Thailand: bring your passport.", options: [udon] }),
  ],
};

describe("the rides in words", () => {
  const text = describeTrips(catalogueFixture, site, contacts);

  it("lists every departure under its region and route, with both prices and its own link", () => {
    expect(text).toContain("### Laos\n\n#### Vientiane to Vang Vieng (bus)\n- Minivan: Pick-up 08:30, departs 09:00, arrives about 11:00. Cash at reception ₭200,000; by card $16. Book by card: https://www.houseofjars.la/trips?option=b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa102#card");
    expect(text).toContain("- Sleeping bus: Pick-up time from the team, departs 20:00, arrives about 06:30 the next day. Cash at reception ₭300,000; by card $24.");
    expect(text).toContain("### Thailand\n\n#### Vientiane to Udon Thani (bus)\nCrosses into Thailand: bring your passport.\n- International bus: Pick-up 07:30, departs 08:00. Cash at reception ฿320.50; by card $16.50.");
    expect(text.indexOf("### Laos")).toBeLessThan(text.indexOf("### Thailand"));
  });

  it("states the rules from the catalogue, the terms word for word, and that an assistant can't book or pay", () => {
    expect(text).toContain("Cash at reception is the lower price and the way the house prefers");
    expect(text).toContain(`WhatsApp (${contacts.whatsapp}) or by email (${contacts.email})`);
    expect(text).toContain("the card price covers the card company's fees, the currency exchange, taxes and the handling");
    expect(text).toContain("Their card is held, not charged, until the team confirms the seat; the team answers within 3 hours, counted between 08:00 and 20:00 (Asia/Vientiane time). If there is no seat, nothing is charged.");
    expect(text).toContain("Book at least 24 hours before the pick-up");
    expect(text).toContain("never for the same day, and at most 60 days ahead; 1 to 12 travellers. Anyone can book, not only guests staying at the house.");
    expect(text).toContain("- Pick-up: House of Jars reception.");
    for (const line of catalogueFixture.terms.lines) expect(text).toContain(`  - ${line}\n`);
    expect(text).toContain("An assistant can't book, hold a seat or pay");
    expect(text).toContain(tripLinkTemplate(site));
  });

  it("names no percentage or mark-up, no seller it wasn't given, and no test it isn't", () => {
    expect(text).not.toMatch(/%|mark-?up|percent/i);
    expect(text).not.toContain("Card payments are taken by");
    expect(text).not.toContain("test");
    expect(text).not.toMatch(/undefined|null|NaN|\[object Object\]/);
  });

  it("says plainly when the catalogue is a test, and who takes the card payment when it says", () => {
    const test = describeTrips({ ...catalogueFixture, test: true, seller: { name: "Jars Co. Ltd", statement: "HOUSEOFJARS" } }, site, contacts);
    expect(test.split("\n")[2]).toBe("- This is a test: card payments go to a test bank and no money moves. No real seat is booked.");
    expect(test).toContain('- Card payments are taken by Jars Co. Ltd; the card statement shows "HOUSEOFJARS".');
  });

  it("keeps the rides to one destination, and names the destinations when none matches", () => {
    const pakse = describeTrips(catalogueFixture, site, contacts, { to: "pAKs" });
    expect(pakse).toContain("Vientiane to Pakse");
    expect(pakse).not.toContain("Vang Vieng (bus)");
    expect(routesTo(catalogueFixture, "  ")).toBe(catalogueFixture.routes);
    const none = describeTrips(catalogueFixture, site, contacts, { to: "Luang Prabang" });
    expect(none).toContain('No ride to "Luang Prabang" is sold by card just now. The destinations sold by card: Vang Vieng, Pakse and Udon Thani.');
    // A short answer, not the rules of a ride that isn't there.
    expect(none.startsWith('No ride to "Luang Prabang"')).toBe(true);
    expect(none).not.toContain("####");
    expect(none).not.toContain("The terms the traveller agrees to");
  });

  it("starts the headings where it is told", () => {
    expect(describeTrips(catalogueFixture, site, contacts, { level: 2 })).toContain("\n## Laos\n\n### Vientiane to Vang Vieng (bus)\n");
  });
});

describe("links and prices", () => {
  it("writes links the trips page reads back as the same departure, date and travellers", () => {
    const url = new URL(tripBookingUrl(site, minivan.id, "2026-12-20", 3));
    expect(url.origin + url.pathname).toBe(`${site}/trips`);
    expect(url.hash).toBe("#card");
    expect(tripLink(url.search)).toEqual({ optionId: minivan.id, date: "2026-12-20", travellers: 3 });
    expect(tripLinkTemplate(site)).toBe(`${site}/trips?option=<id>&date=YYYY-MM-DD&travellers=N#card`);
  });

  it("gives both prices for several travellers, and for one", () => {
    expect(priceLines(minivan, 2)[0]).toMatch(/^- Cash at reception: ₭400,000 for 2 travellers \(₭200,000 each\)\./);
    expect(priceLines(minivan, 2)[1]).toMatch(/^- By card online: \$32 for 2 travellers \(\$16 each\), in US dollars\./);
    expect(priceLines(udon, 1)[0]).toMatch(/^- Cash at reception: ฿320.50 for 1 traveller\. /);
  });

  it("names the kinds of ride there are", () => {
    expect(rideKinds(catalogueFixture)).toBe("bus rides");
    expect(rideKinds({ ...catalogueFixture, routes: [route({ kind: "train" }), route({ kind: "bus" }), route({ kind: null })] })).toBe("train and bus rides");
    expect(rideKinds({ ...catalogueFixture, routes: [route({ kind: null })] })).toBe("rides");
    expect(departureLine(minivan, site)).toMatch(/^- Minivan: /);
  });

  it("writes the rules lines without a contact it wasn't given", () => {
    expect(tripRulesLines(catalogueFixture, site, contacts).join("\n")).toContain("https://www.houseofjars.la/trips#card");
  });
});
