import { createElement, Fragment, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tripLink } from "@/lib/trips/flow";
import type { OpenCatalogue, TripOption, TripRoute } from "@/lib/trips/types";
import { RideMenu } from "./RideMenu";
import { TripBooking } from "./TripBooking";
import { TripsLive } from "./TripsLive";

/*
 * The rides menu as the page is built: rendered on the server from the rides
 * the page was given (lib/trips/published.ts), before any script has run.
 * That markup is what a search engine, an assistant or a phone with scripts
 * off reads, so every ride, time and price has to be in it.
 */

const option = (id: string, more: Partial<TripOption>): TripOption => ({
  id,
  label: "Minivan",
  pickup: "08:30",
  departs: "09:00",
  arrives: "11:00",
  arrives_days: 0,
  desk: { amount: 200_000, currency: "LAK" },
  price: 1600,
  ...more,
});

const BORDER = "Crosses into Thailand: bring your passport.";

const routes: readonly TripRoute[] = [
  {
    id: "a1d3e5f7-1b2c-4d3e-8f4a-5b6c7d8e9f01",
    kind: "bus",
    region: "Laos",
    from: "Vientiane",
    to: "Vang Vieng",
    note: null,
    options: [
      option("b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa102", {}),
      option("b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa103", { pickup: "11:30", departs: "12:00", arrives: "14:00" }),
      option("c3f5a7b9-3d4e-4f6a-8b7c-9d0e1fa2b303", { label: "VIP bus", pickup: "13:00", departs: "13:30", arrives: "16:00", desk: { amount: 180_000, currency: "LAK" }, price: 1400 }),
    ],
  },
  {
    id: "d4a6b8c0-4e5f-4a7b-9c8d-0e1f2a3b4c04",
    kind: "bus",
    region: "Laos",
    from: "Vientiane",
    to: "Pakse",
    note: "The bus stops for dinner.",
    options: [option("e5b7c9d1-5f6a-4b8c-8d9e-1f2a3b4c5d05", { label: "Sleeping bus", pickup: null, departs: "20:00", arrives: "06:30", arrives_days: 1, desk: { amount: 300_000, currency: "LAK" }, price: 2400 })],
  },
  {
    id: "f6c8d0e2-6a7b-4c9d-9e0f-2a3b4c5d6e06",
    kind: "bus",
    region: "Thailand",
    from: "Vientiane",
    to: "Udon Thani",
    note: BORDER,
    options: [option("a7d9e1f3-7b8c-4dae-8f1a-3b4c5d6e7f07", { label: "International bus", pickup: "07:30", departs: "08:00", arrives: null, desk: { amount: 25_000, currency: "THB" }, price: 1300 })],
  },
  {
    id: "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c08",
    kind: "train",
    region: "Thailand",
    from: "Vientiane",
    to: "Bangkok",
    note: BORDER,
    options: [
      option("1b2c3d4e-5f6a-4b7c-9d8e-9f0a1b2c3d09", { label: "Second class, fan seat", pickup: "16:30", departs: "18:20", arrives: "07:30", arrives_days: 1, desk: { amount: 60_000, currency: "THB" }, price: 3200 }),
      option("2c3d4e5f-6a7b-4c8d-8e9f-0a1b2c3d4e10", { label: "First class sleeper", pickup: "16:30", departs: "18:20", arrives: "07:30", arrives_days: 1, desk: { amount: 180_000, currency: "THB" }, price: 9600 }),
    ],
  },
];

const catalogue: OpenCatalogue = {
  online: true,
  test: false,
  timezone: "Asia/Vientiane",
  rules: { cutoff_hours: 24, window_days: 60, max_travellers: 12, pay_minutes: 30, answer_minutes: 180, answer_from: "08:00", answer_until: "20:00" },
  pickup_place: "House of Jars reception",
  seller: { name: null, statement: null },
  terms: { version: "0123456789ab", lines: ["One."] },
  routes,
};

