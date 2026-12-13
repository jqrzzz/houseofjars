import { z } from "zod";
import { addDays, houseToday, isIsoDate } from "../dates";
import { toFieldIssues } from "../inquiry/schema";
import { testPaymentsAllowed } from "./config";
import { tripText } from "./text";
import {
  CLOCK_TIME,
  DECLINE_REASONS,
  DESK_CURRENCIES,
  MAX_EMAIL,
  MAX_NAME,
  MAX_NOTE,
  MAX_TRAVELLERS,
  PHONE_LENGTH,
  TRIP_KINDS,
  TRIP_STATUSES,
  type DeclineReason,
  type FieldIssue,
  type OpenCatalogue,
  type ShadowTripBooking,
  type TripBookingRequest,
  type TripCatalogue,
  type TripKind,
  type TripOption,
  type TripReceipt,
  type TripRoute,
} from "./types";

/*
 * Shadow Check-in's trips contract (docs/TRIPS_API.md), server side:
 *  - readCatalogue: Shadow's 200 answer to GET /api/public/trips, as the page needs it;
 *  - parseTripBooking: the body of POST /api/trips/booking (the browser's), checked strictly;
 *  - shadowBody: the body POSTed to Shadow's /api/public/trip-bookings, keys in the contract's order;
 *  - readReceipt: a trip booking as Shadow says it stands;
 *  - readConflict and refusedTripIssues: Shadow's 409s and 400s.
 * What the website sends is strict. Shadow's answers may carry fields the
 * website doesn't use yet; those are dropped. One departure or route that
 * doesn't fit the contract is left out rather than closing the whole list.
 */

export const MAX_TRIP_BOOKING_BYTES = 16 * 1024;

/** The website's own bound on how far ahead a date may be, whatever the house's window (Shadow applies that). */
const MAX_DAYS_AHEAD = 730;

export { tripText } from "./text";

const clock = z.string().regex(CLOCK_TIME);
const instant = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const isoDate = z.string().refine(isIsoDate);
const text = z.string().trim().min(1);
const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((value) => value || null);
const kind = z.string().transform((value): TripKind | null => TRIP_KINDS.find((known) => known === value) ?? null);
const deskSchema = z.object({ amount: z.number().int().nonnegative(), currency: z.enum(DESK_CURRENCIES) });

const optionSchema = z.object({
  id: z.uuid(),
  label: text,
  pickup: clock.nullable(),
  departs: clock,
  arrives: clock.nullable(),
  arrives_days: z.number().int().min(0).max(3),
  desk: deskSchema,
  price: z.number().int().positive(),
});

const routeSchema = z.object({
  id: z.uuid(),
  kind,
  region: optionalText,
  from: text,
  to: text,
  note: optionalText,
  options: z.array(z.unknown()),
});

const catalogueSchema = z.object({
  property: z.object({ name: z.string(), timezone: z.string().min(1) }),
  online: z.boolean(),
  test: z.boolean(),
  currency: z.literal("USD"),
  rules: z.object({
    cutoff_hours: z.number().int().nonnegative(),
    window_days: z.number().int().nonnegative(),
    max_travellers: z.number().int().positive(),
    pay_minutes: z.number().int().positive(),
    answer_minutes: z.number().int().positive(),
    answer_from: clock,
    answer_until: clock,
  }),
  pickup_place: text,
  seller: z.object({ name: optionalText, statement: optionalText }),
  terms: z.object({ version: text, lines: z.array(z.string()) }),
  routes: z.array(z.unknown()),
});

/** A time zone this runtime knows, else the house's own. */
function knownZone(zone: string): string {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return zone;
  } catch {
    return "Asia/Vientiane";
  }
}

/**
 * Shadow's catalogue as the page needs it, or null when it doesn't fit the
 * contract (the website then treats Shadow as unavailable). Off, test
 * payments where they aren't allowed (lib/trips/config.ts), no terms, or no
 * departure to offer: closed, and the page shows the message form only.
 */
