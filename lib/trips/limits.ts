import { processSingleton, type GateDecision, type Limit } from "../gate";
import { createRateLimiter, createWindowLimiter, type RateLimitDecision } from "../rate-limit";

/*
 * The website's limits in front of Shadow Check-in's trips API, kept strictly
 * inside Shadow's limits for the website's key (docs/TRIPS_API.md, "Limits on
 * both sides"). A client is an IPv4 address or an IPv6 /64 (lib/rate-limit.ts).
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Shadow's limits per inbound key, in any hour (the trips contract). */
export const SHADOW_TRIP_BOOKINGS_HOURLY_LIMIT = 20;
export const SHADOW_CATALOGUE_HOURLY_LIMIT = 600;

/**
 * Trip bookings, counted only when valid and on their way to Shadow:
 *  - new bookings per client: at most 3 in any hour and 6 in any day (a new
 *    client_ref is a new booking);
 *  - the same booking again (its client_ref already sent, after a timeout, an
 *    error or a payment page that couldn't be opened): at most 10 in any hour
 *    per client. Shadow answers a repeat from the booking it has, so it never
 *    spends the guest's allowance for new bookings;
 *  - per server instance, every call: 10 at once, then one every 6 minutes,
 *    so at most 20 in any hour, within Shadow's 20.
 */
export const TRIP_BOOKING_LIMITS = {
  perClientHour: { limit: 3, windowMs: HOUR },
  perClientDay: { limit: 6, windowMs: DAY },
  repeatsPerClient: { limit: 10, windowMs: HOUR },
  perInstance: { capacity: 10, refillMs: 6 * MINUTE },
} as const;

/**
 * The catalogue: per client 30 at once, then one every 10 seconds (the page
 * asks once, and again after a change); lookups that reach Shadow (the cache
 * answers the rest), per server instance, 20 at once, then one every 10
 * seconds: at most 380 in any hour, under Shadow's 600.
 */
export const CATALOGUE_LIMITS = {
  perClient: { capacity: 30, refillMs: 10_000 },
  perInstance: { capacity: 20, refillMs: 10_000 },
} as const satisfies Record<string, Limit>;

/** Where a trip booking stands, per client: 30 at once, then one every 2 seconds (the return page asks every 3). */
export const STATUS_LIMIT = { capacity: 30, refillMs: 2_000 } as const satisfies Limit;

export interface TripBookingGate {
  take(client: string, clientRef: string): GateDecision;
}

export interface Bucket {
  take(key: string): RateLimitDecision;
}

export interface CatalogueLimiters {
  readonly perClient: Bucket;
  readonly perInstance: Bucket;
}

const refused = (decisions: readonly RateLimitDecision[]): RateLimitDecision | null => {
  const no = decisions.filter((decision) => !decision.allowed);
  return no.length > 0 ? { allowed: false, retryAfterSeconds: Math.max(...no.map((d) => d.retryAfterSeconds)) } : null;
};

/**
 * The client's own limits first, so one client can't drain everyone's
 * allowance; a booking the instance turns away (busy) costs the client nothing.
 */
export function createTripBookingGate(now: () => number = Date.now): TripBookingGate {
  const hour = createWindowLimiter({ ...TRIP_BOOKING_LIMITS.perClientHour, now });
  const day = createWindowLimiter({ ...TRIP_BOOKING_LIMITS.perClientDay, now });
  const repeats = createWindowLimiter({ ...TRIP_BOOKING_LIMITS.repeatsPerClient, now });
  const instance = createRateLimiter({ ...TRIP_BOOKING_LIMITS.perInstance, now, maxKeys: 1 });
  // "client client_ref" -> when it was first let through, least recent first; kept for a day, like the daily limit.
  const sent = new Map<string, number>();

  return {
    take(client, clientRef) {
      const time = now();
      for (const [key, at] of sent) {
        if (time - at < DAY) break;
        sent.delete(key);
      }
      const ref = `${client} ${clientRef}`;
      const repeat = sent.has(ref);
      const own = repeat ? [repeats] : [hour, day];
      const limited = refused(own.map((limiter) => limiter.check(client)));
      if (limited) return { allowed: false, reason: "rate_limited", retryAfterSeconds: limited.retryAfterSeconds };
      const everyone = instance.take("all");
      if (!everyone.allowed) return { allowed: false, reason: "busy", retryAfterSeconds: everyone.retryAfterSeconds };
      for (const limiter of own) limiter.record(client);
      if (!repeat) {
        sent.set(ref, time);
        // Bounded: at most 6 new bookings per client per day, for 10,000 clients.
        if (sent.size > 60_000) sent.delete(sent.keys().next().value!);
      }
      return { allowed: true };
    },
  };
}

export function createCatalogueLimiters(now?: () => number): CatalogueLimiters {
  return {
    perClient: createRateLimiter({ ...CATALOGUE_LIMITS.perClient, now }),
    perInstance: createRateLimiter({ ...CATALOGUE_LIMITS.perInstance, now, maxKeys: 1 }),
  };
}

export function createStatusLimiter(now?: () => number): Bucket {
  return createRateLimiter({ ...STATUS_LIMIT, now });
}

export function sharedTripBookingGate(): TripBookingGate {
  return processSingleton("houseofjars.trip-booking-gate", () => createTripBookingGate());
}

export function sharedCatalogueLimiters(): CatalogueLimiters {
  return processSingleton("houseofjars.trips-catalogue-limiters", () => createCatalogueLimiters());
}

export function sharedTripStatusLimiter(): Bucket {
  return processSingleton("houseofjars.trip-status-limiter", () => createStatusLimiter());
}
