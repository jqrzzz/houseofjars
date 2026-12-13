import { cache } from "react";
import { readShadowConfig } from "../inquiry/submit";
import { testPaymentsAllowed, tripsByCardConfigured } from "./config";
import { fetchCatalogue } from "./shadow";
import type { OpenCatalogue } from "./types";

/*
 * The rides as the website publishes them ahead of time: in the HTML of
 * /trips (the menu a search engine and an assistant read without running any
 * script), in its structured data, and in /llms.txt and /llms-full.txt. Those
 * are built when the site is built and built again on a timer
 * (`export const revalidate = 600` in each: the number has to be written out
 * there, Next.js reads it from the file), so a new price or departure in
 * Shadow Check-in shows within about ten minutes. The card form itself never
 * relies on this: it asks Shadow again for every visitor, and Shadow is the
 * judge of the price when a booking is sent.
 */

/** How long a page or file built from the rides is reused before it is built again, in seconds. */
export const PUBLISHED_TRIPS_SECONDS = 600;

/**
 * The rides the house sells by card right now, or null: no Shadow Check-in in
 * this build, trips not sold by card, a test catalogue where test payments
 * aren't allowed, or Shadow not reachable just now. With null the page is as
 * it always was. It never throws, so a build never fails for it, and asks
 * Shadow once however many parts of one page call it.
 */
export const publishedTrips = cache(async (): Promise<OpenCatalogue | null> => {
  if (!tripsByCardConfigured()) return null;
  const config = readShadowConfig();
  if (!config) return null;
  const result = await fetchCatalogue({ config, testAllowed: testPaymentsAllowed(), timed: true });
  return result.ok && result.catalogue.online && result.catalogue.routes.length > 0 ? result.catalogue : null;
});
