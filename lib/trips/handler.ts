import { json, readJsonBody, rejectCrossSite, rejectForeignOrigin } from "../http";
import { submitErrorStatus, type ShadowConfig } from "../inquiry/submit";
import { clientKey } from "../rate-limit";
import type { CatalogueCache } from "./cache";
import { tripReturnUrl } from "./config";
import { MAX_TRIP_BOOKING_BYTES, isTripBookingId, parseTripBooking, shadowBody } from "./contract";
import type { Bucket, CatalogueLimiters, TripBookingGate } from "./limits";
import { fetchCatalogue, fetchTripReceipt, sendTripBooking, type CatalogueResult } from "./shadow";

/*
 * The website's trips routes (docs/TRIPS_API.md), built here so the tests can
 * run them against the fake Shadow Check-in:
 *  - GET /api/trips: the catalogue as the page needs it, { "online": false } in every off case;
 *  - POST /api/trips/booking: the guest's booking, forwarded with the website's own return_url;
 *  - GET /api/trips/booking/{id}: where a trip booking stands.
 * Every answer is JSON with Cache-Control: no-store.
 */

interface TripsDeps {
  /** Shadow's address and the property's key; null when either is not set. */
  readonly config: () => ShadowConfig | null;
  /** Payments to a test bank are offered only where BOOKING_TEST_PAYMENTS is "on". */
  readonly testAllowed: () => boolean;
  readonly siteUrl: string;
  readonly fetch?: typeof fetch;
  /** How long to wait for Shadow (default 10 seconds; 20 for a booking). */
  readonly timeoutMs?: number;
  readonly now?: () => number;
  readonly log?: (message: string) => void;
}

export interface CatalogueHandlerDeps extends TripsDeps {
  readonly cache: CatalogueCache;
  readonly limiters: CatalogueLimiters;
}

export interface TripBookingHandlerDeps extends TripsDeps {
  readonly cache: CatalogueCache;
  /** Lookups of the catalogue that reach Shadow, per instance (shared with GET /api/trips). */
  readonly limiters: Pick<CatalogueLimiters, "perInstance">;
  /** Per client and per instance, strictly inside Shadow's limit for the key. */
  readonly gate: TripBookingGate;
}

export interface TripStatusHandlerDeps extends TripsDeps {
  readonly limiter: Bucket;
}

/**
 * A booking waits longer for Shadow than a lookup: Shadow opens the payment
 * company's page before it answers, and a guest told "try again" too early
 * only sends the same booking twice.
 */
const BOOKING_TIMEOUT_MS = 20_000;

const callDeps = (config: ShadowConfig, deps: Pick<TripsDeps, "fetch" | "timeoutMs" | "testAllowed" | "log">) => ({
  config,
  fetch: deps.fetch,
  timeoutMs: deps.timeoutMs,
  testAllowed: deps.testAllowed(),
  log: deps.log,
});

/** What a live lookup of the catalogue needs: the one cache and the one allowance of this server instance. */
export interface CatalogueLookupDeps extends Pick<TripsDeps, "fetch" | "timeoutMs" | "testAllowed" | "log"> {
  readonly cache: CatalogueCache;
  /** Lookups that reach Shadow, per instance. */
  readonly limiters: Pick<CatalogueLimiters, "perInstance">;
}

/**
 * The catalogue from the cache, or from Shadow when the instance's allowance
 * lets it ask ("busy" when it doesn't). Shared with the door for AI
 * assistants (lib/agents/mcp.ts), so every live lookup of the rides, whoever
 * asks, is answered from the same minute's catalogue and counts against the
 * same allowance, strictly inside Shadow's limit for the website's key.
 */
export function catalogueFor(config: ShadowConfig, deps: CatalogueLookupDeps): Promise<CatalogueResult> {
  const cached = deps.cache.get();
  if (cached) return cached;
  const everyone = deps.limiters.perInstance.take("all");
  if (!everyone.allowed) return Promise.resolve({ ok: false, error: "busy" });
  const lookup = fetchCatalogue(callDeps(config, deps));
  deps.cache.put(lookup);
  return lookup;
}

const rateLimited = (retryAfterSeconds: number) =>
  json({ error: "rate_limited" }, 429, { "retry-after": String(retryAfterSeconds) });

const CLOSED = { online: false } as const;

/**
 * GET /api/trips. The page shows its card block only for { "online": true };
 * anything else (not configured, Shadow off, unreachable or busy, a catalogue
 * that doesn't fit the contract, test payments where they aren't allowed, or
 * this client asking too often) is { "online": false }, and the page stays as
 * it is without it.
 */
