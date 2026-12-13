import { readShadowConfig } from "@/lib/inquiry/submit";
import { siteUrl } from "@/lib/site";
import { sharedCatalogueCache } from "@/lib/trips/cache";
import { testPaymentsAllowed } from "@/lib/trips/config";
import { createCatalogueHandler } from "@/lib/trips/handler";
import { sharedCatalogueLimiters } from "@/lib/trips/limits";

export const runtime = "nodejs";

export const GET = createCatalogueHandler({
  config: () => readShadowConfig(),
  testAllowed: () => testPaymentsAllowed(),
  cache: sharedCatalogueCache(),
  limiters: sharedCatalogueLimiters(),
  siteUrl,
});