export function readCatalogue(body: unknown, testAllowed = testPaymentsAllowed()): TripCatalogue | null {
  const parsed = catalogueSchema.safeParse(body);
  if (!parsed.success) return null;
  const data = parsed.data;
  if (!data.online || (data.test && !testAllowed)) return { online: false };

  const routes: TripRoute[] = data.routes.flatMap((raw) => {
    const route = routeSchema.safeParse(raw);
    if (!route.success) return [];
    const options = route.data.options.flatMap((option): TripOption[] => {
      const read = optionSchema.safeParse(option);
      return read.success ? [read.data] : [];
    });
    return options.length > 0 ? [{ ...route.data, options }] : [];
  });
  const lines = data.terms.lines.map((line) => line.trim()).filter(Boolean);
  if (routes.length === 0 || lines.length === 0) return { online: false };

  const catalogue: OpenCatalogue = {
    online: true,
    test: data.test,
    timezone: knownZone(data.property.timezone),
    rules: data.rules,
    pickup_place: data.pickup_place,
    seller: data.seller,
    terms: { version: data.terms.version, lines },
    routes,
  };
  return catalogue;
}

const blankToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);

/** Optional field: blank strings and missing keys become null. */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess(blankToNull, schema.nullish()).transform((value) => value ?? null);
}

const bookingSchema = z.strictObject({
  client_ref: z.uuid(tripText.checkForm),
  option_id: z.uuid(tripText.option),
  date: z.string(tripText.date).refine(isIsoDate, tripText.date),
  travellers: z
    .number(tripText.travellers)
    .int(tripText.travellers)
    .min(1, tripText.travellers)
    .max(MAX_TRAVELLERS, tripText.travellersRefused),
  name: z.string(tripText.name).trim().min(1, tripText.name).max(MAX_NAME, tripText.nameLong),
  email: z
    .string(tripText.email)
    .trim()
    .min(1, tripText.email)
    .max(MAX_EMAIL, tripText.emailCheck)
    .pipe(z.email(tripText.emailCheck)),
  phone: optional(z.string().trim().min(PHONE_LENGTH.min, tripText.phone).max(PHONE_LENGTH.max, tripText.phone)),
  staying: z
    .boolean(tripText.checkForm)
    .nullish()
    .transform((value) => value ?? null),
  note: optional(z.string().trim().max(MAX_NOTE, tripText.note)),
  unit_price: z.number(tripText.checkForm).int(tripText.checkForm).positive(tripText.checkForm),
  terms_version: z.string(tripText.checkForm).trim().min(1, tripText.checkForm).max(64, tripText.checkForm),
  agree: z.literal(true, tripText.agree),
});

/**
 * The browser's booking, checked strictly (a return_url from the browser is an
 * unknown key, refused), or what the guest must fix. The date must be real,
 * from today at the house and within two years: the house's cut-off and window
 * are Shadow's to judge (its 400 comes back as a date issue).
 */
export function parseTripBooking(
  input: unknown,
  now = Date.now(),
): { ok: true; request: TripBookingRequest } | { ok: false; issues: FieldIssue[] } {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: toFieldIssues(parsed.error) };
  const v = parsed.data;
  const today = houseToday(now);
  if (v.date < today || v.date > addDays(today, MAX_DAYS_AHEAD)) {
    return { ok: false, issues: [{ field: "date", message: tripText.dateRefused }] };
  }
  return {
    ok: true,
    request: {
      client_ref: v.client_ref,
      option_id: v.option_id,
      date: v.date,
      travellers: v.travellers,
      name: v.name,
      email: v.email,
      phone: v.phone,
      staying: v.staying,
      note: v.note,
      unit_price: v.unit_price,
      terms_version: v.terms_version,
      agree: true,
    },
  };
}

