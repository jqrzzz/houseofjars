import { BookingCard } from "@/components/BookingCard";
import { Drawing } from "@/components/art/Drawing";
import { WovenBand } from "@/components/brand/WovenBand";
import { Hero } from "@/components/home/Hero";
import { HousePhotos } from "@/components/home/HousePhotos";
import { HouseTheatre } from "@/components/home/HouseTheatre";
import { Neighbourhood } from "@/components/home/Neighbourhood";
import { RoomNiches } from "@/components/home/RoomNiches";
import { ShadowScrim } from "@/components/home/ShadowScrim";
import { Standards } from "@/components/home/Standards";
import { Team } from "@/components/home/Team";
import { Testimonials } from "@/components/home/Testimonials";
import { PageJsonLd } from "@/components/PageJsonLd";
import { RatingStrip } from "@/components/RatingStrip";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";
import styles from "./home.module.css";

export const metadata = pageMetadata(pages.home);

export default function HomePage() {
  return (
    <>
      <Hero />
      <WovenBand pattern="diamond" weave />
      <HousePhotos />
      <section aria-label="Booking and review sites" id="ratings-title" className={`container ${styles.sites}`}>
        <RatingStrip />
      </section>
      <Testimonials />
      <Standards />
      {/* Native disclosure keeps the full illustrated walk and deep links available without scripting. */}
      <details className={styles.house}>
        <summary className="container">
          <span className={styles.preview}><Drawing name="house" /></span>
          <span>
            <strong>Explore the house</strong>
            <span>Take an illustrated walk from the front desk to your pod.</span>
          </span>
        </summary>
        <HouseTheatre />
        <RoomNiches />
        <Team />
      </details>
      <Neighbourhood />
      <ShadowScrim />
      <BookingCard />
      <PageJsonLd path={pages.home.path} />
    </>
  );
}
