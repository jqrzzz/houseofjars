import { readShadowConfig } from "@/lib/inquiry/submit";
import { siteUrl } from "@/lib/site";
import { sharedCatalogueCache } from "@/lib/trips/cache";
import { testPaymentsAllowed } from "@/lib/trips/config";
import { createTripBookingHandler } from "@/lib/trips/handler";
import { sharedCatalogueLimiters, sharedTripBookingGate } from "@/lib/trips/limits";

export const runtime = "nodejs";
// A booking waits up to 20 seconds for Shadow, which opens the payment company's page before it answers.
export const maxDuration = 30;

export const POST = createTripBookingHandler({
  config: () => readShadowConfig(),
  testAllowed: () => testPaymentsAllowed(),
  cache: sharedCatalogueCache(),
  limiters: sharedCatalogueLimiters(),
  gate: sharedTripBookingGate(),
  siteUrl,
});
