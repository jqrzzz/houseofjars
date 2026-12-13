import Link from "next/link";
import { BookingCard } from "@/components/BookingCard";
import { PaperTrain } from "@/components/art/PaperTrain";
import { ReadNext } from "@/components/guide/ReadNext";
import { Block, Prose } from "@/components/page/Block";
import { PageHeader } from "@/components/page/PageHeader";
import { PageJsonLd } from "@/components/PageJsonLd";
import { TripCard } from "@/components/trips/TripCard";
import { TripRequest } from "@/components/trips/TripRequest";
import { identity, whatsappUrl } from "@/content/identity";
import { services } from "@/content/stay";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";
import { tripsByCardConfigured } from "@/lib/trips/config";

export const metadata = pageMetadata(pages.trips);

/** Links deeper into the site play the forward page transition. */
const FORWARD = ["nav-forward"];

/**
 * /trips: the team books trains, buses and tours for guests. The guest
 * writes the trip once and sends it on WhatsApp or by email; the team
 * replies with the times and the price. The guides show the way for anyone
 * who would rather do it themselves. In a build with Shadow Check-in's
 * address and key, a quieter second way follows the message form: booking a
 * seat by card (components/trips/TripBooking.tsx), which appears only while
 * Shadow says the house sells trips by card. Without it the page is unchanged.
 */
export default function TripsPage() {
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

      <Block id="ask" title="Ask the team to book" aside="Nothing to pay here: the team replies first.">
        <TripRequest whatsapp={whatsappUrl()} email={identity.contact.email.value} />
      </Block>

      {tripsByCardConfigured() ? <TripCard /> : null}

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
      <PageJsonLd path={pages.trips.path} />
    </>
  );
}
