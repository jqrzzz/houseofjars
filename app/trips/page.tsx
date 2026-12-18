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
 * /trips: guests can ask reception about travel options by WhatsApp or email.
 * Messages never reserve seats. In a build with Shadow Check-in's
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
    <Block id="ask" title="Ask for times and prices" aside="Tell us where and when you’d like to go.">
      <TripRequest whatsapp={whatsappUrl()} email={identity.contact.email.value} />
    </Block>
  );
  return (
    <>
      <PageHeader
        eyebrow="Trips"
        morph="trips"
        title="Plan your next trip"
        lede={`${services.bookingHelp.value}. Buy bus and minivan tickets at reception. We can’t hold seats in advance.`}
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

      <Block id="yourself" title="Travel guides" tone="cream">
        <Prose>
          <p>
            Our step-by-step guides cover{" "}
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
