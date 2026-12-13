"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { formatDay, formatHouseTime } from "@/lib/dates";
import { arrivesText, fetchTripReceipt, formatUsd, routeName, tripLinkTo } from "@/lib/trips/flow";
import type { TripReceipt, TripStatus } from "@/lib/trips/types";
import { CopyButton } from "../contact/CopyButton";
import buttons from "../ui/button.module.css";
import styles from "./TripReceipt.module.css";

const subscribeNothing = () => () => {};

/** How often to ask Shadow again: every 3 seconds while the payment is being finished, every minute while the team checks. */
const PENDING_POLL_MS = 3_000;
const PENDING_SLOW_POLL_MS = 15_000;
const HELD_POLL_MS = 60_000;

type View =
  | { readonly state: "loading" }
  | { readonly state: "lost" }
  | { readonly state: "trouble" }
  /** `at`: when Shadow said so (this device's clock), to tell whether the payment page is still open. */
  | { readonly state: "shown"; readonly receipt: TripReceipt; readonly at: number };

/**
 * The page the payment company sends the guest back to (?trip=<id>): where
 * the card booking stands, asked of Shadow Check-in through the website
 * (GET /api/trips/booking/{id}), and asked again while it can still change.
 */
export function TripReceiptView() {
  const inBrowser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return inBrowser ? (
    <Linked />
  ) : (
    <div className={styles.body}>
      <p className={styles.status}>Checking your booking…</p>
      <noscript>
        <p>This page needs JavaScript to show your booking. Your ticket and receipt come by email once the team confirms your seat.</p>
      </noscript>
    </div>
  );
}

function Linked() {
  const id = useSearchParams().get("trip") ?? "";
  return <Receipt key={id} id={id} />;
}

