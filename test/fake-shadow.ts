/**
 * A stand-in for Shadow Check-in's public API on this machine, for tests,
 * the smoke test and trying the booking form locally. It implements the
 * booking contract (docs/BOOKING_API.md) and the inquiry contract
 * (docs/INQUIRY_API.md) from their text, checking requests by hand rather
 * than with the website's own schemas, so a website that drifts from the
 * contract fails against it. It follows the contract's additions of 27
 * September too: the price protection (409 price_changed) and the hold
 * limits (a 6-hour hold by default, at most 2 active holds per email or
 * phone; beyond them a request is pending with no hold). The other hold cap,
 * a share of each room type's beds, is left to Shadow Check-in's own tests.
 * It also implements the trips contract (docs/TRIPS_API.md): a small
 * catalogue with cash prices in kip and baht, trip bookings with
 * price_changed, terms_changed and unavailable, a stand-in for the payment
 * company's page (/pay/trips/{id}, where the card is "held"), and the
 * receipt, whose status a test moves on (setTripStatus) as the team would.
 *
 *   npm run fake-shadow            # http://127.0.0.1:4010 (FAKE_SHADOW_PORT to change)
 *
 * Its rooms and rates are test fixtures, not facts about the house.
 */
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";

/** The key the fake accepts unless told otherwise ("sck_" + 43 characters, like a real one). */
export const FAKE_SHADOW_KEY = "sck_fakeShadowCheckinKeyForLocalTestsOnly000000";

const DAY_MS = 86_400_000;
const MAX_BODY_BYTES = 16 * 1024;
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const BOOKING_KEYS = [
  "client_ref",
  "room_type_id",
  "check_in",
  "check_out",
  "guests",
  "name",
  "email",
  "phone",
  "preferred_contact",
  "arrival_time",
  "message",
  "consent",
] as const;
/** The contract's additions of 27 September: the total the guest saw, both or neither. */
const QUOTE_KEYS = ["quoted_total", "quoted_currency"] as const;

/**
 * Per guest per night; Friday and Saturday nights cost `weekend` when given.
 * `per: "room"`: the whole room each night, however many guests it sleeps,
 * as Shadow Check-in prices a private room.
 */
export interface FakeRate {
  readonly currency: "LAK" | "USD";
  readonly amount: number;
  readonly weekend?: number;
  readonly per?: "guest" | "room";
}

export interface FakeRoom {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly description: string | null;
  readonly features: readonly string[];
  readonly beds: number;
  /** Null: no rate set. */
  readonly rate: FakeRate | null;
}

/**
 * Test fixtures: a priced dorm, a dorm without a rate, and a private room for
 * two priced per room in dollars (one unit: any stay takes it whole).
 */
export const FAKE_ROOMS: readonly FakeRoom[] = [
  {
    id: "5b0c3a0e-2f7e-4c55-9a55-1f6f3c1d2a01",
    name: "Mixed dorm",
    kind: "mixed_dorm",
    description: "Pod beds with curtains, on the first floor.",
    features: ["Curtained pod beds", "Reading light", "Locker"],
    beds: 14,
    rate: { currency: "LAK", amount: 90_000, weekend: 100_000 },
  },
  {
    id: "0f7d9c52-8b1e-4d3a-b6c4-2e5a7f9d1b02",
    name: "Female dorm",
    kind: "female_dorm",
    description: null,
    features: ["Curtained pod beds", "Locker"],
    beds: 6,
    rate: null,
  },
  {
    id: "c3e8a1f4-6d2b-4f9e-8a7c-5b1d3e9f2c03",
    name: "Private room",
    kind: "private",
    description: "Two beds and a desk.",
    features: ["Two beds", "Desk"],
    beds: 2,
    rate: { currency: "USD", amount: 36, per: "room" },
  },
];

/** A departure the fake sells, with its cash price at the house and its card price in US cents. */
export interface FakeTripOption {
  readonly id: string;
  readonly label: string;
  readonly pickup: string | null;
  readonly departs: string;
  readonly arrives: string | null;
  readonly arrives_days: number;
  readonly desk: { readonly amount: number; readonly currency: "LAK" | "THB" };
  readonly price: number;
}

export interface FakeTripRoute {
  readonly id: string;
  readonly kind: string;
  readonly region: string | null;
  readonly from: string;
  readonly to: string;
  readonly note: string | null;
  readonly options: readonly FakeTripOption[];
}

/**
 * Test fixtures, not facts about the house: two routes in Laos (a minivan and
 * a bus to Vang Vieng, a sleeping bus to Pakse with no pick-up time, arriving
 * the next day) and one to Thailand priced in baht (satang).
 */
