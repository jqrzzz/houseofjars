import { readShadowConfig } from "@/lib/inquiry/submit";
import { siteUrl } from "@/lib/site";
import { testPaymentsAllowed } from "@/lib/trips/config";
import { createTripStatusHandler } from "@/lib/trips/handler";
import { sharedTripStatusLimiter } from "@/lib/trips/limits";

export const runtime = "nodejs";

const handle = createTripStatusHandler({
  config: () => readShadowConfig(),
  testAllowed: () => testPaymentsAllowed(),
  limiter: sharedTripStatusLimiter(),
  siteUrl,
});

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(request, (await params).id);
}
