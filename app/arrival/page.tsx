import Link from "next/link";
import { WovenBand } from "@/components/brand/WovenBand";
import { CopyButton } from "@/components/contact/CopyButton";
import { PageJsonLd } from "@/components/PageJsonLd";
import { PhotoFrame } from "@/components/PhotoFrame";
import buttons from "@/components/ui/button.module.css";
import { HouseIcon } from "@/components/ui/HouseIcon";
import { WhatsAppIcon } from "@/components/ui/icons";
import { Eyebrow } from "@/components/ui/Section";
import { ShareButton } from "@/components/ui/ShareButton";
import { airportTransport, location } from "@/content/area";
import { stationArrival } from "@/content/faq";
import { addressLines, formatAddress, identity, mapsSearch, whatsappUrl } from "@/content/identity";
import { photos } from "@/content/photos";
import { breakfast, policies, services, staff, times } from "@/content/stay";
import { lowerFirst } from "@/content/text";
import { pageMetadata } from "@/lib/metadata";
import { pages } from "@/lib/site";
import { DriverView } from "./DriverView";
import styles from "./arrival.module.css";

export const metadata = pageMetadata(pages.arrival);

const { entrance } = photos;
const { phone } = identity.contact;
const airport = location.nearby.airport.value;
const rides = airportTransport.value;
const door = times.frontDoorLocked.value;
const deposit = policies.deposit.value;
const rates = policies.directRates.value;

// “Please take me to House of Jars.” Keep the name in the same script as the listing.
const request = "ກະລຸນາພາຂ້ອຍໄປ";
const please = "ແດ່";
const driverText = [`${request} ${identity.name.value} ${please}`, formatAddress(), phone.value.display].join("\n");

function Destination() {
  return (
    <>
      <p lang="lo" className={styles.lao}>
        {request} <strong lang="en">{identity.name.value}</strong> {please}
      </p>
      <address className={styles.address}>
        {addressLines().map((line) => <span key={line}>{line}</span>)}
        <a href={`tel:${phone.value.e164}`}>{phone.value.display}</a>
      </address>
    </>
  );
}

function MapsLink() {
  return (
    <a href={mapsSearch} target="_blank" rel="noopener noreferrer" className={`${buttons.button} ${buttons.secondary}`}>
      <HouseIcon name="location" />
      Google Maps<span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export default function ArrivalPage() {
  const copy = <CopyButton value={driverText} what="address and driver message" />;
  const landmark = (
    <PhotoFrame
      real
      mat={false}
      preload
      photo={entrance}
      drawing={entrance.drawing}
      aspect={entrance.size.join(" / ")}
      sizes="(min-width: 64rem) 28rem, (min-width: 48rem) 44vw, 90vw"
      caption="Look for the wooden sign above our entrance."
    />
  );
  return (
    <article className={`container ${styles.guide}`}>
      <header className={styles.header}>
        <div className={styles.row}>
          <Eyebrow>{pages.arrival.nav}</Eyebrow>
          <ShareButton label="Share guide" />
        </div>
        <h1>Arriving at {identity.name.value}</h1>
        <p>Check-in {times.checkIn.value}–{times.checkInUntil.value} · Last check-in {times.checkInUntil.value} · Vientiane time</p>
        <nav aria-label="Arrival help" className={styles.shortcuts}>
          <a href="#late">Running late?</a>
          <a href="#transport">Getting here</a>
          <a href="#check-in">Check-in</a>
        </nav>
      </header>

      <section id="driver" aria-label="Address and entrance" className={styles.ticket}>
        <WovenBand pattern="lozenge" />
        <div className={styles.inside}>
          <div className={styles.destination}>
            <div className={styles.row}>
              <DriverView>
                <div className={styles.destination}>
                  <Destination />
                  <div className={styles.actions}>
                    <MapsLink />
                    {copy}
                  </div>
                </div>
                {landmark}
              </DriverView>
              {copy}
            </div>
            <Destination />
            <div className={styles.actions} data-hides-launcher="">
              <MapsLink />
              <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className={`${buttons.button} ${buttons.secondary}`}>
                <WhatsAppIcon />
                WhatsApp<span className="visually-hidden"> the hostel (opens in a new tab)</span>
              </a>
            </div>
          </div>
          {landmark}
        </div>
      </section>

      <div className={styles.journey}>
        <section id="transport">
          <h2><HouseIcon name="location" /> Getting here</h2>
          <h3>From {airport.place}</h3>
          <p>{airport.distance}. {rides.arrival} Try {rides.apps}.</p>
          <p>{rides.fare} Check the fare in the app before you book.</p>
          <h3>From the Laos–China Railway station</h3>
          <p>{stationArrival}</p>
        </section>
        <section id="late">
          <h2><HouseIcon name="front-door" /> Running late?</h2>
          <p>{policies.unpaidHold.value}</p>
          <p><strong>{staff.hours.value.summary}.</strong> {staff.hours.value.late}</p>
          <p>
            <strong>Front door locked {door.from}–{door.until}.</strong> Knock on the glass door and the night guard will let you in.
          </p>
          {times.quietHours && <p>Quiet hours {times.quietHours.value}. Please keep your voice down.</p>}
          <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className={`${buttons.button} ${buttons.secondary} ${styles.lateContact}`} data-hides-launcher="">
            <WhatsAppIcon />
            Tell reception you’re delayed<span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </section>
        <section id="check-in">
          <h2><HouseIcon name="check-in" /> At the front desk</h2>
          <p>
            <strong>Bring your passport.</strong> You can check in early {lowerFirst(times.earlyCheckIn.value)}.
            {" "}{services.luggage.value}
          </p>
          <p>
            <strong>Refundable deposit of {deposit.amount}</strong> per person for {deposit.covers}. Return both at check-out
            to get your deposit back.
          </p>
          <h3>Direct rates per person, per night</h3>
          <p>
            US${rates.usd} by card with no fee, {rates.kip} or {rates.baht} in cash, or {rates.alipay} by Alipay.
            We give change for baht in kip at the daily bank rate.
          </p>
          <Link href={pages.rules.path}>Read the house rules</Link>
        </section>
        <section id="departure">
          <h2><HouseIcon name="breakfast" /> In the morning</h2>
          <p><strong>Breakfast {breakfast.hours.value}.</strong> It’s included in your stay and served in the café downstairs.</p>
          <p>
            <strong>Check-out {times.checkOutFrom.value}–{times.checkOut.value}.</strong> {policies.earlyDeparture.value}{" "}
            If your stay is paid in full and you didn’t leave a deposit, you can leave early at any time.
          </p>
          <p>{rides.departure}</p>
          <Link href={pages.menu.path}>See the breakfast menu</Link>
        </section>
      </div>
      <PageJsonLd path={pages.arrival.path} />
    </article>
  );
}
