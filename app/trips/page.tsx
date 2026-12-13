import Link from "next/link";
import { BookingCard } from "@/components/BookingCard";
import { PaperTrain } from "@/components/art/PaperTrain";
import { ReadNext } from "@/components/guide/ReadNext";
import { Block, Prose } from "@/components/page/Block";
import { PageHeader } from "@/components/page/PageHeader";
import { PageJsonLd } from "@/components/PageJsonLd";
import { RideMenu } from "@/components/trips/RideMenu";
import { TripCard } from "@/components/trips/TripCard";
import { TripRequest } from "@/components/trips/TripRequest";
import { TripsLive } from "@/components/trips/TripsLive";
import { identity, whatsappUrl } from "@/content/identity";
import { services } from "@/content/stay";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";
import { tripsByCardConfigured } from "@/lib/trips/config";
import { publishedTrips } from "@/lib/trips/published";

export const metadata = pageMetadata(pages.trips);

/**
 * The page is built ahead of time, and built again every ten minutes
 * (PUBLISHED_TRIPS_SECONDS in lib/trips/published.ts; Next.js reads the
 * number from this file, so it is written out), so the rides and prices in
 * its HTML follow Shadow Check-in. Without Shadow in the build nothing is
 * looked up and the page never changes.
 */
export const revalidate = 600;

/** Links deeper into the site play the forward page transition. */
const FORWARD = ["nav-forward"];

/**
 * /trips: the team books trains, buses and tours for guests. The guest
 * writes the trip once and sends it on WhatsApp or by email; the team
 * replies with the times and the price. The guides show the way for anyone
 * who would rather do it themselves. In a build with Shadow Check-in's
 * address and key, and while Shadow says the house sells trips by card, two
 * things join the page: the rides menu above the message form, every ride
 * with its cash price and its card price (components/trips/RideMenu.tsx), and
 * below the form a quieter second way, booking a seat by card
 * (components/trips/TripBooking.tsx). Without them the page is unchanged.
 */
export default async function TripsPage() {
  const byCard = tripsByCardConfigured();
  const published = byCard ? await publishedTrips() : null;
  const ask = (
    <Block id="ask" title="Ask the team to book" aside="Nothing to pay here: the team replies first.">
      <TripRequest whatsapp={whatsappUrl()} email={identity.contact.email.value} />
    </Block>
  );
  return (
    <>
      <PageHeader
        eyebrow="Trips"
        morph="trips"
        title="Trains, buses and tours, booked for you"
        lede={`${services.bookingHelp.value}. Tell them where and when, and they reply with the times and the price.`}
        art={<PaperTrain arrive />}
        artShape="band"
      />

      {byCard ? (
        <TripsLive published={published}>
          <RideMenu />
          {ask}
          <TripCard />
        </TripsLive>
      ) : (
        ask
      )}

      <Block id="yourself" title="Rather do it yourself?" tone="cream">
        <Prose>
          <p>
            The guides show how, step by step, and say where every fact comes from:{" "}
            <Link href="/guides/laos-china-railway-tickets" transitionTypes={FORWARD}>
              train tickets
            </Link>,{" "}
            <Link href="/guides/getting-around-vientiane" transitionTypes={FORWARD}>
              buses and getting around
            </Link>,{" "}
            <Link href="/guides/vientiane-to-thailand" transitionTypes={FORWARD}>
              crossing to Thailand
            </Link> and{" "}
            <Link href="/guides/one-day-in-vientiane" transitionTypes={FORWARD}>
              a day in Vientiane
            </Link>.
          </p>
        </Prose>
      </Block>

      <ReadNext paths={["/guides/laos-china-railway-tickets", "/guides/getting-around-vientiane", "/guides/vientiane-to-thailand"]} />
      <BookingCard />
      <PageJsonLd path={pages.trips.path} trips={published} />
    </>
  );
}