export const FAKE_TRIP_ROUTES: readonly FakeTripRoute[] = [
  {
    id: "a1d3e5f7-1b2c-4d3e-8f4a-5b6c7d8e9f01",
    kind: "bus",
    region: "Laos",
    from: "Vientiane",
    to: "Vang Vieng",
    note: null,
    options: [
      {
        id: "b2e4f6a8-2c3d-4e5f-9a6b-7c8d9e0fa102",
        label: "Minivan",
        pickup: "08:30",
        departs: "09:00",
        arrives: "11:00",
        arrives_days: 0,
        desk: { amount: 200_000, currency: "LAK" },
        price: 1600,
      },
      {
        id: "c3f5a7b9-3d4e-4f6a-8b7c-9d0e1fa2b303",
        label: "VIP bus",
        pickup: "13:00",
        departs: "13:30",
        arrives: "16:00",
        arrives_days: 0,
        desk: { amount: 180_000, currency: "LAK" },
        price: 1400,
      },
    ],
  },
  {
    id: "d4a6b8c0-4e5f-4a7b-9c8d-0e1f2a3b4c04",
    kind: "bus",
    region: "Laos",
    from: "Vientiane",
    to: "Pakse",
    note: null,
    options: [
      {
        id: "e5b7c9d1-5f6a-4b8c-8d9e-1f2a3b4c5d05",
        label: "Sleeping bus",
        pickup: null,
        departs: "20:00",
        arrives: "06:30",
        arrives_days: 1,
        desk: { amount: 300_000, currency: "LAK" },
        price: 2400,
      },
    ],
  },
  {
    id: "f6c8d0e2-6a7b-4c9d-9e0f-2a3b4c5d6e06",
    kind: "bus",
    region: "Thailand",
    from: "Vientiane",
    to: "Udon Thani",
    note: "Crosses into Thailand: bring your passport.",
    options: [
      {
        id: "a7d9e1f3-7b8c-4dae-8f1a-3b4c5d6e7f07",
        label: "International bus",
        pickup: "07:30",
        departs: "08:00",
        arrives: "10:30",
        arrives_days: 0,
        desk: { amount: 25_000, currency: "THB" },
        price: 1300,
      },
    ],
  },
];

const FAKE_TRIP_TERMS = [
  "Your card is held when you book and charged only when the team confirms your seat.",
  "Once your seat is confirmed, it can’t be cancelled, changed or refunded.",
  "If the bus company cancels, the house gives your money back.",
];

const TRIP_BOOKING_KEYS = [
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
] as const;

export type FakeTripStatus = "pending" | "held" | "confirmed" | "declined" | "expired" | "lapsed" | "refunded";

/**
 * open: answers as the contract says. The others answer every call with:
 * not_configured 503, rate_limited 429, server_error 500, malformed a 200
 * or 201 that doesn't fit the contract, too_large 413 (booking requests only).
 */
export type FakeMode = "open" | "not_configured" | "rate_limited" | "server_error" | "malformed" | "too_large";

export interface FakeState {
  mode: FakeMode;
  bookingMode: "request" | "instant";
  /** How long a pending request holds its beds (the contract's default: 6 hours). */
  holdHours: number;
  /**
   * Active holds allowed per email or phone (the contract: 2). A request
   * beyond them is still accepted, pending with no hold (hold_expires_at
   * null), and holds no beds. 0: no request is held.
   */
  holdsPerContact: number;
  /**
   * The contract's price protection (quoted_total and quoted_currency).
   * False: a Shadow Check-in from before it, which refuses those keys as
   * unknown (400), as a strict body does.
   */
  quotes: boolean;
  limits: { max_guests: number; min_nights: number; max_nights: number; window_days: number };
  /** Booking requests per key in any rolling hour (the contract's example: 30). */
  hourlyLimit: number;
  /** Milliseconds to wait before answering (to test timeouts). */
  delayMs: number;
  /** Trips: "Sold on the website" (false: the catalogue answers online false, no routes). */
  tripsOnline: boolean;
  /** Trips: payments go to the test bank (the catalogue and receipts say "test": true). */
  tripsTest: boolean;
  /** Trips: the payment company can't be reached, so a new booking's payment.url is null. */
  tripsPaymentDown: boolean;
  /** Trips: who takes the card payment, and what the statement shows. */
  tripSeller: { name: string | null; statement: string | null };
  tripRules: {
    cutoff_hours: number;
    window_days: number;
    max_travellers: number;
    pay_minutes: number;
    answer_minutes: number;
    answer_from: string;
    answer_until: string;
  };
  /** Trip bookings per key in any hour (the contract: 20). */
  tripHourlyLimit: number;
}

export interface FakeBooking {
  readonly request: Record<string, unknown>;
  readonly response: Record<string, unknown>;
  readonly at: number;
}

