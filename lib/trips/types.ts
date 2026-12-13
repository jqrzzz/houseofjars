/*
 * Trips by card (docs/TRIPS_API.md): what the website's own routes,
 * /api/trips, /api/trips/booking and /api/trips/booking/{id}, send to the
 * page. The shapes follow Shadow Check-in's trips contract, minus what the
 * page doesn't need. Browser-safe and free of zod.
 */

export const TRIP_KINDS = ["bus", "train", "tour"] as const;
export type TripKind = (typeof TRIP_KINDS)[number];

/**
 * The currencies a cash price at the house comes in: every one Shadow lets a
 * house type a price in, so no departure drops out of the page for its
 * currency. Amounts in the smallest unit (whole kip or dong; satang, sen, cents).
 */
export const DESK_CURRENCIES = ["LAK", "THB", "VND", "KHR", "USD"] as const;
export type DeskCurrency = (typeof DESK_CURRENCIES)[number];

/** A cash price at the house, in the currency's smallest unit. */
export interface DeskPrice {
  readonly amount: number;
  readonly currency: DeskCurrency;
}

/** One departure the guest can choose. Times are "HH:MM" in the property's time. */
export interface TripOption {
  readonly id: string;
  /** The vehicle or class: "Minivan", "Sleeping bus". */
  readonly label: string;
  /** When the guest is collected at the pick-up place; null: the team tells the guest. */
  readonly pickup: string | null;
  readonly departs: string;
  /** About when it arrives; null: not given. */
  readonly arrives: string | null;
  /** 0 the same day, 1 the next day. */
  readonly arrives_days: number;
  /** The cash price at the house for one traveller. */
  readonly desk: DeskPrice;
  /** The card price for one traveller, in US cents (whole dollars). */
  readonly price: number;
}

export interface TripRoute {
  readonly id: string;
  /** Null when Shadow sends a kind this website doesn't know yet. */
  readonly kind: TripKind | null;
  /** A heading for the list ("Laos", "Thailand"), or null. */
  readonly region: string | null;
  readonly from: string;
  readonly to: string;
  /** One line about the route for the guest, or null. */
  readonly note: string | null;
  readonly options: readonly TripOption[];
}

export interface TripRules {
  readonly cutoff_hours: number;
  readonly window_days: number;
  readonly max_travellers: number;
  readonly pay_minutes: number;
  readonly answer_minutes: number;
  readonly answer_from: string;
  readonly answer_until: string;
}

/** Who takes the card payment (the legal name) and what the card statement shows; either may be null. */
export interface TripSeller {
  readonly name: string | null;
  readonly statement: string | null;
}

export interface TripTerms {
  readonly version: string;
  readonly lines: readonly string[];
}

/** What GET /api/trips answers when the house sells trips by card on this website. */
export interface OpenCatalogue {
  readonly online: true;
  /** Payments go to a test bank or the payment company's test mode: no money moves. */
  readonly test: boolean;
  /** The property's time zone, for "today" and the cut-off. */
  readonly timezone: string;
  readonly rules: TripRules;
  readonly pickup_place: string;
  readonly seller: TripSeller;
  readonly terms: TripTerms;
  readonly routes: readonly TripRoute[];
}

/** Every case where the page shows no card booking: not configured, unreachable, off, or test payments not allowed. */
export interface ClosedCatalogue {
  readonly online: false;
}

export type TripCatalogue = OpenCatalogue | ClosedCatalogue;

/** The body of POST /api/trips/booking: Shadow's body without return_url, which the website's server adds. */
export interface TripBookingRequest {
  readonly client_ref: string;
  readonly option_id: string;
  readonly date: string;
  readonly travellers: number;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly staying: boolean | null;
  readonly note: string | null;
  readonly unit_price: number;
  readonly terms_version: string;
  readonly agree: true;
}

/** The body Shadow receives: the browser's, and the page the payment page sends the guest back to. */
export interface ShadowTripBooking extends TripBookingRequest {
  readonly return_url: string;
}

export const TRIP_STATUSES = ["pending", "held", "confirmed", "declined", "expired", "lapsed", "refunded"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const DECLINE_REASONS = ["full", "not_running", "other"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export interface TripDecline {
  readonly reason: DeclineReason;
  readonly note: string | null;
  /** Another departure the team offers, or null. */
  readonly suggest: { readonly option_id: string; readonly date: string } | null;
}

/** A trip booking as Shadow says it stands. It never carries the guest's name, email or phone. */
export interface TripReceipt {
  readonly id: string;
  readonly reference: string;
  readonly status: TripStatus;
  readonly test: boolean;
  readonly trip: {
    readonly kind: TripKind | null;
    readonly from: string;
    readonly to: string;
    readonly label: string;
    readonly date: string;
    readonly pickup: string | null;
    readonly departs: string;
    readonly arrives: string | null;
    readonly arrives_days: number;
    readonly pickup_place: string;
    readonly travellers: number;
  };
  readonly money: {
    readonly currency: "USD";
    readonly unit_price: number;
    readonly total: number;
    readonly charged: number;
    readonly refunded: number;
    readonly desk: DeskPrice;
  };
  /** While pending: the payment page (url null when it couldn't be opened) and when it runs out. */
  readonly payment: { readonly url: string | null; readonly expires_at: string } | null;
  /** While held: when the team's answer is due (ISO). */
  readonly answer_by: string | null;
  readonly decline: TripDecline | null;
}

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
}

/**
 * Why a request to the website's trips routes failed:
 * - invalid: the booking needs changing (issues say what);
 * - rate_limited: this guest sent many bookings in a short time;
 * - busy: the line to Shadow Check-in is busy (never the guest's fault);
 * - not_configured: trips are not sold by card now;
 * - unavailable: Shadow Check-in could not be reached;
 * - price_changed: the card price isn't the one the guest saw (nothing was stored);
 * - terms_changed: the terms changed while the guest was booking (nothing was stored);
 * - sold_out: the departure is no longer sold online (Shadow's 409 "unavailable");
 * - not_found: no such trip booking.
 */
export type TripProblem =
  | "invalid"
  | "rate_limited"
  | "busy"
  | "not_configured"
  | "unavailable"
  | "price_changed"
  | "terms_changed"
  | "sold_out"
  | "not_found";

/** The contract's bounds on what the guest types. */
export const MAX_NAME = 120;
export const MAX_EMAIL = 254;
export const MAX_NOTE = 500;
export const PHONE_LENGTH = { min: 5, max: 40 } as const;
/** The website's own sanity bound on travellers, whatever the house sets. */
export const MAX_TRAVELLERS = 50;
/** "HH:MM", 00:00 to 23:59. */
export const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
