import type { Metadata } from "next";
import { TripReceiptView } from "@/components/trips/TripReceipt";
import styles from "@/components/trips/TripReceipt.module.css";

/*
 * /trips/booking?trip=<id>: where the payment company's page sends a guest
 * back after a card booking of a trip (docs/TRIPS_API.md). It is not one of
 * the site's pages (lib/pages.ts): not in the sitemap, llms.txt or the share
 * images, kept out of search results, with no structured data. The receipt it
 * shows carries no personal data.
 */
export const metadata: Metadata = {
  title: { absolute: "Your trip booking · House of Jars" },
  description: "Where your card booking of a trip stands.",
  robots: { index: false, follow: false },
};

export default function TripBookingPage() {
  return (
    <section className={styles.page} aria-labelledby="trip-booking-title">
      <div className="container">
        <div className={styles.inner}>
          <p className={styles.eyebrow}>Trips</p>
          <h1 id="trip-booking-title" className={styles.title}>
            Your trip booking
          </h1>
          <TripReceiptView />
        </div>
      </div>
    </section>
  );
}
