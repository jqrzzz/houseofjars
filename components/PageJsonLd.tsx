import { findPage } from "@/lib/pages";
import { pageJsonLd } from "@/lib/structured-data";
import type { OpenCatalogue } from "@/lib/trips/types";
import { JsonLd } from "./JsonLd";

/**
 * The page's structured data for search engines and assistants
 * (lib/structured-data.ts). On /trips, `trips` adds the rides the house sells
 * by card right now, with both prices (lib/trips/published.ts).
 */
export function PageJsonLd({ path, trips }: { path: string; trips?: OpenCatalogue | null }) {
  return <JsonLd data={pageJsonLd(findPage(path), { trips: trips ?? null })} />;
}
