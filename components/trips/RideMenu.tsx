"use client";

import type { MouseEvent } from "react";
import {
  departsText,
  formatDesk,
  formatUsd,
  routeFares,
  routeName,
  routeSummary,
  routesByRegion,
  sharedNote,
  sharedOrigin,
  timesText,
  tripLinkTo,
  vehiclesText,
} from "@/lib/trips/flow";
import type { TripKind, TripRoute } from "@/lib/trips/types";
import { Block, Prose, TickList } from "../page/Block";
import buttons from "../ui/button.module.css";
import { HouseIcon } from "../ui/HouseIcon";
import { ChevronIcon } from "../ui/icons";
import styles from "./RideMenu.module.css";
import { useTrips } from "./TripsLive";

/** What the icon says, in words, where the vehicles alone don't ("5 choices" on a train). */
const KIND_WORDS: Readonly<Record<TripKind, string | null>> = { bus: null, train: "Train", tour: "Tour" };

/**
 * The rides menu on /trips: every ride the house sells by card, with the cash
 * price at reception beside the card price, under its region. A line is a
 * ride at a glance (where to, by what, when, the least it costs); opened, it
 * lists each fare (a minivan at its two prices) with its departures, each
 * with its times and a link that takes that departure to the card form
 * below. It is in the page's HTML as the page was built (TripsLive.tsx), so
 * it reads the same with scripts off, and renders nothing while the house
 * sells no trips by card.
 */
export function RideMenu() {
  const { catalogue, live, choose } = useTrips();
  if (!catalogue) return null;
  const origin = sharedOrigin(catalogue.routes);

  /** With the form on the page, a departure goes straight to it; until then the link itself opens the page with it chosen. */
  function book(event: MouseEvent<HTMLAnchorElement>, optionId: string) {
    if (!live || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The address follows, so the page can be shared or reloaded with the departure chosen; nothing is added to the back button.
    window.history.replaceState(null, "", event.currentTarget.href);
    choose(optionId);
  }

  return (
    <Block id="rides" title="Rides and prices" aside={`Prices are for one traveller. Pick-up: ${catalogue.pickup_place}.`}>
      <div className={styles.menu}>
        {catalogue.test ? <p className={styles.test}>Test: no money moves</p> : null}
        <div className={styles.ways}>
          <Prose>
            <p>{origin ? `Buses, minivans and trains from ${origin}.` : "Buses, minivans and trains."} Every ride has two prices:</p>
          </Prose>
          <TickList
            items={[
              <>
                Cash at reception, the cheaper way and the one the house prefers: <a href="#ask">ask the team</a>, and pay at the
                desk.
              </>,
              <>Card online, which costs more and is there for convenience: open a ride and choose a departure.</>,
            ]}
          />
        </div>

        {routesByRegion(catalogue.routes).map((group, index) => {
          const note = sharedNote(group.routes);
          return (
            <section key={group.region} className={styles.region} aria-labelledby={`rides-region-${index}`}>
              <h3 id={`rides-region-${index}`} className={styles.regionTitle}>
                {group.region}
              </h3>
              {note ? <p className={styles.note}>{note}</p> : null}
              <ul role="list" className={styles.routes}>
                {group.routes.map((route) => (
                  <RouteLine key={route.id} route={route} origin={origin} ownNote={note === null} onBook={book} />
                ))}
              </ul>
            </section>
          );
        })}

        <p className={styles.foot}>
          By card, book at least {catalogue.rules.cutoff_hours} hours before the pick-up. Your card is held, not charged, until
          the team confirms your seat.
        </p>
      </div>
    </Block>
  );
}

function RouteLine({
  route,
  origin,
  ownNote,
  onBook,
}: {
  route: TripRoute;
  origin: string | null;
  /** The route's note is not already said under the region's heading. */
  ownNote: boolean;
  onBook: (event: MouseEvent<HTMLAnchorElement>, optionId: string) => void;
}) {
  const summary = routeSummary(route);
  if (!summary) return null;
  const from = summary.varies ? "from " : "";
  const kind = route.kind ? KIND_WORDS[route.kind] : null;
  return (
    <li className={styles.route}>
      <details className={styles.ride}>
        <summary className={styles.line}>
          <span className={styles.plate} aria-hidden="true">
            {route.kind ? <HouseIcon name={route.kind} /> : null}
          </span>
          <h4 className={styles.to}>
            {/* Every trip leaves from the same place: the line says where to, and a reader of the page's text still gets the whole route. */}
            {origin ? <span className="visually-hidden">{route.from} to </span> : null}
            {origin ? route.to : routeName(route)}
          </h4>
          <span className={styles.what}>
            {kind ? `${kind}: ` : ""}
            {vehiclesText(summary.labels)}, <span className="tnum">{departsText(summary.departs)}</span>
          </span>
          <span className={`${styles.fares} tnum`}>
            <span className={styles.fare}>
              <span className={styles.fareLabel}>Cash</span> {from}
              <span className={styles.fareAmount}>{formatDesk(summary.cheapest.desk)}</span>
            </span>
            <span className={styles.fare}>
              <span className={styles.fareLabel}>Card</span> {from}
              <span className={styles.fareAmount}>{formatUsd(summary.cheapest.price)}</span>
            </span>
          </span>
          <ChevronIcon className={styles.chevron} />
        </summary>

        <div className={styles.panel}>
          {ownNote && route.note ? <p className={styles.note}>{route.note}</p> : null}
          {routeFares(route).map((fare) => (
            <div key={fare.options[0]!.id} className={styles.fareCard}>
              <p className={styles.fareHead}>
                <span className={styles.fareName}>{fare.label}</span>
                <span className={`${styles.prices} tnum`}>
                  <span className={styles.price}>
                    <span className={styles.priceLabel}>Cash at reception</span>{" "}
                    <span className={styles.amount}>{formatDesk(fare.desk)}</span>
                  </span>
                  <span className={styles.price}>
                    <span className={styles.priceLabel}>Card online</span> <span className={styles.amount}>{formatUsd(fare.price)}</span>
                  </span>
                </span>
              </p>
              <ul role="list" className={styles.departures}>
                {fare.options.map((option) => (
                  <li key={option.id} className={styles.departure}>
                    <span className={`${styles.times} tnum`}>{timesText(option)}</span>
                    <a
                      href={tripLinkTo(option.id)}
                      className={`${buttons.button} ${buttons.secondary} ${buttons.small} ${styles.book}`}
                      onClick={(event) => onBook(event, option.id)}
                    >
                      Book by card
                      <span className="visually-hidden">
                        : {routeName(route)}, {option.label}, departs {option.departs}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </li>
  );
}
