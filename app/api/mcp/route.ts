import { createMcpHandler, methodNotAllowed } from "@/lib/agents/mcp";
import { sharedAvailabilityCache } from "@/lib/booking/cache";
import { onlineBookingConfigured } from "@/lib/booking/config";
import { sharedLookupLimiters } from "@/lib/booking/limits";
import { readShadowConfig } from "@/lib/inquiry/submit";
import { createRateLimiter } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { sharedCatalogueCache } from "@/lib/trips/cache";
import { testPaymentsAllowed, tripsByCardConfigured } from "@/lib/trips/config";
import { sharedCatalogueLimiters } from "@/lib/trips/limits";

export const runtime = "nodejs";

// Sixty messages in a burst, then one a second, per client. Lookups of free beds also count against /book's own limits.
const limiter = createRateLimiter({ capacity: 60, refillMs: 1_000 });

export const POST = createMcpHandler({
  siteUrl,
  onlineBooking: () => onlineBookingConfigured(),
  availability: { config: () => readShadowConfig(), cache: sharedAvailabilityCache(), limiters: sharedLookupLimiters() },
  limiter,
  // The rides: the same one-minute catalogue and per-instance allowance as GET /api/trips and the card form.
  tripsByCard: () => tripsByCardConfigured(),
  trips: {
    config: () => readShadowConfig(),
    lookup: { cache: sharedCatalogueCache(), limiters: sharedCatalogueLimiters(), testAllowed: () => testPaymentsAllowed() },
  },
});

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
