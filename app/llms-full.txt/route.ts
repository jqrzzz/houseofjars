import { onlineBookingConfigured } from "@/lib/booking/config";
import { buildLlmsFullTxt } from "@/lib/llms";
import { siteUrl } from "@/lib/site";
import { publishedTrips } from "@/lib/trips/published";

export const dynamic = "force-static";
// Built again about every ten minutes, so the rides and their prices follow Shadow Check-in
// (PUBLISHED_TRIPS_SECONDS in lib/trips/published.ts; Next.js reads the number from this file, so it is written out).
export const revalidate = 600;

export async function GET() {
  const trips = await publishedTrips();
  return new Response(buildLlmsFullTxt(siteUrl, { onlineBooking: onlineBookingConfigured(), trips }), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