export interface FakeShadow {
  readonly url: string;
  readonly key: string;
  readonly state: FakeState;
  /** Every request, in order. */
  readonly calls: { method: string; path: string; status: number }[];
  /** Booking requests received, by client_ref. */
  readonly bookings: Map<string, FakeBooking>;
  /** Inquiries received, by client_ref. */
  readonly inquiries: Map<string, Record<string, unknown>>;
  /** Trip bookings received, by client_ref: the body, and the receipt as it stands now. */
  readonly tripBookings: Map<string, { readonly request: Record<string, unknown>; readonly receipt: Record<string, unknown>; readonly at: number }>;
  /** The terms' version now (it changes with setTripTerms). */
  tripTermsVersion(): string;
  /** The website's counts received (Insights › Website), as "measure:value" → total. */
  readonly siteCounts: Map<string, number>;
  /** Takes beds for other guests on the nights [from, to), as a booking elsewhere would. */
  occupy(roomId: string, from: string, to: string, beds: number): void;
  /** The house changes a room's rate (null: no rate set), until reset. */
  setRate(roomId: string, rate: FakeRate | null): void;
  /** The house changes a departure's card price in US cents (null: no longer sold online), until reset. */
  setTripPrice(optionId: string, cents: number | null): void;
  /** The house changes its terms (a new version), until reset. */
  setTripTerms(lines: readonly string[]): void;
  /** Moves a trip booking on, as the payment company or the team would; returns false for an unknown id. */
  setTripStatus(
    id: string,
    status: FakeTripStatus,
    more?: { decline?: { reason: string; note: string | null; suggest: { option_id: string; date: string } | null }; refunded?: number },
  ): boolean;
  /** Back to an empty house, open, with the default settings. */
  reset(): void;
  close(): Promise<void>;
}

const defaults = (): FakeState => ({
  mode: "open",
  bookingMode: "request",
  holdHours: 6,
  holdsPerContact: 2,
  quotes: true,
  limits: { max_guests: 6, min_nights: 1, max_nights: 30, window_days: 365 },
  hourlyLimit: 30,
  delayMs: 0,
  tripsOnline: true,
  tripsTest: false,
  tripsPaymentDown: false,
  tripSeller: { name: "House of Jars Co., Ltd.", statement: "HOUSEOFJARS TRIPS" },
  tripRules: {
    cutoff_hours: 24,
    window_days: 60,
    max_travellers: 12,
    pay_minutes: 30,
    answer_minutes: 180,
    answer_from: "08:00",
    answer_until: "20:00",
  },
  tripHourlyLimit: 20,
});

const vientianeDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Vientiane",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const isRealDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const plusDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const nightsOf = (from: string, to: string) => {
  const nights: string[] = [];
  for (let night = from; night < to; night = plusDays(night, 1)) nights.push(night);
  return nights;
};
const isUuid = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

interface Issue {
  field: string;
  message: string;
}

