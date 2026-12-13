import { openApiDocument } from "@/lib/agents/openapi";
import { onlineBookingConfigured } from "@/lib/booking/config";
import { siteUrl } from "@/lib/site";
import { tripsByCardConfigured } from "@/lib/trips/config";

// Built with the site: online booking and rides by card are read when the site is built.
export const dynamic = "force-static";

export function GET(): Response {
  return Response.json(openApiDocument(siteUrl, onlineBookingConfigured(), tripsByCardConfigured()), {
    headers: { "cache-control": "public, max-age=3600" },
  });
}
