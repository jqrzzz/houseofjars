import { processSingleton } from "../gate";
import type { CatalogueResult } from "./shadow";

/** How long Shadow's catalogue is reused (the contract: the website caches it for 60 seconds). */
export const CATALOGUE_TTL_MS = 60_000;

export interface CatalogueCache {
  /** The catalogue (or the lookup still under way) while fresh, else null. */
  get(): Promise<CatalogueResult> | null;
  /** Keeps a lookup for CATALOGUE_TTL_MS; a failure worth asking again about is dropped once it arrives. */
  put(result: Promise<CatalogueResult>): void;
  /** Forgets the catalogue: a booking just found a new price, new terms or a departure gone. */
  invalidate(): void;
}

/**
 * One catalogue per server instance, in memory. Every lookup under way is
 * shared, so a busy page asks Shadow at most once a minute. The catalogue and
 * "not sold online" are kept; a failure (busy, unreachable) is asked about
 * again straight away.
 */
export function createCatalogueCache(now: () => number = Date.now): CatalogueCache {
  let entry: { readonly expires: number; readonly result: Promise<CatalogueResult> } | null = null;
  return {
    get() {
      if (!entry) return null;
      if (entry.expires <= now()) {
        entry = null;
        return null;
      }
      return entry.result;
    },
    put(result) {
      const kept = { expires: now() + CATALOGUE_TTL_MS, result };
      entry = kept;
      void result.then((answer) => {
        const keep = answer.ok || answer.error === "not_configured";
        if (!keep && entry === kept) entry = null;
      });
    },
    invalidate() {
      entry = null;
    },
  };
}

/** The one catalogue cache in this server process, shared by /api/trips and /api/trips/booking. */
export function sharedCatalogueCache(): CatalogueCache {
  return processSingleton("houseofjars.trips-catalogue-cache", () => createCatalogueCache());
}