/** The trips page's two blocks inside the rides they share, as app/trips/page.tsx places them. */
const blocks = createElement(Fragment, null, createElement(RideMenu), createElement(TripBooking));
/** createElement is handed the children as an argument, so the props written here have none. */
const Rides = TripsLive as FunctionComponent<{ published: OpenCatalogue | null }>;
const page = (published: OpenCatalogue | null) => renderToStaticMarkup(createElement(Rides, { published }, blocks));

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#x27|#39|nbsp);/g, (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'", nbsp: " " })[name]!);
/** The words of some markup, as a reader of the page's text gets them. */
const words = (markup: string) => decode(markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

const markup = page(catalogue);
const rides = [...markup.matchAll(/<details[\s\S]*?<\/details>/g)].map(([ride]) => ride);
const ride = (to: string) => rides.find((candidate) => words(/<h4[\s\S]*?<\/h4>/.exec(candidate)![0]).endsWith(to))!;
const line = (to: string) => words(/<summary[\s\S]*?<\/summary>/.exec(ride(to))![0]);

describe("the rides menu, as the page is built", () => {
  it("is in the page's HTML before any script runs, under its own heading", () => {
    expect(markup).toMatch(/<section[^>]* id="rides"/);
    expect(words(markup)).toContain("Rides and prices Prices are for one traveller. Pick-up: House of Jars reception.");
    expect(rides).toHaveLength(routes.length);
    // Closed until someone opens a ride: the page stays short, and the words are in the HTML all the same.
    expect(markup).not.toMatch(/<details[^>]* open/);
  });

  it("says which price is which, the cheaper way first, and names no percentage", () => {
    const text = words(markup);
    expect(text).toContain("Buses, minivans and trains from Vientiane. Every ride has two prices:");
    expect(text.indexOf("Cash at reception, the cheaper way and the one the house prefers")).toBeGreaterThan(-1);
    expect(text.indexOf("Cash at reception, the cheaper way")).toBeLessThan(text.indexOf("Card online, which costs more and is there for convenience"));
    expect(markup).toContain('<a href="#ask">ask the team</a>');
    expect(text).not.toMatch(/\d\s?%|mark-?up/i);
    expect(text).toContain("By card, book at least 24 hours before the pick-up. Your card is held, not charged, until the team confirms your seat.");
  });

  it("gives each ride a line: where to, by what, when, and the least it costs both ways", () => {
    expect(line("Vang Vieng")).toBe("Vientiane to Vang Vieng Minivan or VIP bus, departs 09:00, 12:00 and 13:30 Cash from ₭180,000 Card from $14");
    // One departure: its prices, not "from".
    expect(line("Pakse")).toBe("Vientiane to Pakse Sleeping bus, departs 20:00 Cash ₭300,000 Card $24");
    expect(line("Udon Thani")).toBe("Vientiane to Udon Thani International bus, departs 08:00 Cash ฿250 Card $13");
    // A train's classes are too many to name on the line, so the line says it is a train.
    expect(line("Bangkok")).toBe("Vientiane to Bangkok Train: Second class, fan seat or First class sleeper, departs 18:20 Cash from ฿600 Card from $32");
  });

  it("lists every departure inside its ride, with its times, both prices and a link that chooses it", () => {
    const vangVieng = words(ride("Vang Vieng").replace(/<summary[\s\S]*?<\/summary>/, ""));
    // Departures at one fare share a card: the two prices once, then each time.
    expect(vangVieng).toBe(
      "Minivan Cash at reception ₭200,000 Card online $16 " +
        "Pick-up 08:30, departs 09:00, arrives about 11:00 Book by card : Vientiane to Vang Vieng, Minivan, departs 09:00 " +
        "Pick-up 11:30, departs 12:00, arrives about 14:00 Book by card : Vientiane to Vang Vieng, Minivan, departs 12:00 " +
        "VIP bus Cash at reception ₭180,000 Card online $14 " +
        "Pick-up 13:00, departs 13:30, arrives about 16:00 Book by card : Vientiane to Vang Vieng, VIP bus, departs 13:30",
    );
    const links = [...markup.matchAll(/<a href="(\/trips\?option=[^"]+)"/g)].map(([, href]) => decode(href!));
    const options = routes.flatMap((route) => route.options);
    expect(links).toEqual(options.map((departure) => `/trips?option=${departure.id}#card`));
    // The card form reads each link back as that departure.
    expect(links.map((href) => tripLink(new URL(href, "https://example.test").search).optionId)).toEqual(options.map((departure) => departure.id));
    expect(words(ride("Pakse"))).toContain("Pick-up time from the team, departs 20:00, arrives about 06:30 the next day");
  });

  it("says a region's shared note once, under its heading, and a ride's own note inside the ride", () => {
    expect(markup.split(BORDER)).toHaveLength(2);
    expect(markup.indexOf(BORDER)).toBeLessThan(markup.indexOf(ride("Udon Thani")));
    expect(markup.indexOf(BORDER)).toBeGreaterThan(markup.indexOf(">Thailand<"));
    expect(words(ride("Pakse").replace(/<summary[\s\S]*?<\/summary>/, ""))).toMatch(/^The bus stops for dinner\. Sleeping bus /);
  });

  it("marks a test catalogue, where no money moves", () => {
    expect(words(markup)).not.toContain("Test: no money moves");
    expect(words(page({ ...catalogue, test: true }))).toContain("Test: no money moves");
  });

  it("is nothing at all while the house sells no trips by card", () => {
    expect(page(null)).toBe("");
  });

  it("leaves the card form to the visit's own answer: never in the built page", () => {
    // The form takes money, so it waits for Shadow Check-in to say, for this visit, that trips are sold by card.
    expect(markup).not.toContain('id="card"');
    expect(markup).not.toContain("Hold my seat");
  });
});
