import type { ShadowConfig } from "../inquiry/submit";
import { readCatalogue, readConflict, readReceipt, refusedTripIssues, type TripConflict } from "./contract";
import type { FieldIssue, ShadowTripBooking, TripCatalogue, TripReceipt } from "./types";

/*
 * The website's three calls to Shadow Check-in's trips API, with the
 * property's inbound key (server side only): Bearer key, a 10-second timeout
 * (the routes give a booking 20), never cached (a page built ahead of time
 * keeps the answer for as long as the page itself lasts: `timed`). None
 * throws: every answer maps to a result the routes turn into a calm message
 * for the guest.
 */

/**
 * busy: Shadow's limit for the website's key was reached. That limit is
 * shared by every guest, so it is never reported as the guest sending too much.
 */
export type ShadowProblem = "busy" | "not_configured" | "unavailable";

export type CatalogueResult =
  | { readonly ok: true; readonly catalogue: TripCatalogue }
  | { readonly ok: false; readonly error: ShadowProblem };

export type TripBookingResult =
  | { readonly ok: true; readonly receipt: TripReceipt; readonly repeat: boolean }
  | { readonly ok: false; readonly error: "conflict"; readonly conflict: TripConflict }
  | { readonly ok: false; readonly error: "invalid_request"; readonly issues: readonly FieldIssue[] }
  | { readonly ok: false; readonly error: ShadowProblem };

export type TripStatusResult =
  | { readonly ok: true; readonly receipt: TripReceipt }
  | { readonly ok: false; readonly error: "not_found" | ShadowProblem };

export interface ShadowCallDeps {
  readonly config: ShadowConfig;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  /** Payments to a test bank are offered only where allowed (lib/trips/config.ts). */
  readonly testAllowed?: boolean;
  /**
   * For a page or a file built ahead of time and built again on its own timer
   * (lib/trips/published.ts): the lookup carries no cache setting, so it is
   * made once each time the page is built and the page stays one that is
   * built ahead of time. Everywhere else the answer is never cached.
   */
  readonly timed?: boolean;
  readonly log?: (message: string) => void;
}

function log(deps: ShadowCallDeps, message: string) {
  (deps.log ?? ((text: string) => console.error(text)))(message);
}

/** A call to Shadow, or null when it could not be reached (logged, never with guest data). */
async function call(path: string, init: RequestInit, deps: ShadowCallDeps, what: string): Promise<Response | null> {
  try {
    return await (deps.fetch ?? fetch)(`${deps.config.apiUrl}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${deps.config.key}` },
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
      ...(deps.timed ? {} : { cache: "no-store" as const }),
    });
  } catch (error) {
    log(deps, `[trips] Shadow unreachable for ${what}: ${error instanceof Error ? error.name : "unknown error"}`);
    return null;
  }
}

/** How the answers every endpoint shares map to a problem. */
function problemFor(status: number, deps: ShadowCallDeps, what: string): ShadowProblem {
  switch (status) {
    case 429:
      log(deps, `[trips] Shadow's limit for this key was reached (${what}, 429)`);
      return "busy";
    case 503:
      return "not_configured";
    case 401:
    case 403:
      log(deps, `[trips] Shadow refused the inbound key (${what}, ${status}); check SHADOW_INQUIRY_KEY`);
      return "unavailable";
    default:
      log(deps, `[trips] Shadow answered ${status} (${what})`);
      return "unavailable";
  }
}

const body = (response: Response): Promise<unknown> => response.json().catch(() => null);

/** GET {SHADOW_API_URL}/api/public/trips */
export async function fetchCatalogue(deps: ShadowCallDeps): Promise<CatalogueResult> {
  const response = await call("/api/public/trips", { method: "GET" }, deps, "catalogue");
  if (!response) return { ok: false, error: "unavailable" };
  if (response.status === 200) {
    const catalogue = readCatalogue(await body(response), deps.testAllowed);
    if (catalogue) return { ok: true, catalogue };
    log(deps, "[trips] Shadow's catalogue did not match the contract");
    return { ok: false, error: "unavailable" };
  }
  return { ok: false, error: problemFor(response.status, deps, "catalogue") };
}

/** POST {SHADOW_API_URL}/api/public/trip-bookings */
export async function sendTripBooking(booking: ShadowTripBooking, deps: ShadowCallDeps): Promise<TripBookingResult> {
  const response = await call(
    "/api/public/trip-bookings",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(booking) },
    deps,
    "trip booking",
  );
  if (!response) return { ok: false, error: "unavailable" };

  if (response.status === 201 || response.status === 200) {
    const receipt = readReceipt(await body(response));
    if (receipt) return { ok: true, receipt, repeat: response.status === 200 };
    // Shadow may well have stored it: the guest keeps the same client_ref, so trying again is safe.
    log(deps, `[trips] Shadow answered ${response.status} with an unexpected body`);
    return { ok: false, error: "unavailable" };
  }
  switch (response.status) {
    case 409:
      return { ok: false, error: "conflict", conflict: readConflict(await body(response)) };
    case 400:
      log(deps, "[trips] Shadow rejected the trip booking (400)");
      return { ok: false, error: "invalid_request", issues: refusedTripIssues(await body(response)) };
    case 413:
      log(deps, "[trips] Shadow rejected the trip booking as too large (413)");
      return { ok: false, error: "invalid_request", issues: refusedTripIssues(null) };
    default:
      return { ok: false, error: problemFor(response.status, deps, "trip booking") };
  }
}

/** GET {SHADOW_API_URL}/api/public/trip-bookings/{id}: where a trip booking stands. */
export async function fetchTripReceipt(id: string, deps: ShadowCallDeps): Promise<TripStatusResult> {
  const response = await call(`/api/public/trip-bookings/${encodeURIComponent(id)}`, { method: "GET" }, deps, "trip status");
  if (!response) return { ok: false, error: "unavailable" };
  if (response.status === 200) {
    const receipt = readReceipt(await body(response));
    if (receipt) return { ok: true, receipt };
    log(deps, "[trips] Shadow's trip booking did not match the contract");
    return { ok: false, error: "unavailable" };
  }
  if (response.status === 404) return { ok: false, error: "not_found" };
  return { ok: false, error: problemFor(response.status, deps, "trip status") };
}