export async function startFakeShadow(
  options: { port?: number; host?: string; key?: string; now?: () => number } = {},
): Promise<FakeShadow> {
  const key = options.key ?? FAKE_SHADOW_KEY;
  const now = options.now ?? Date.now;
  const state = defaults();
  const calls: FakeShadow["calls"] = [];
  const bookings = new Map<string, FakeBooking>();
  const inquiries = new Map<string, Record<string, unknown>>();
  const siteCounts = new Map<string, number>();
  /** This server's own address, once it listens (the payment pages' links). */
  let fakeUrl = "";
  /** Beds taken per room and night, by bookings here and elsewhere. */
  const taken = new Map<string, number>();
  const takenOn = (roomId: string, night: string) => taken.get(`${roomId}|${night}`) ?? 0;
  const take = (roomId: string, nights: string[], beds: number) => {
    // A private room is one unit: any stay takes it whole.
    const room = FAKE_ROOMS.find((candidate) => candidate.id === roomId);
    const places = room?.kind === "private" ? room.beds : beds;
    for (const night of nights) taken.set(`${roomId}|${night}`, takenOn(roomId, night) + places);
  };
  const rates = new Map<string, FakeRate | null>();
  const rateOf = (room: FakeRoom) => (rates.has(room.id) ? rates.get(room.id)! : room.rate);
  let referenceCount = 0;
  const nextReference = () => {
    referenceCount += 1;
    let code = "";
    for (let n = referenceCount * 7_919 + 104_729, i = 0; i < 6; i++, n = Math.floor(n / REFERENCE_ALPHABET.length)) {
      code += REFERENCE_ALPHABET[n % REFERENCE_ALPHABET.length];
    }
    return code;
  };

  /* ---------- Trips (docs/TRIPS_API.md) ---------- */
  const tripBookings: FakeShadow["tripBookings"] = new Map();
  const tripById = new Map<string, { request: Record<string, unknown>; receipt: Record<string, unknown>; at: number }>();
  const tripPrices = new Map<string, number | null>();
  let tripTerms: readonly string[] = FAKE_TRIP_TERMS;
  // The terms' version: 12 hex characters that change whenever a line does.
  const termsVersion = () => {
    let hash = 0x811c9dc5;
    for (const char of tripTerms.join("\n")) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
    return (hash.toString(16).padStart(8, "0") + (tripTerms.length * 4099).toString(16).padStart(4, "0")).slice(0, 12);
  };
  const priceOf = (option: FakeTripOption) => (tripPrices.has(option.id) ? tripPrices.get(option.id)! : option.price);
  const findTrip = (optionId: unknown) => {
    for (const route of FAKE_TRIP_ROUTES) {
      const option = route.options.find((candidate) => candidate.id === optionId);
      if (option) return { route, option };
    }
    return null;
  };
  /** A wall-clock time in Vientiane (UTC+7 all year) as an instant. */
  const vientianeInstant = (date: string, time: string) => Date.parse(`${date}T${time}:00+07:00`);
  /** When the team's answer is due: answer_minutes counted only between answer_from and answer_until, Vientiane time. */
  const answerBy = (from: number) => {
    const rules = state.tripRules;
    let left = rules.answer_minutes * 60_000;
    let at = from;
    for (let guard = 0; guard < 60 && left > 0; guard++) {
      const day = vientianeDay.format(at);
      const [open, close] = [vientianeInstant(day, rules.answer_from), vientianeInstant(day, rules.answer_until)];
      if (at < open) at = open;
      if (at >= close) {
        at = vientianeInstant(plusDays(day, 1), rules.answer_from);
        continue;
      }
      const step = Math.min(left, close - at);
      at += step;
      left -= step;
    }
    return new Date(at).toISOString().replace("Z", "+00:00").replace(/\.\d{3}\+/, "+");
  };

  function catalogue(): [number, unknown] {
    const online = state.tripsOnline;
    return [
      200,
      {
        property: { name: "House of Jars", timezone: "Asia/Vientiane" },
        online,
        test: state.tripsTest,
        currency: "USD",
        rules: { ...state.tripRules },
        pickup_place: "House of Jars reception",
        seller: { ...state.tripSeller },
        terms: { version: termsVersion(), lines: [...tripTerms] },
        routes: online
          ? FAKE_TRIP_ROUTES.map((route) => ({
              ...route,
              options: route.options
                .filter((option) => priceOf(option) !== null)
                .map((option) => ({ ...option, desk: { ...option.desk }, price: priceOf(option) })),
            })).filter((route) => route.options.length > 0)
          : [],
      },
    ];
  }

  /** The contract's body rules, by hand. */
  function tripIssues(body: Record<string, unknown>): Issue[] {
    const issues: Issue[] = [];
    const keys = Object.keys(body);
    const extras = keys.filter((k) => !(TRIP_BOOKING_KEYS as readonly string[]).includes(k));
    if (extras.length > 0) issues.push({ field: "body", message: `Unrecognized keys: ${extras.map((k) => `"${k}"`).join(", ")}` });
    for (const missing of TRIP_BOOKING_KEYS.filter((k) => !keys.includes(k))) {
      issues.push({ field: missing, message: "Missing (send null for an empty optional field)." });
    }
    const text = (value: unknown, min: number, max: number) =>
      typeof value === "string" && value === value.trim() && value.length >= min && value.length <= max;
    const nullOr = (value: unknown, ok: (v: unknown) => boolean) => value === null || ok(value);
    if (!isUuid(body.client_ref)) issues.push({ field: "client_ref", message: "Must be a UUID." });
    const found = findTrip(body.option_id);
    if (!isUuid(body.option_id) || !found) issues.push({ field: "option_id", message: "Unknown option." });
    if (!Number.isInteger(body.travellers) || (body.travellers as number) < 1 || (body.travellers as number) > state.tripRules.max_travellers) {
      issues.push({ field: "travellers", message: `travellers must be 1 to ${state.tripRules.max_travellers}.` });
    }
    if (!isRealDate(body.date)) issues.push({ field: "date", message: "date must be a date (YYYY-MM-DD)." });
    else if (found) {
      const date = body.date as string;
      const at = vientianeInstant(date, found.option.pickup ?? found.option.departs);
      if (date <= today()) issues.push({ field: "date", message: "No same-day bookings, or the date is past." });
      else if (at - now() < state.tripRules.cutoff_hours * 3_600_000) issues.push({ field: "date", message: "Too close to the departure." });
      else if (date > plusDays(today(), state.tripRules.window_days)) issues.push({ field: "date", message: "Beyond the window." });
    }
    if (!text(body.name, 1, 120)) issues.push({ field: "name", message: "1 to 120 characters, trimmed." });
    const email = (v: unknown) => typeof v === "string" && v === v.trim() && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (!email(body.email)) issues.push({ field: "email", message: "A valid email is required." });
    if (!nullOr(body.phone, (v) => text(v, 5, 40))) issues.push({ field: "phone", message: "5 to 40 characters or null." });
    if (!(body.staying === null || typeof body.staying === "boolean")) issues.push({ field: "staying", message: "true, false or null." });
    if (!nullOr(body.note, (v) => text(v, 1, 500))) issues.push({ field: "note", message: "Up to 500 characters or null." });
    if (!Number.isInteger(body.unit_price) || (body.unit_price as number) <= 0) issues.push({ field: "unit_price", message: "A positive whole number." });
    if (typeof body.terms_version !== "string" || body.terms_version.length === 0) issues.push({ field: "terms_version", message: "Required." });
    if (body.agree !== true) issues.push({ field: "agree", message: "Must be true." });
    if (!(typeof body.return_url === "string" && /^https?:\/\/\S+$/.test(body.return_url) && body.return_url.length <= 500)) {
      issues.push({ field: "return_url", message: "An http(s) address of at most 500 characters." });
    }
    return issues;
  }

  const payUrl = (id: string) => `${fakeUrl}/pay/trips/${id}`;

  function tripBooking(body: Record<string, unknown>): [number, unknown] {
    if (!state.tripsOnline) return [503, { error: "not_configured" }];
    const issues = tripIssues(body);
    if (issues.length > 0) return [400, { error: "invalid_request", issues }];

    const repeat = tripBookings.get(body.client_ref as string);
    if (repeat) {
      // A payment page is opened again if the booking still waits for one.
      const payment = repeat.receipt.payment as { url: string | null } | null;
      if (repeat.receipt.status === "pending" && payment && payment.url === null && !state.tripsPaymentDown) {
        payment.url = payUrl(repeat.receipt.id as string);
      }
      return [200, repeat.receipt];
    }

    const hourAgo = now() - 3_600_000;
    if ([...tripBookings.values()].filter((booking) => booking.at > hourAgo).length >= state.tripHourlyLimit) {
      return [429, { error: "rate_limited" }];
    }
    const { route, option } = findTrip(body.option_id)!;
    const price = priceOf(option);
    if (price === null) return [409, { error: "unavailable" }];
    if (body.terms_version !== termsVersion()) return [409, { error: "terms_changed" }];
    if (body.unit_price !== price) return [409, { error: "price_changed", unit_price: price }];

    const id = randomUUID();
    const travellers = body.travellers as number;
    const receipt: Record<string, unknown> = {
      id,
      reference: `HOJ-T${nextReference().slice(1)}`,
      status: "pending",
      test: state.tripsTest,
      trip: {
        kind: route.kind,
        from: route.from,
        to: route.to,
        label: option.label,
        date: body.date,
        pickup: option.pickup,
        departs: option.departs,
        arrives: option.arrives,
        arrives_days: option.arrives_days,
        pickup_place: "House of Jars reception",
        travellers,
      },
      money: {
        currency: "USD",
        unit_price: price,
        total: price * travellers,
        charged: 0,
        refunded: 0,
        desk: { ...option.desk },
      },
      payment: {
        url: state.tripsPaymentDown ? null : payUrl(id),
        expires_at: new Date(now() + state.tripRules.pay_minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
      },
      answer_by: null,
      decline: null,
    };
    const stored = { request: body, receipt, at: now() };
    tripBookings.set(body.client_ref as string, stored);
    tripById.set(id, stored);
    return [201, receipt];
  }

  function moveTrip(
    id: string,
    status: FakeTripStatus,
    more: { decline?: { reason: string; note: string | null; suggest: { option_id: string; date: string } | null }; refunded?: number } = {},
  ): boolean {
    const stored = tripById.get(id);
    if (!stored) return false;
    const receipt = stored.receipt;
    const money = receipt.money as { total: number; charged: number; refunded: number };
    receipt.status = status;
    if (status !== "pending") receipt.payment = null;
    receipt.answer_by = status === "held" ? answerBy(now()) : null;
    if (status === "confirmed") money.charged = money.total;
    if (status === "refunded") money.refunded = more.refunded ?? money.charged;
    if (status === "confirmed" && more.refunded) money.refunded = more.refunded;
    receipt.decline = status === "declined" ? (more.decline ?? { reason: "full", note: null, suggest: null }) : null;
    return true;
  }

  /** The payment company's page, as a stand-in: holding the card sends the guest back to the website. */
  function paymentPage(id: string): [number, string] {
    const stored = tripById.get(id);
    if (!stored) return [404, "<!doctype html><title>Not found</title><p>No such payment.</p>"];
    const money = stored.receipt.money as { total: number };
    const trip = stored.receipt.trip as { from: string; to: string; date: string };
    const dollars = `$${(money.total / 100).toFixed(money.total % 100 === 0 ? 0 : 2)}`;
    return [
      200,
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fake payment page</title></head><body>
<h1>Fake payment page</h1>
<p>A stand-in for the payment company: ${trip.from} to ${trip.to}, ${trip.date}. Hold ${dollars} on your card (nothing is charged).</p>
<form method="post" action="/pay/trips/${id}"><button type="submit">Hold my card</button></form>
</body></html>`,
    ];
  }

  function holdCard(id: string): [number, string, string | null] {
    const stored = tripById.get(id);
    if (!stored) return [404, "No such payment.", null];
    if (stored.receipt.status === "pending") moveTrip(id, "held");
    const back = String(stored.request.return_url);
    return [303, "", `${back}${back.includes("?") ? "&" : "?"}trip=${id}`];
  }

  const today = () => vientianeDay.format(now());

  /** Checks the stay the contract allows; the fields name the query's or body's keys. */
  function stayIssues(checkIn: unknown, checkOut: unknown, guests: unknown): Issue[] {
    const issues: Issue[] = [];
    if (!isRealDate(checkIn)) issues.push({ field: "check_in", message: "check_in must be a date (YYYY-MM-DD)." });
    if (!isRealDate(checkOut)) issues.push({ field: "check_out", message: "check_out must be a date (YYYY-MM-DD)." });
    if (!Number.isInteger(guests) || (guests as number) < 1 || (guests as number) > state.limits.max_guests) {
      issues.push({ field: "guests", message: `guests must be 1 to ${state.limits.max_guests}.` });
    }
    if (issues.some((issue) => issue.field !== "guests")) return issues;
    const [from, to] = [checkIn as string, checkOut as string];
    if (from < today()) issues.push({ field: "check_in", message: "check_in is in the past." });
    if (to <= from) issues.push({ field: "check_out", message: "check_out must be after check_in." });
    const nights = nightsOf(from, to).length;
    if (to > from && (nights < state.limits.min_nights || nights > state.limits.max_nights)) {
      issues.push({ field: "check_out", message: `Stays are ${state.limits.min_nights} to ${state.limits.max_nights} nights.` });
    }
    if (to > plusDays(today(), state.limits.window_days)) {
      issues.push({ field: "check_out", message: "Outside the booking window." });
    }
    return issues;
  }

  function roomAvailability(room: FakeRoom, from: string, to: string, guests: number) {
    const nights = nightsOf(from, to);
    const freeEachNight = nights.map((night) => ({ date: night, free: Math.max(0, room.beds - takenOn(room.id, night)) }));
    const minFree = Math.min(...freeEachNight.map((night) => night.free));
    const rate = rateOf(room);
    const price = rate
      ? (() => {
          const perNight = nights.map((night) => {
            const day = new Date(`${night}T00:00:00Z`).getUTCDay();
            const weekend = (day === 5 || day === 6) && rate.weekend !== undefined;
            return { date: night, amount: weekend ? rate.weekend! : rate.amount };
          });
          const nightsTotal = perNight.reduce((sum, night) => sum + night.amount, 0);
          if (rate.per !== "room") {
            return { currency: rate.currency, per_guest_per_night: perNight, total: nightsTotal * guests };
          }
          // The room's price each night, shared among the guests to the kip or the cent; the total is exact.
          const unit = rate.currency === "USD" ? 100 : 1;
          return {
            currency: rate.currency,
            per_guest_per_night: perNight.map((night) => ({ date: night.date, amount: Math.round((night.amount * unit) / guests) / unit })),
            per_room_per_night: perNight,
            total: nightsTotal,
          };
        })()
      : null;
    return { freeEachNight, minFree, price };
  }

  function availability(query: URLSearchParams): [number, unknown] {
    const guestsText = query.get("guests") ?? "";
    const guests = /^\d+$/.test(guestsText) ? Number(guestsText) : NaN;
    const [from, to] = [query.get("check_in"), query.get("check_out")];
    const issues = stayIssues(from, to, guests);
    if (issues.length > 0) return [400, { error: "invalid_request", issues }];
    return [
      200,
      {
        property: { name: "House of Jars", timezone: "Asia/Vientiane" },
        check_in: from,
        check_out: to,
        nights: nightsOf(from!, to!).length,
        guests,
        mode: state.bookingMode,
        hold_hours: state.holdHours,
        limits: { ...state.limits },
        room_types: FAKE_ROOMS.map((room) => {
          const { freeEachNight, minFree, price } = roomAvailability(room, from!, to!, guests);
          return {
            id: room.id,
            name: room.name,
            kind: room.kind,
            description: room.description,
            features: [...room.features],
            free_each_night: freeEachNight,
            min_free: minFree,
            bookable: minFree >= guests,
            price,
          };
        }),
      },
    ];
  }

  /** The contract's body rules, by hand. */
  function bookingIssues(body: Record<string, unknown>): Issue[] {
    const issues: Issue[] = [];
    const keys = Object.keys(body);
    const known: readonly string[] = state.quotes ? [...BOOKING_KEYS, ...QUOTE_KEYS] : BOOKING_KEYS;
    // A strict body, as Shadow Check-in's schema reports it: one issue about the body as a whole.
    const extras = keys.filter((k) => !known.includes(k));
    if (extras.length > 0) {
      issues.push({ field: "body", message: `Unrecognized keys: ${extras.map((k) => `"${k}"`).join(", ")}` });
    }
    // A bad quote is an issue on its own field. One missing from the pair counts as null (compared later).
    if (state.quotes && "quoted_total" in body && !(body.quoted_total === null || (typeof body.quoted_total === "number" && body.quoted_total >= 0))) {
      issues.push({ field: "quoted_total", message: "A total of 0 or more, or null." });
    }
    if (state.quotes && "quoted_currency" in body && ![null, "LAK", "USD"].includes(body.quoted_currency as string | null)) {
      issues.push({ field: "quoted_currency", message: "LAK, USD or null." });
    }
    for (const missing of BOOKING_KEYS.filter((k) => !keys.includes(k))) {
      issues.push({ field: missing, message: "Missing (send null for an empty optional field)." });
    }
    const text = (value: unknown, min: number, max: number) =>
      typeof value === "string" && value === value.trim() && value.length >= min && value.length <= max;
    const nullOr = (value: unknown, ok: (v: unknown) => boolean) => value === null || ok(value);
    if (!isUuid(body.client_ref)) issues.push({ field: "client_ref", message: "Must be a UUID." });
    if (!isUuid(body.room_type_id)) issues.push({ field: "room_type_id", message: "Must be a UUID." });
    else if (!FAKE_ROOMS.some((room) => room.id === body.room_type_id)) {
      issues.push({ field: "room_type_id", message: "Unknown room type." });
    }
    issues.push(...stayIssues(body.check_in, body.check_out, body.guests));
    if (!text(body.name, 1, 120)) issues.push({ field: "name", message: "1 to 120 characters, trimmed." });
    const email = (v: unknown) => typeof v === "string" && v === v.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (!nullOr(body.email, email)) issues.push({ field: "email", message: "A valid email or null." });
    if (!nullOr(body.phone, (v) => text(v, 5, 40))) issues.push({ field: "phone", message: "5 to 40 characters or null." });
    if (!body.email && !body.phone) issues.push({ field: "email", message: "Email or phone is required." });
    if (!nullOr(body.preferred_contact, (v) => v === "email" || v === "whatsapp" || v === "phone")) {
      issues.push({ field: "preferred_contact", message: "email, whatsapp, phone or null." });
    }
    const hhmm = (v: unknown) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (!nullOr(body.arrival_time, hhmm)) issues.push({ field: "arrival_time", message: "HH:MM or null." });
    if (!nullOr(body.message, (v) => text(v, 1, 2000))) issues.push({ field: "message", message: "Up to 2000 characters or null." });
    if (body.consent !== true) issues.push({ field: "consent", message: "Must be true." });
    return issues;
  }

  function bookingRequest(body: Record<string, unknown>): [number, unknown] {
    const issues = bookingIssues(body);
    if (issues.length > 0) return [400, { error: "invalid_request", issues }];

    const repeat = bookings.get(body.client_ref as string);
    if (repeat) return [200, repeat.response];

    const hourAgo = now() - 3_600_000;
    if ([...bookings.values()].filter((booking) => booking.at > hourAgo).length >= state.hourlyLimit) {
      return [429, { error: "rate_limited" }];
    }

    const room = FAKE_ROOMS.find((candidate) => candidate.id === body.room_type_id)!;
    const [from, to, guests] = [body.check_in as string, body.check_out as string, body.guests as number];
    const { minFree, price } = roomAvailability(room, from, to, guests);
    if (minFree < guests) return [409, { error: "unavailable" }];
    // The price protection: the total the guest saw must be the one booked, or nothing is.
    const [total, currency] = [price?.total ?? null, price?.currency ?? null];
    const quoted = "quoted_total" in body || "quoted_currency" in body;
    if (quoted && ((body.quoted_total ?? null) !== total || (body.quoted_currency ?? null) !== currency)) {
      return [409, { error: "price_changed", total, currency }];
    }

    const pending = state.bookingMode === "request";
    // Holds are a courtesy: a contact's requests beyond the limit are pending with no hold, and hold no beds.
    const sameContact = (request: Record<string, unknown>) =>
      (body.email !== null && request.email === body.email) || (body.phone !== null && request.phone === body.phone);
    const holding = [...bookings.values()].filter(
      (booking) =>
        typeof booking.response.hold_expires_at === "string" &&
        Date.parse(booking.response.hold_expires_at) > now() &&
        sameContact(booking.request),
    ).length;
    const held = pending && holding < state.holdsPerContact;
    if (!pending || held) take(room.id, nightsOf(from, to), guests);
    const code = nextReference();
    const response = {
      id: randomUUID(),
      reference: `HOJ-${code}`,
      status: pending ? "pending" : "confirmed",
      hold_expires_at: held ? new Date(now() + state.holdHours * 3_600_000).toISOString() : null,
      total,
      currency,
    };
    bookings.set(body.client_ref as string, { request: body, response, at: now() });
    return [201, response];
  }

  // Shadow's own check is stricter (its lib/site-counts/contract.ts); this one only adds up what arrives.
  function siteCount(body: Record<string, unknown>): [number, unknown] {
    const lines = body.counts;
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 20) {
      return [400, { error: "invalid_request", issues: [{ field: "counts", message: "1 to 20 lines." }] }];
    }
    for (const line of lines as Record<string, unknown>[]) {
      const name = `${String(line?.measure)}:${typeof line?.value === "string" ? line.value : ""}`;
      siteCounts.set(name, (siteCounts.get(name) ?? 0) + (typeof line?.n === "number" ? line.n : 1));
    }
    return [200, { status: "counted" }];
  }

  function inquiry(body: Record<string, unknown>): [number, unknown] {
    if (!isUuid(body.client_ref) || typeof body.name !== "string" || typeof body.message !== "string" || body.consent !== true) {
      return [400, { error: "invalid_request", issues: [{ field: "body", message: "Not an inquiry." }] }];
    }
    const ref = body.client_ref as string;
    const known = inquiries.has(ref);
    if (!known) inquiries.set(ref, body);
    return [known ? 200 : 201, { id: `inq-${ref.slice(0, 8)}`, status: "received" }];
  }

  async function readBody(request: IncomingMessage): Promise<{ tooLarge: true } | { tooLarge: false; json: unknown }> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += (chunk as Buffer).byteLength;
      if (size > MAX_BODY_BYTES) return { tooLarge: true };
      chunks.push(chunk as Buffer);
    }
    try {
      return { tooLarge: false, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
    } catch {
      return { tooLarge: false, json: undefined };
    }
  }

  async function answer(request: IncomingMessage): Promise<[number, unknown]> {
    const url = new URL(request.url ?? "/", "http://fake-shadow");
    const route = `${request.method} ${url.pathname}`;
    const known = [
      "GET /api/public/availability",
      "POST /api/public/booking-requests",
      "POST /api/public/inquiries",
      "POST /api/public/site-counts",
      "GET /api/public/trips",
      "POST /api/public/trip-bookings",
    ];
    const tripStatus = /^GET \/api\/public\/trip-bookings\/([^/]+)$/.exec(route);
    if (!known.includes(route) && !tripStatus) return [404, { error: "not_found" }];

    if (state.mode === "not_configured") return [503, { error: "not_configured" }];
    if (request.headers.authorization !== `Bearer ${key}`) return [401, { error: "unauthorized" }];
    if (state.mode === "rate_limited") return [429, { error: "rate_limited" }];
    if (state.mode === "server_error") return [500, { error: "server_error" }];
    if (state.mode === "malformed") return [route.startsWith("GET") ? 200 : 201, { ok: true }];

    if (route === "GET /api/public/availability") return availability(url.searchParams);
    if (route === "GET /api/public/trips") return catalogue();
    if (tripStatus) {
      const stored = tripById.get(decodeURIComponent(tripStatus[1]!));
      return stored ? [200, stored.receipt] : [404, { error: "not_found" }];
    }

    if (state.mode === "too_large" && route.includes("booking")) return [413, { error: "payload_too_large" }];
    const body = await readBody(request);
    if (body.tooLarge) return [413, { error: "payload_too_large" }];
    if (typeof body.json !== "object" || body.json === null || Array.isArray(body.json)) {
      return [400, { error: "invalid_request", issues: [{ field: "body", message: "The body must be a JSON object." }] }];
    }
    const json = body.json as Record<string, unknown>;
    if (route === "POST /api/public/site-counts") return siteCount(json);
    if (route === "POST /api/public/trip-bookings") return tripBooking(json);
    return route === "POST /api/public/booking-requests" ? bookingRequest(json) : inquiry(json);
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    // The payment company's page: no key, HTML, as a guest's browser sees it.
    const pay = /^\/pay\/trips\/([^/?]+)/.exec(request.url ?? "");
    if (pay) {
      for await (const chunk of request) void chunk;
      const id = decodeURIComponent(pay[1]!);
      const [status, html, location] = request.method === "POST" ? holdCard(id) : [...paymentPage(id), null];
      calls.push({ method: request.method ?? "", path: request.url ?? "", status });
      response.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...(location ? { location } : {}) });
      response.end(html);
      return;
    }
    const [status, body] = await answer(request);
    if (state.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.delayMs));
    calls.push({ method: request.method ?? "", path: request.url ?? "", status });
    if (response.destroyed) return;
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(body));
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      response.writeHead(500).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, options.host ?? "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;
  fakeUrl = `http://${options.host ?? "127.0.0.1"}:${port}`;

  return {
    url: fakeUrl,
    key,
    state,
    calls,
    bookings,
    inquiries,
    siteCounts,
    tripBookings,
    tripTermsVersion: termsVersion,
    setTripPrice(optionId, cents) {
      tripPrices.set(optionId, cents);
    },
    setTripTerms(lines) {
      tripTerms = [...lines];
    },
    setTripStatus: moveTrip,
    occupy(roomId, from, to, beds) {
      take(roomId, nightsOf(from, to), beds);
    },
    setRate(roomId, rate) {
      rates.set(roomId, rate);
    },
    reset() {
      Object.assign(state, defaults());
      calls.length = 0;
      bookings.clear();
      inquiries.clear();
      siteCounts.clear();
      taken.clear();
      rates.clear();
      tripBookings.clear();
      tripById.clear();
      tripPrices.clear();
      tripTerms = FAKE_TRIP_TERMS;
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

// `npm run fake-shadow`: run it on its own, for the smoke test or to try the booking form.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FAKE_SHADOW_PORT ?? 4010);
  const fake = await startFakeShadow({ port, key: process.env.SHADOW_INQUIRY_KEY || FAKE_SHADOW_KEY });
  console.log(`Fake Shadow Check-in at ${fake.url}. Start the site with:
  SHADOW_API_URL=${fake.url} SHADOW_INQUIRY_KEY=${fake.key}`);
}
