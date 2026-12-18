"use client";

import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useId, useState, useSyncExternalStore } from "react";
import { DIRECT_GUESTS, DIRECT_NIGHTS, directLinks, directStayFromLink, directSummary, type DirectContact, type DirectPricing, type DirectStay } from "@/lib/booking/direct";
import { stayRailForNights, type RailTimes } from "@/lib/booking/stay-rail";
import { addDays, houseToday, isIsoDate } from "@/lib/dates";
import buttons from "../ui/button.module.css";
import { MailIcon, WhatsAppIcon } from "../ui/icons";
import styles from "./DirectRequest.module.css";
import { MiniRail } from "./MiniRail";
import { stayToSend } from "./stay-to-send";

const subscribeNothing = () => () => {};
const nightOptions = Array.from({ length: DIRECT_NIGHTS }, (_, index) => index + 1);
const guestOptions = Array.from({ length: DIRECT_GUESTS }, (_, index) => index + 1);
const Preferences = lazy(() => import("./DirectRequestPreferences"));
// Match the calendar dates used in the outgoing request even west of UTC.
const calendar = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

interface DirectRequestProps extends DirectContact {
  className?: string;
  pricing: DirectPricing;
  /** The house's times (content/stay): with them, the stay's rail appears once a date is chosen (/book). */
  rail?: RailTimes;
}

/**
 * Booking direct before the site takes bookings online: the guest chooses
 * check-in, nights and guests, and the two buttons open their own WhatsApp
 * or mail app with the request written out (lib/booking/direct.ts). They are
 * ordinary links, so they work without JavaScript too, just without the
 * dates. A /book link fills the stay in (an assistant's, the booking card's,
 * or one followed inside the site without a reload). The team replies there;
 * nothing is sent or booked by the site. On /book, once a date is chosen,
 * the stay's rail (check-in, breakfast, check-out) follows the buttons.
 * A day already gone stays out of the request, and the form says so.
 */
export function DirectRequest(props: DirectRequestProps) {
  // The page is static: the link's query string is read only in the browser.
  const inBrowser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return inBrowser ? <LinkedRequest {...props} /> : <Request {...props} search="" />;
}

/** In the browser: the stay the page's link asks for. A new link starts the form afresh from its stay. */
function LinkedRequest(props: DirectRequestProps) {
  const search = useSearchParams().toString();
  return <Request key={search} {...props} search={search} />;
}

function Request({ whatsapp, email, pricing, className, rail, search }: DirectRequestProps & { search: string }) {
  const id = useId();
  const [opened, setOpened] = useState(false);
  // The guest's own choices go on top of the link's.
  const [chosen, setChosen] = useState<Partial<DirectStay>>({});
  const stay: DirectStay = { ...directStayFromLink(search), ...chosen };
  const choose = (change: Partial<DirectStay>) => setChosen((previous) => ({ ...previous, ...change }));
  // Dates in the past make no sense: the floor, once the browser knows today's date at the house.
  const floor = useSyncExternalStore(subscribeNothing, houseToday, () => undefined);
  // What goes in the message: a day already gone is left out, and the warning says which day to choose from.
  const { stay: sent, warning } = stayToSend(stay, floor);
  const links = directLinks(sent, { whatsapp, email });
  const summary = directSummary(sent, pricing);
  const dates = sent.checkIn
    ? calendar.formatRange(new Date(sent.checkIn), new Date(addDays(sent.checkIn, sent.nights)))
    : null;
  const shown = rail ? stayRailForNights(sent.checkIn, sent.nights, rail, { today: floor }) : null;

  return (
    <div className={[styles.request, className].filter(Boolean).join(" ")}>
      {/* The fields are the form's cue: Shadow's dock steps aside once they come up into the screen. */}
      <div className={styles.fields} role="group" aria-label="Your stay" data-launcher-cue="">
        <label className={`${styles.field} ${styles.date}`} htmlFor={`${id}-check-in`}>
          <span>Check-in</span>
          <input
            id={`${id}-check-in`}
            type="date"
            min={floor}
            value={stay.checkIn ?? ""}
            aria-invalid={warning ? true : undefined}
            aria-describedby={warning ? `${id}-past` : undefined}
            onChange={(event) => choose({ checkIn: isIsoDate(event.target.value) ? event.target.value : null })}
          />
        </label>
        {/* Always there, so it is read out as it changes; on screen under the date while it has something to say. */}
        <p id={`${id}-past`} className={warning ? styles.warning : "visually-hidden"} aria-live="polite">
          {warning}
        </p>
        <label className={styles.field} htmlFor={`${id}-nights`}>
          <span>Nights</span>
          <select id={`${id}-nights`} value={stay.nights} onChange={(event) => choose({ nights: Number(event.target.value) })}>
            {nightOptions.map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </label>
        <label className={styles.field} htmlFor={`${id}-guests`}>
          <span>Guests</span>
          <select id={`${id}-guests`} value={stay.guests} onChange={(event) => choose({ guests: Number(event.target.value) })}>
            {guestOptions.map((count) => (
              <option key={count}>{count}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.summary} aria-live="polite" aria-atomic="true">
        <p className={styles.total}>
          <strong>Estimated US${summary.total} by card</strong>
          {dates && <span>{dates}</span>}
        </p>
        <p>{summary.stay} · Breakfast included</p>
        <p>Separate refundable deposit of {pricing.deposit} per guest for a towel and padlock.</p>
      </div>
      <details className={styles.preferences} onToggle={() => setOpened(true)}>
        <summary>Arrival time &amp; pod preferences (optional)</summary>
        {opened ? (
          <Suspense fallback="Loading…">
            <Preferences cutoff={pricing.cutoff} onChange={(requests) => choose({ requests })} />
          </Suspense>
        ) : <noscript>Add your arrival time and requests in your message.</noscript>}
      </details>
      <div className={styles.actions}>
        <a href={links.whatsapp} data-booking-action="whatsapp" target="_blank" rel="noopener noreferrer" className={`${buttons.button} ${buttons.primary}`}>
          <WhatsAppIcon />
          Ask about availability on WhatsApp
          <span className="visually-hidden"> (opens WhatsApp in a new tab)</span>
        </a>
        <a href={links.email} data-booking-action="email" className={`${buttons.button} ${buttons.secondary}`}>
          <MailIcon />
          Send by email
        </a>
      </div>
      <p className={styles.note}>Send the request in your app. Your bed is booked once reception confirms.</p>
      {shown ? <MiniRail rail={shown} /> : null}
    </div>
  );
}
