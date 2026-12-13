import { readShadowConfig } from "@/lib/inquiry/submit";
import { siteUrl } from "@/lib/site";
import { sharedCatalogueCache } from "@/lib/trips/cache";
import { testPaymentsAllowed } from "@/lib/trips/config";
import { createTripBookingHandler } from "@/lib/trips/handler";
import { sharedCatalogueLimiters, sharedTripBookingGate } from "@/lib/trips/limits";

export const runtime = "nodejs";

export const POST = createTripBookingHandler({
  config: () => readShadowConfig(),
  testAllowed: () => testPaymentsAllowed(),
  cache: sharedCatalogueCache(),
  limiters: sharedCatalogueLimiters(),
  gate: sharedTripBookingGate(),
  siteUrl,
});