export function createCatalogueHandler(deps: CatalogueHandlerDeps) {
  return async function handleCatalogue(request: Request): Promise<Response> {
    const refused = rejectForeignOrigin(request, deps.siteUrl);
    if (refused) return refused;
    const config = deps.config();
    if (!config) return json(CLOSED);
    if (!deps.limiters.perClient.take(clientKey(request.headers)).allowed) return json(CLOSED);
    const result = await catalogueFor(config, deps);
    return json(result.ok ? result.catalogue : CLOSED);
  };
}

/** POST /api/trips/booking: the guest's booking, forwarded to Shadow Check-in exactly as the contract says. */
export function createTripBookingHandler(deps: TripBookingHandlerDeps) {
  return async function handleTripBooking(request: Request): Promise<Response> {
    const refused = rejectCrossSite(request, deps.siteUrl);
    if (refused) return refused;

    const config = deps.config();
    if (!config) return json({ error: "not_configured" }, 503);

    const body = await readJsonBody(request, MAX_TRIP_BOOKING_BYTES);
    if (!body.ok) {
      return body.status === 413
        ? json({ error: "payload_too_large" }, 413)
        : json({ error: "invalid_request", issues: [{ field: "form", message: "The request was not valid JSON." }] }, 400);
    }

    const parsed = parseTripBooking(body.value, deps.now?.());
    if (!parsed.ok) return json({ error: "invalid_request", issues: parsed.issues }, 400);

    // Only while the website itself offers trips by card: a catalogue that is off, or in test mode where
    // test payments aren't allowed, takes no booking, even from a page left open or a hand-made request.
    const catalogue = await catalogueFor(config, deps);
    if (!catalogue.ok) return json({ error: catalogue.error }, submitErrorStatus[catalogue.error]);
    if (!catalogue.catalogue.online) return json({ error: "not_configured" }, 503);

    // Only bookings that would reach Shadow count, so fixing a typo never locks a guest out; and sending
    // the same booking again (its client_ref) never counts as a new one.
    const decision = deps.gate.take(clientKey(request.headers), parsed.request.client_ref);
    if (!decision.allowed) {
      return decision.reason === "rate_limited"
        ? rateLimited(decision.retryAfterSeconds)
        : json({ error: "busy" }, 503, { "retry-after": String(decision.retryAfterSeconds) });
    }

    // The payment page sends the guest back to this website's own page, never to an address the browser chose.
    const result = await sendTripBooking(shadowBody(parsed.request, tripReturnUrl(deps.siteUrl)), {
      ...callDeps(config, deps),
      timeoutMs: deps.timeoutMs ?? BOOKING_TIMEOUT_MS,
    });
    if (result.ok) return json(result.receipt, result.repeat ? 200 : 201);
    if (result.error === "conflict") {
      // A new price, new terms or a departure gone: the next guest must hear it from Shadow.
      deps.cache.invalidate();
      const { conflict } = result;
      if (conflict.kind === "price_changed") return json({ error: "price_changed", unit_price: conflict.unitPrice }, 409);
      return json({ error: conflict.kind === "terms_changed" ? "terms_changed" : "unavailable" }, 409);
    }
    if (result.error === "invalid_request") return json({ error: "invalid_request", issues: result.issues }, 400);
    return json({ error: result.error }, submitErrorStatus[result.error]);
  };
}

/**
 * GET /api/trips/booking/{id}: where a trip booking stands, for the page the
 * payment page sends the guest back to. Shadow's id is a random UUID only the
 * guest's own booking carries; the receipt has no personal data.
 */
export function createTripStatusHandler(deps: TripStatusHandlerDeps) {
  return async function handleTripStatus(request: Request, id: string): Promise<Response> {
    const refused = rejectForeignOrigin(request, deps.siteUrl);
    if (refused) return refused;
    const config = deps.config();
    if (!config) return json({ error: "not_configured" }, 503);
    if (!isTripBookingId(id)) return json({ error: "not_found" }, 404);
    const allowed = deps.limiter.take(clientKey(request.headers));
    if (!allowed.allowed) return rateLimited(allowed.retryAfterSeconds);
    const result = await fetchTripReceipt(id, callDeps(config, deps));
    if (result.ok) return json(result.receipt);
    if (result.error === "not_found") return json({ error: "not_found" }, 404);
    return json({ error: result.error }, submitErrorStatus[result.error]);
  };
}