function Receipt({ id }: { id: string }) {
  const [view, setView] = useState<View>(id ? { state: "loading" } : { state: "lost" });
  const [tries, setTries] = useState(0);
  const [announce, setAnnounce] = useState("");
  const seen = useRef<TripStatus | null>(null);
  const status = view.state === "shown" ? view.receipt.status : null;

  // Ask now; then again while the booking can still change: every 3 seconds while pending (every 15 once its
  // payment page has run out), every minute while held. Anything else is final.
  useEffect(() => {
    if (!id) return;
    const receipt = view.state === "shown" ? view.receipt : null;
    if (receipt && receipt.status !== "pending" && receipt.status !== "held") return;
    const expires = receipt?.payment ? Date.parse(receipt.payment.expires_at) : NaN;
    const delay =
      tries === 0
        ? 0
        : receipt?.status === "held"
          ? HELD_POLL_MS
          : receipt?.status === "pending" && expires + 120_000 < Date.now()
            ? PENDING_SLOW_POLL_MS
            : view.state === "trouble"
              ? PENDING_SLOW_POLL_MS
              : PENDING_POLL_MS;
    const timer = window.setTimeout(() => {
      void fetchTripReceipt(id).then((outcome) => {
        if (outcome.ok) {
          setView({ state: "shown", receipt: outcome.receipt, at: Date.now() });
          if (seen.current && seen.current !== outcome.receipt.status) setAnnounce(STATUS_TITLES[outcome.receipt.status]);
          seen.current = outcome.receipt.status;
        } else if (outcome.problem === "not_found") {
          setView({ state: "lost" });
        } else {
          setView((current) => (current.state === "shown" ? current : { state: "trouble" }));
        }
        setTries((count) => count + 1);
      });
    }, delay);
    return () => window.clearTimeout(timer);
    // Asked again after each answer (tries), and whenever the status changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tries, status]);

  if (view.state === "lost") return <NotFound />;
  if (view.state === "loading") {
    return (
      <div className={styles.body}>
        <p className={styles.status} role="status">
          Checking your booking…
        </p>
      </div>
    );
  }
  if (view.state === "trouble") {
    return (
      <div className={styles.body}>
        <h2 className={styles.status}>We couldn’t check your booking just now</h2>
        <p role="status">This page tries again by itself. Your ticket and receipt come by email once the team confirms your seat.</p>
        <p>
          <Link href="/trips#ask">Message the house</Link>
        </p>
      </div>
    );
  }

  const { receipt, at } = view;
  return (
    <div className={styles.body}>
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
      {receipt.test ? <p className={styles.test}>Test: no money moves</p> : null}
      <h2 className={styles.status}>{STATUS_TITLES[receipt.status]}</h2>
      <StatusText receipt={receipt} at={at} />
      <Ticket receipt={receipt} />
      <Actions receipt={receipt} />
    </div>
  );
}

const STATUS_TITLES: Record<TripStatus, string> = {
  pending: "Finishing your payment…",
  held: "Your card is held, not charged",
  confirmed: "Your seat is confirmed",
  declined: "We couldn’t get your seat",
  expired: "The payment page ran out of time",
  lapsed: "We’re sorry: the team didn’t answer in time",
  refunded: "Your money has been given back",
};

const DECLINE_TEXT = {
  full: "The bus is full on that day.",
  not_running: "That departure isn’t running on that day.",
  other: "The team couldn’t get a seat on that departure.",
} as const;

function StatusText({ receipt, at }: { receipt: TripReceipt; at: number }) {
  const money = receipt.money;
  switch (receipt.status) {
    case "pending": {
      const open = receipt.payment?.url && Date.parse(receipt.payment.expires_at) > at ? receipt.payment.url : null;
      return (
        <div className={styles.text}>
          <p>We’re waiting for the payment company to tell us your card is held. This page updates by itself.</p>
          {open ? (
            <p>
              Still on the payment page in another tab, or left it before the end?{" "}
              <a href={open} className={buttons.textLink}>
                <span>Back to the payment page</span>
              </a>
            </p>
          ) : null}
        </div>
      );
    }
    case "held": {
      const by = receipt.answer_by ? formatHouseTime(receipt.answer_by) : null;
      return (
        <div className={styles.text}>
          <p>
            The team is checking your seat with the bus company and answers
            {by ? ` by ${by} (Vientiane time)` : " within a few hours, counted between 08:00 and 20:00 (Vientiane time)"}.
          </p>
          <p>
            Seat confirmed: your card is charged {formatUsd(money.total)} and the ticket and receipt come by email. Bus full: the
            hold is let go and nothing is charged. This page updates by itself.
          </p>
        </div>
      );
    }
    case "confirmed":
      return (
        <div className={styles.text}>
          <p>Show this page or the email at reception. Pick-up is at {receipt.trip.pickup_place}.</p>
          <p>Your seat is confirmed, so it can’t be cancelled, changed or refunded.</p>
        </div>
      );
    case "declined": {
      const decline = receipt.decline;
      return (
        <div className={styles.text}>
          <p>
            {DECLINE_TEXT[decline?.reason ?? "other"]} Nothing was charged: the hold on your card has been let go.
          </p>
          {decline?.note ? <p>From the team: {decline.note}</p> : null}
          {decline?.suggest ? (
            <>
              <p>The team suggests another departure, on {formatDay(decline.suggest.date, "long")}.</p>
              <p>
                {/* Short enough for the narrowest phone: a button's words stay on one line. */}
                <Link href={tripLinkTo(decline.suggest.option_id, decline.suggest.date)} className={`${buttons.button} ${buttons.primary}`}>
                  Book the suggested departure
                </Link>
              </p>
            </>
          ) : null}
        </div>
      );
    }
    case "expired":
      return (
        <div className={styles.text}>
          <p>The payment page wasn’t finished in time, so nothing was held and nothing was charged. You can book again.</p>
        </div>
      );
    case "lapsed":
      return (
        <div className={styles.text}>
          <p>
            The team couldn’t answer in time, so the hold on your card has been let go and nothing was charged. We’re sorry. You
            can book again, or message the house and the team will help.
          </p>
        </div>
      );
    case "refunded":
      return (
        <div className={styles.text}>
          <p>
            {formatUsd(money.refunded)} has been given back to your card. Banks take 5 to 10 working days to show it.
          </p>
        </div>
      );
  }
}

function Ticket({ receipt }: { receipt: TripReceipt }) {
  const { trip, money } = receipt;
  const final = receipt.status === "confirmed" || receipt.status === "refunded";
  const amount =
    receipt.status === "confirmed"
      ? { term: "Charged", value: formatUsd(money.charged) }
      : receipt.status === "refunded"
        ? { term: "Given back", value: formatUsd(money.refunded) }
        : receipt.status === "held"
          ? { term: "Held on your card", value: `${formatUsd(money.total)}, not charged` }
          : receipt.status === "pending"
            ? { term: "To hold on your card", value: formatUsd(money.total) }
            : { term: "Charged", value: "Nothing" };
  return (
    <section className={final ? `${styles.ticket} ${styles.final}` : styles.ticket} aria-label="Your trip">
      <div className={styles.reference}>
        <span className={styles.label}>Your reference</span>
        <span className={styles.code}>{receipt.reference}</span>
        <span className={styles.noPrint}>
          <CopyButton value={receipt.reference} what="reference" />
        </span>
      </div>
      <dl className={styles.list}>
        <Row term="Trip">
          {routeName(trip)}, {trip.label}
        </Row>
        <Row term="Date">{formatDay(trip.date, "long")}</Row>
        <Row term="Pick-up">{trip.pickup ? `${trip.pickup} at ${trip.pickup_place}` : `At ${trip.pickup_place}: the team tells you the time`}</Row>
        <Row term="Departs">
          {trip.departs}
          {arrivesText(trip) ? `, ${arrivesText(trip)}` : ""}
        </Row>
        <Row term="Travellers">{trip.travellers}</Row>
        <Row term={amount.term}>{amount.value}</Row>
        {receipt.status === "confirmed" && money.refunded > 0 ? <Row term="Given back">{formatUsd(money.refunded)}</Row> : null}
      </dl>
    </section>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{term}</dt>
      <dd className="tnum">{children}</dd>
    </div>
  );
}

function Actions({ receipt }: { receipt: TripReceipt }) {
  if (receipt.status === "confirmed" || receipt.status === "refunded") {
    return (
      <p className={styles.noPrint}>
        <button type="button" className={`${buttons.button} ${buttons.secondary}`} onClick={() => window.print()}>
          Print
        </button>
      </p>
    );
  }
  if (receipt.status === "pending" || receipt.status === "held") {
    return (
      <p className={styles.noPrint}>
        Questions? <Link href="/trips#ask">Message the house</Link> with your reference.
      </p>
    );
  }
  return (
    <ul role="list" className={`${styles.links} ${styles.noPrint}`}>
      <li>
        <Link href="/trips#card" className={`${buttons.button} ${buttons.secondary}`}>
          Book again
        </Link>
      </li>
      <li>
        <Link href="/trips#ask" className={`${buttons.button} ${buttons.secondary}`}>
          Message the house
        </Link>
      </li>
    </ul>
  );
}

function NotFound() {
  return (
    <div className={styles.body}>
      <h2 className={styles.status}>We cannot find that booking</h2>
      <p>The link may be incomplete. Your ticket and receipt come by email once the team confirms your seat.</p>
      <p>
        <Link href="/trips" className={`${buttons.button} ${buttons.secondary}`}>
          Back to trips
        </Link>
      </p>
    </div>
  );
}
