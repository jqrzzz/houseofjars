import Link from "next/link";
import { ViewTransition } from "react";
import type { HouseNotes } from "@/components/book/BookingSteps";
import { DirectRequest } from "@/components/book/DirectRequest";
import { InquiryForm } from "@/components/book/InquiryForm";
import { OnlineBooking } from "@/components/book/OnlineBooking";
import { RealPhotos } from "@/components/book/RealPhotos";
import { WovenBand } from "@/components/brand/WovenBand";
import { ContactDetails } from "@/components/contact/ContactDetails";
import { Block, Prose } from "@/components/page/Block";
import { PageHeader } from "@/components/page/PageHeader";
import { PageJsonLd } from "@/components/PageJsonLd";
import { RatingStrip } from "@/components/RatingStrip";
import { Ledger } from "@/components/ui/Ledger";
import { Eyebrow } from "@/components/ui/Section";
import { ShareButton } from "@/components/ui/ShareButton";
import { addressLines, identity, mapsSearch, whatsappUrl } from "@/content/identity";
import { breakfast, policies, rules, times } from "@/content/stay";
import { lowerFirst } from "@/content/text";
import { onlineBookingConfigured } from "@/lib/booking/config";
import type { RailTimes } from "@/lib/booking/stay-rail";
import { pageMetadata } from "@/lib/metadata";
import { bookPage } from "@/lib/pages";
import { pages } from "@/lib/site";
import styles from "./book.module.css";

export const metadata = pageMetadata(bookPage());

const passport = rules.stay.find((rule) => rule.value.rule.startsWith("Bring your passport"));

/** The house's times for the stay's rail (lib/booking/stay-rail.ts), passed down so the forms' JavaScript carries no content files. */
const rail: RailTimes = { checkIn: times.checkIn.value, checkOut: times.checkOut.value, breakfast: breakfast.hours.value };

/** What the booking form says about arriving: the rail, and the confirmation's notes. */
const house: HouseNotes = {
  checkInFrom: times.checkIn.value,
  checkInUntil: times.checkInUntil.value,
  passport: passport ? `Bring your passport: ${lowerFirst(passport.value.why)}` : "",
  rail,
};

/**
 * /book: booking direct first, the booking sites last. With Shadow
 * Check-in's address and key set when the site is built, the page opens with
 * online booking and has the message form. Without them neither form could
 * send anything (both go through Shadow Check-in), so the guest's dates are
 * written out for them to send on WhatsApp or by email (DirectRequest).
 * Either way the booking sits on a paper ticket, the same as the booking
 * card's: following a link here from the card, the card's ticket glides into
 * it (the "booking-ticket" morph). Once dates are chosen, the stay's rail
 * appears on it: check-in, breakfast, check-out. Right after the booking comes
 * the full gallery of the house’s real photographs.
 */
export default function BookPage() {
  const online = onlineBookingConfigured();
  // The full gallery follows the booking form, linked from the three photos on the homepage.
  const photosBlock = (
    <Block id="photos" title="Real photos" aside="The house as it is. Open any photo to explore the pods, dorms, lockers and shared spaces.">
      <RealPhotos />
    </Block>
  );
  const rates = policies.directRates.value;
  const bookingNotes = (
    <Block id="before-you-arrive" title="Direct rates" aside="Per person, per night, with breakfast included.">
      <Ledger rows={[
        { term: "Card", value: `US$${rates.usd}`, note: "No card fee." },
        { term: "Cash in kip", value: rates.kip },
        { term: "Cash in baht", value: rates.baht, note: "We give change in kip at the daily bank rate." },
        { term: "Alipay", value: rates.alipay },
      ]} />
      <Prose>
        <p>
          Already booked? <Link href={pages.arrival.path} transitionTypes={["nav-forward"]}>Open your arrival guide</Link>{" "}
          for the address to show your driver, a photo of the entrance and what to do if you’re delayed.
        </p>
        <p>{policies.unpaidHold.value}</p>
        <p>
          <strong>Check-in {times.checkIn.value}–{times.checkInUntil.value}.</strong> Last check-in is at {times.checkInUntil.value}: there is
          no regular check-in after that. Already booked and delayed? Message reception before {times.checkInUntil.value} so JUU, our
          night guard, can let you in.
        </p>
        <p>
          <strong>Check-out {times.checkOutFrom.value}–{times.checkOut.value}.</strong> Return {policies.deposit.value.covers} for
          your {policies.deposit.value.amount} refund. {policies.earlyDeparture.value}
        </p>
      </Prose>
    </Block>
  );
  return (
    <>
      {online ? (
        <>
          <PageHeader
            eyebrow="Book"
            morph="book"
            title="Book a bed"
            lede={`${policies.directPriceShort.value} Choose your dates to see available pods.`}
          />
          <OnlineBooking house={house} />
          {bookingNotes}
          {photosBlock}
          <Block id="message" title="Send the team a message" aside="For dates, questions or anything you need before you arrive.">
            <InquiryForm labelledBy="message-title" />
          </Block>
        </>
      ) : (
        <>
          <header className={`container ${styles.directHeader}`}>
            <div>
              <Eyebrow morph="book">Book</Eyebrow>
              <ShareButton />
            </div>
            <h1>Book direct</h1>
            <p>US${rates.usd} per pod per night, breakfast included.</p>
          </header>
          {/* Every "message the team" link lands here: the guest's dates, written out for their own WhatsApp or mail app. */}
          <Block id="message" title="Send your dates">
            <ViewTransition name="booking-ticket" share="morph" default="none">
              {/* A booking form: Shadow's dock steps aside while it is at the bottom of the screen. */}
              <div className={styles.ticket} data-hides-launcher="">
                <WovenBand pattern="lozenge" />
                <DirectRequest
                  whatsapp={whatsappUrl()}
                  email={identity.contact.email.value}
                  rail={rail}
                  pricing={{ usd: rates.usd, deposit: policies.deposit.value.amount, cutoff: times.checkInUntil.value }}
                  className={styles.request}
                />
              </div>
            </ViewTransition>
          </Block>
          {bookingNotes}
          {photosBlock}
        </>
      )}

      <Block id="contact" title={online ? "Contact the team" : "Or call, or write"} tone="cream">
        <ContactDetails />
        <Prose>
          <p className={styles.addressLabel}>Address</p>
          <address className={styles.address}>
            {addressLines().map((line) => (
              <span key={line}>{line}</span>
            ))}
          </address>
          <p><a href={mapsSearch} target="_blank" rel="noopener noreferrer">
            Find House of Jars on Google Maps<span className="visually-hidden"> (opens in a new tab)</span>
          </a></p>
        </Prose>
      </Block>

      {/* The booking sites come after the house's own ways to book. */}
      <Block id="online" title="Also on Booking.com and Agoda" aside="Live prices, free beds and guest reviews. Both open in a new tab.">
        <RatingStrip bookable />
      </Block>
      <PageJsonLd path={pages.book.path} />
    </>
  );
}