/** The body for Shadow: the browser's booking in the contract's order, and the website's own return_url. */
export function shadowBody(request: TripBookingRequest, returnUrl: string): ShadowTripBooking {
  return {
    client_ref: request.client_ref,
    option_id: request.option_id,
    date: request.date,
    travellers: request.travellers,
    name: request.name,
    email: request.email,
    phone: request.phone,
    staying: request.staying,
    note: request.note,
    unit_price: request.unit_price,
    terms_version: request.terms_version,
    agree: true,
    return_url: returnUrl,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether an id can be a trip booking's (a UUID): anything else is not found, without asking Shadow. */
export function isTripBookingId(id: string): boolean {
  return UUID.test(id);
}

const receiptSchema = z.object({
  id: z.string().regex(UUID),
  // A property prefix, then 6 unambiguous characters: "HOJ-T7K3M9".
  reference: z.string().regex(/^[A-Z0-9]{1,12}-[A-Z0-9]{6}$/),
  status: z.enum(TRIP_STATUSES),
  test: z.boolean(),
  trip: z.object({
    kind,
    from: text,
    to: text,
    label: text,
    date: isoDate,
    pickup: clock.nullable(),
    departs: clock,
    arrives: clock.nullable(),
    arrives_days: z.number().int().min(0).max(3),
    pickup_place: text,
    travellers: z.number().int().positive(),
  }),
  money: z.object({
    currency: z.literal("USD"),
    unit_price: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    charged: z.number().int().nonnegative(),
    refunded: z.number().int().nonnegative(),
    desk: deskSchema,
  }),
  payment: z
    .object({
      url: z
        .string()
        .regex(/^https?:\/\/\S+$/)
        .nullable(),
      expires_at: instant,
    })
    .nullable(),
  answer_by: instant.nullable(),
  decline: z
    .object({
      // A reason this website doesn't know yet reads as "other".
      reason: z.string().transform((reason): DeclineReason => DECLINE_REASONS.find((known) => known === reason) ?? "other"),
      note: optionalText,
      suggest: z.object({ option_id: z.uuid(), date: isoDate }).nullish().transform((suggest) => suggest ?? null),
    })
    .nullable(),
});

/** A trip booking as Shadow says it stands, or null when it doesn't fit the contract. */
export function readReceipt(body: unknown): TripReceipt | null {
  const parsed = receiptSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

/** Shadow's 409, by its error: a new price (or none, when the departure can't be priced now), new terms, or gone. */
export type TripConflict =
  | { readonly kind: "price_changed"; readonly unitPrice: number | null }
  | { readonly kind: "terms_changed" }
  | { readonly kind: "sold_out" };

const priceChangedSchema = z.object({ error: z.literal("price_changed"), unit_price: z.number().int().positive().nullable() });

export function readConflict(body: unknown): TripConflict {
  const price = priceChangedSchema.safeParse(body);
  if (price.success) return { kind: "price_changed", unitPrice: price.data.unit_price };
  const error = (body as { error?: unknown } | null)?.error;
  return error === "terms_changed" ? { kind: "terms_changed" } : { kind: "sold_out" };
}

const shadowIssuesSchema = z.object({ issues: z.array(z.object({ field: z.string(), message: z.string() })) });

/** Guest wording for the fields Shadow's 400 names (its own messages are written for developers). */
const refusedField: Readonly<Record<string, string>> = {
  option_id: tripText.optionRefused,
  date: tripText.dateRefused,
  travellers: tripText.travellersRefused,
  name: tripText.name,
  email: tripText.emailCheck,
  phone: tripText.phone,
  note: tripText.note,
  agree: tripText.agree,
};

/** Shadow's 400 issues in the guest's words, one per field; "form" when none can be placed. */
export function refusedTripIssues(body: unknown): FieldIssue[] {
  const parsed = shadowIssuesSchema.safeParse(body);
  const fields = parsed.success ? parsed.data.issues.map((issue) => issue.field.split(".")[0] ?? "") : [];
  const placed = [...new Set(fields)].flatMap((field) => {
    const message = refusedField[field];
    return message ? [{ field, message }] : [];
  });
  return placed.length > 0 ? placed : [{ field: "form", message: tripText.checkForm }];
}
