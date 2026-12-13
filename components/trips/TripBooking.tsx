"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { waitText } from "@/lib/booking/flow";
import { formatDay } from "@/lib/dates";
import { pages } from "@/lib/site";
import {
  EMPTY_TRIP_DETAILS,
  TRIP_FIELDS,
  arrivesText,
  checkTrip,
  durationText,
  fieldOf,
  findOption,
  firstBookableDate,
  formatDesk,
  formatUsd,
  lastBookableDate,
  postTripBooking,
  routeName,
  routesByRegion,
  sharedOrigin,
  siteNow,
  timesDesk,
  timesText,
  tripBody,
  tripClientRef,
  tripLink,
  zonedClock,
  type TripDetails,
  type TripField,
  type TripFailure,
} from "@/lib/trips/flow";
import { CARD_COSTS_MORE } from "@/lib/trips/text";
import {
  MAX_NAME,
  MAX_NOTE,
  type OpenCatalogue,
  type TripBookingRequest,
  type TripCatalogue,
  type TripKind,
  type TripOption,
  type TripRoute,
} from "@/lib/trips/types";
import { uuid } from "@/lib/uuid";
import { focusField } from "../book/focus-field";
import form from "../book/InquiryForm.module.css";
import { Block } from "../page/Block";
import buttons from "../ui/button.module.css";
import styles from "./TripBooking.module.css";
import { useTrips, type TripPick } from "./TripsLive";

/** A train or a tour says so in the list of places: two rides can go to the same town. */
const KIND_NOTES: Readonly<Record<TripKind, string>> = { bus: "", train: " (train)", tour: " (tour)" };

/** A notice above the button: what happened, in the guest's words. */
type Notice =
  | { readonly kind: "price"; readonly optionId: string; readonly was: number; readonly now: number }
  | { readonly kind: "terms" }
  | { readonly kind: "sold_out" }
  | { readonly kind: "no_payment_page" }
  | { readonly kind: "problem"; readonly failure: TripFailure };

/**
 * Booking a seat by card on /trips (docs/TRIPS_API.md): the second, quieter
 * way under the message form, shown only once Shadow Check-in has said, for
 * this visit, that the house sells trips by card (TripsLive.tsx). Until then,
 * and whenever it doesn't, it renders nothing and the page is as it always
 * was. The guest chooses a ride here or in the rides menu above (cash and
 * card prices side by side), then a date and how many, gives a name and an
 * email, agrees to the terms, and leaves for the payment company's page,
 * where the card is held, not charged.
 */
export function TripBooking() {
  // Today, the link's query string and Shadow's answer for this visit are known only in the browser.
  const { catalogue, live, pick, refresh } = useTrips();
  return live && catalogue ? <CardBlock catalogue={catalogue} pick={pick} refresh={refresh} /> : null;
}

function CardBlock({
  catalogue,
  pick,
  refresh,
}: {
  catalogue: OpenCatalogue;
  /** A departure chosen in the rides menu. */
  pick: TripPick | null;
  /** Shadow's catalogue again; an open answer replaces `catalogue`. */
  refresh: () => Promise<TripCatalogue>;
}) {
  const id = useId();
  const router = useRouter();
  const [now, setNow] = useState(siteNow);
  // A link from the rides menu, the team or an assistant (?option=<id>&date=YYYY-MM-DD&travellers=2#card) chooses the departure, the date and how many.
  const [link] = useState(() => tripLink(window.location.search));
  const [linked] = useState(() => findOption(catalogue, link.optionId));
  const [routeId, setRouteId] = useState<string | null>(linked?.route.id ?? (catalogue.routes.length === 1 ? catalogue.routes[0]!.id : null));
  const [optionId, setOptionId] = useState<string | null>(linked?.option.id ?? null);
  const [date, setDate] = useState(() =>
    linked ? (link.date ?? firstBookableDate(linked.option, catalogue.rules, catalogue.timezone, siteNow()) ?? "") : "",
  );
  const [travellers, setTravellers] = useState(() => (linked ? Math.min(link.travellers ?? 1, catalogue.rules.max_travellers) : 1));
  // The rest of the form waits until there is a departure to book: until then the block is the choice alone.
  const [started, setStarted] = useState(linked !== null);
  const [taken, setTaken] = useState(0);
  const [details, setDetails] = useState<TripDetails>(EMPTY_TRIP_DETAILS);
  const [errors, setErrors] = useState<Partial<Record<TripField, string>>>({});
  const [attempts, setAttempts] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The card price Shadow gave in a 409, until the catalogue says the same.
  const [newPrice, setNewPrice] = useState<{ optionId: string; unitPrice: number } | null>(null);
  const lastRequest = useRef<{ signature: string; ref: string } | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const termsRef = useRef<HTMLDivElement>(null);

  // Following a link: the block appears after the page has loaded, so the browser's own jump to #card missed it.
  useEffect(() => {
    if (window.location.hash === "#card") document.getElementById("card")?.scrollIntoView({ block: "start" });
  }, []);

  // A departure chosen in the rides menu: on to the form, which now holds it, and its heading for a keyboard or a screen reader.
  const turn = pick?.turn ?? 0;
  useEffect(() => {
    if (turn === 0) return;
    document.getElementById("card")?.scrollIntoView({ block: "start" });
    const title = document.getElementById("card-title");
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [turn]);

  useEffect(() => {
    if (attempts > 0) summaryRef.current?.focus();
  }, [attempts]);

  useEffect(() => {
    if (!notice) return;
    (notice.kind === "terms" ? termsRef : noticeRef).current?.focus();
  }, [notice]);

  const chosen = findOption(catalogue, optionId);
  const route = catalogue.routes.find((candidate) => candidate.id === routeId) ?? chosen?.route ?? null;
  const option = chosen?.option ?? null;
  const unitPrice = option ? (newPrice?.optionId === option.id ? newPrice.unitPrice : option.price) : null;
  const { rules, timezone } = catalogue;
  const origin = sharedOrigin(catalogue.routes);
  const minDate = option ? firstBookableDate(option, rules, timezone, now) : null;
  const maxDate = lastBookableDate(rules, timezone, now);
  const tomorrow = zonedClock(now + 86_400_000, timezone).date;
  const field = (name: TripField) => `${id}-${name}`;

  /** Shadow's catalogue again (after a new price, new terms or a departure gone); the guest's choices and words are kept. */
  function reload() {
    void refresh().then((answer) => {
      setNow(siteNow());
      if (!answer.online) {
        setNotice({ kind: "problem", failure: { ok: false, problem: "not_configured", issues: [], retryAfterSeconds: null, unitPrice: null } });
        return;
      }
      setNewPrice((current) => {
        const found = current ? findOption(answer, current.optionId)?.option : null;
        return found && found.price !== current?.unitPrice ? current : null;
      });
      if (!findOption(answer, optionId)) setOptionId(null);
    });
  }

  function chooseRoute(next: TripRoute) {
    setRouteId(next.id);
    setErrors((before) => ({ ...before, option: undefined }));
    if (next.options.some((candidate) => candidate.id === optionId)) return;
    if (next.options.length === 1) chooseOption(next.options[0]!);
    else setOptionId(null);
  }

  function chooseOption(next: TripOption) {
    setOptionId(next.id);
    setStarted(true);
    setErrors((before) => ({ ...before, option: undefined, date: undefined }));
    if (notice?.kind === "sold_out") setNotice(null);
    // The first date it can be booked, unless the guest's date still can be.
    const first = firstBookableDate(next, rules, timezone, now);
    if (first && (!date || date < first || date > maxDate)) setDate(first);
  }

  function change<F extends keyof TripDetails>(name: F, value: TripDetails[F]) {
    setDetails((before) => ({ ...before, [name]: value }));
  }

  function send(request: TripBookingRequest) {
    setSending(true);
    void postTripBooking(request).then((outcome) => {
      if (outcome.ok) {
        const { receipt } = outcome;
        if (receipt.status === "pending" && receipt.payment?.url) {
          // On to the payment company's page; it sends the guest back to /trips/booking?trip=<id>.
          window.location.assign(receipt.payment.url);
          return;
        }
        setSending(false);
        if (receipt.status === "pending") {
          // Stored, but the payment company couldn't be reached: the same body, the same client_ref, again.
          setNotice({ kind: "no_payment_page" });
          return;
        }
        // Already further along (sent before, on another try): where it stands.
        router.push(`/trips/booking?trip=${encodeURIComponent(receipt.id)}`);
        return;
      }
      setSending(false);
      handleFailure(outcome, request);
    });
  }

  function handleFailure(failure: TripFailure, request: TripBookingRequest) {
    switch (failure.problem) {
      case "price_changed":
        if (failure.unitPrice === null) {
          setNotice({ kind: "sold_out" });
        } else {
          setNewPrice({ optionId: request.option_id, unitPrice: failure.unitPrice });
          setNotice({ kind: "price", optionId: request.option_id, was: request.unit_price, now: failure.unitPrice });
        }
        reload();
        return;
      case "terms_changed":
        // The new terms must be read and agreed again; everything else the guest wrote stays.
        change("agree", false);
        setNotice({ kind: "terms" });
        reload();
        return;
      case "sold_out":
        setNotice({ kind: "sold_out" });
        reload();
        return;
      case "invalid": {
        const placed: Partial<Record<TripField, string>> = {};
        for (const issue of failure.issues) {
          const at = fieldOf(issue.field);
          if (at && !placed[at]) placed[at] = issue.message;
        }
        if (Object.keys(placed).length > 0) {
          setErrors(placed);
          setNotice(null);
          setAttempts((count) => count + 1);
          return;
        }
        setNotice({ kind: "problem", failure });
        return;
      }
      default:
        setNotice({ kind: "problem", failure });
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const time = siteNow();
    setNow(time);
    const found = checkTrip({ optionId, date, travellers }, details, catalogue, time);
    setErrors(found);
    if (Object.keys(found).length > 0 || !option || unitPrice === null) {
      setAttempts((count) => count + 1);
      return;
    }
    if (notice?.kind !== "price") setNotice(null);
    const draft = tripBody("", { optionId: option.id, date, travellers }, details, unitPrice, catalogue.terms.version);
    const next = tripClientRef(lastRequest.current, draft, uuid);
    lastRequest.current = next;
    send({ ...draft, client_ref: next.ref });
  }

  function tryAgain() {
    const last = lastRequest.current;
    if (!last || sending) return;
    // Exactly the body that was stored, so Shadow opens a payment page for the booking it has.
    const draft = JSON.parse(last.signature) as TripBookingRequest;
    send({ ...draft, client_ref: last.ref });
  }

  // The rides menu chose a departure since the last render: the form takes it up, as if it had been chosen here.
  if (pick && pick.turn !== taken) {
    setTaken(pick.turn);
    const found = findOption(catalogue, pick.optionId);
    if (found) {
      setRouteId(found.route.id);
      chooseOption(found.option);
    }
  }

  const errorList = TRIP_FIELDS.filter((name) => errors[name]);
  const describedBy = (name: TripField, hint?: string) =>
    [hint, errors[name] ? `${field(name)}-error` : null].filter(Boolean).join(" ") || undefined;
  const error = (name: TripField) =>
    errors[name] ? (
      <p id={`${field(name)}-error`} className={form.error}>
        {errors[name]}
      </p>
    ) : null;
  const total = unitPrice !== null ? formatUsd(unitPrice * travellers) : null;
  const travellerOptions = Array.from({ length: rules.max_travellers }, (_, index) => index + 1);

  return (
    <Block
      id="card"
      title="Book a seat by card"
      aside="Cash at reception costs less. By card, your card is held until the team confirms your seat."
    >
      <div className={styles.card} data-hides-launcher="">
        {catalogue.test ? <p className={styles.test}>Test: no money moves</p> : null}
        <p className={styles.lead}>
          Paying cash at reception costs less, and the house prefers it: ask the team above, and pay at the desk. Booking by
          card here is a convenience and costs {CARD_COSTS_MORE}, because the card price covers the card company’s fees,
          currency exchange, taxes and handling. Both prices are shown for every departure.
        </p>

        <form className={`${form.form} ${styles.form}`} noValidate onSubmit={onSubmit} aria-labelledby="card-title">
          {errorList.length > 0 && attempts > 0 ? (
            <div ref={summaryRef} tabIndex={-1} className={form.summary} role="alert">
              <p className={form.summaryTitle}>Please check {errorList.length === 1 ? "one thing" : "a few things"}:</p>
              <ul>
                {errorList.map((name) => (
                  <li key={name}>
                    <a href={`#${field(name)}`} onClick={(event) => focusField(event, field(name))}>
                      {errors[name]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={form.field}>
            <label htmlFor={`${id}-route`} className={form.label}>
              {origin ? `From ${origin} to` : "Where to?"}
            </label>
            <select
              id={`${id}-route`}
              value={route?.id ?? ""}
              onChange={(event) => {
                const next = catalogue.routes.find((candidate) => candidate.id === event.target.value);
                if (next) chooseRoute(next);
              }}
            >
              {route ? null : (
                <option value="" disabled>
                  Choose a place
                </option>
              )}
              {routesByRegion(catalogue.routes).map((group) => (
                <optgroup key={group.region} label={group.region}>
                  {group.routes.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {origin ? candidate.to : routeName(candidate)}
                      {candidate.kind ? KIND_NOTES[candidate.kind] : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {route ? (
            <fieldset
              className={styles.group}
              aria-describedby={[route.note ? `${id}-route-note` : null, errors.option ? `${field("option")}-error` : null].filter(Boolean).join(" ") || undefined}
            >
              <legend className={styles.legend}>Departures to {route.to}</legend>
              {route.note ? (
                <p id={`${id}-route-note`} className={styles.routeNote}>
                  {route.note}
                </p>
              ) : null}
              <p className={styles.routeNote}>Both prices are for each traveller.</p>
              <div className={styles.options}>
                {route.options.map((candidate, index) => {
                  const price = newPrice?.optionId === candidate.id ? newPrice.unitPrice : candidate.price;
                  const first = firstBookableDate(candidate, rules, timezone, now);
                  return (
                    <label key={candidate.id} className={styles.option} data-chosen={optionId === candidate.id || undefined}>
                      <input
                        id={index === 0 ? field("option") : undefined}
                        type="radio"
                        name={`${id}-option`}
                        value={candidate.id}
                        checked={optionId === candidate.id}
                        onChange={() => chooseOption(candidate)}
                        className={styles.optionRadio}
                      />
                      <span className={styles.optionMain}>
                        <span className={styles.optionLabel}>{candidate.label}</span>
                        <span className={`${styles.optionTimes} tnum`}>{timesText(candidate)}</span>
                        {first ? null : <span className={styles.optionTimes}>No dates left to book by card.</span>}
                      </span>
                      <span className={styles.prices}>
                        <span className={styles.price}>
                          <span className={styles.priceLabel}>Cash at reception</span>
                          <span className={`${styles.amount} tnum`}>{formatDesk(candidate.desk)}</span>
                        </span>
                        <span className={styles.price}>
                          <span className={styles.priceLabel}>Card online</span>
                          <span className={`${styles.amount} tnum`}>{formatUsd(price)}</span>
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {error("option")}
            </fieldset>
          ) : (
            <p className={styles.hint} id={field("option")} tabIndex={-1}>
              Choose where you are going, here or in the rides above, to see the departures and their prices.
            </p>
          )}

          {started ? (
            <>

              <div className={form.pair}>
                <div className={form.field}>
                  <label htmlFor={field("date")} className={form.label}>
                    Date
                  </label>
                  <input
                    id={field("date")}
                    type="date"
                    min={minDate ?? tomorrow}
                    max={maxDate}
                    value={date}
                    onChange={(event) => {
                      setDate(event.target.value);
                      setErrors((before) => ({ ...before, date: undefined }));
                    }}
                    aria-invalid={errors.date ? true : undefined}
                    aria-describedby={describedBy("date", `${id}-date-hint`)}
                  />
                  <p className={form.hint} id={`${id}-date-hint`}>
                    {minDate
                      ? `The first date this departure can be booked by card is ${formatDay(minDate, "long")}.`
                      : `At least ${rules.cutoff_hours} hours before the pick-up.`}
                  </p>
                  {error("date")}
                </div>
                <div className={form.field}>
                  <label htmlFor={field("travellers")} className={form.label}>
                    Travellers
                  </label>
                  <select
                    id={field("travellers")}
                    value={travellers}
                    onChange={(event) => setTravellers(Number(event.target.value))}
                    aria-invalid={errors.travellers ? true : undefined}
                    aria-describedby={describedBy("travellers")}
                  >
                    {travellerOptions.map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </select>
                  {error("travellers")}
                </div>
              </div>

              <div className={form.field}>
                <label htmlFor={field("name")} className={form.label}>
                  Your name
                </label>
                <input
                  id={field("name")}
                  value={details.name}
                  onChange={(event) => change("name", event.target.value)}
                  autoComplete="name"
                  maxLength={MAX_NAME}
                  required
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={describedBy("name")}
                />
                {error("name")}
              </div>
              <div className={form.pair}>
                <div className={form.field}>
                  <label htmlFor={field("email")} className={form.label}>
                    Email
                  </label>
                  <input
                    id={field("email")}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={details.email}
                    onChange={(event) => change("email", event.target.value)}
                    required
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={describedBy("email", `${id}-email-hint`)}
                  />
                  <p className={form.hint} id={`${id}-email-hint`}>
                    Your ticket and receipt go here.
                  </p>
                  {error("email")}
                </div>
                <div className={form.field}>
                  <label htmlFor={field("phone")} className={form.label}>
                    WhatsApp or phone<span className={form.optional}> (optional)</span>
                  </label>
                  <input
                    id={field("phone")}
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    value={details.phone}
                    onChange={(event) => change("phone", event.target.value)}
                    aria-invalid={errors.phone ? true : undefined}
                    aria-describedby={describedBy("phone")}
                  />
                  {error("phone")}
                </div>
              </div>

              <fieldset className={styles.staying}>
                <legend className={form.label}>
                  Are you staying with us?<span className={form.optional}> (optional: anyone may book)</span>
                </legend>
                <span className={styles.chips}>
                  {(
                    [
                      ["yes", "Yes"],
                      ["no", "No"],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={value} className={styles.chip}>
                      <input
                        type="radio"
                        name={`${id}-staying`}
                        value={value}
                        checked={details.staying === value}
                        onChange={() => change("staying", value)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </span>
              </fieldset>

              <div className={form.field}>
                <label htmlFor={field("note")} className={form.label}>
                  Anything the team should know?<span className={form.optional}> (optional)</span>
                </label>
                <textarea
                  id={field("note")}
                  rows={3}
                  maxLength={MAX_NOTE}
                  value={details.note}
                  onChange={(event) => change("note", event.target.value)}
                  aria-invalid={errors.note ? true : undefined}
                  aria-describedby={describedBy("note")}
                />
                {error("note")}
              </div>

              {option && chosen && unitPrice !== null ? (
                <section className={styles.summary} aria-labelledby={`${id}-summary`}>
                  <h3 id={`${id}-summary`} className={styles.subtitle}>
                    Your booking
                  </h3>
                  <dl className={styles.summaryList}>
                    <Row term="Trip">
                      {routeName(chosen.route)}, {option.label}
                    </Row>
                    <Row term="Date">{date ? formatDay(date, "long") : "Not chosen yet"}</Row>
                    <Row term="Pick-up">
                      {option.pickup ? `${option.pickup} at ${catalogue.pickup_place}` : `At ${catalogue.pickup_place}: the team tells you the time`}
                    </Row>
                    <Row term="Departs">
                      {option.departs}
                      {arrivesText(option) ? `, ${arrivesText(option)}` : ""}
                    </Row>
                    <Row term="Travellers">{travellers}</Row>
                    <Row term="By card online" strong>
                      {total}
                    </Row>
                    <Row term="In cash at reception">
                      {formatDesk(timesDesk(option.desk, travellers))}, for the same seats
                    </Row>
                  </dl>
                </section>
              ) : null}

              <div ref={termsRef} tabIndex={-1} className={styles.terms} aria-labelledby={`${id}-terms`} role="group">
                <h3 id={`${id}-terms`} className={styles.subtitle}>
                  The terms
                </h3>
                {notice?.kind === "terms" ? (
                  <p role="alert" className={styles.alert}>
                    The terms changed while you were booking, so nothing has been booked. Please read them again and tick the box.
                  </p>
                ) : null}
                <ol className={styles.termList}>
                  {catalogue.terms.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ol>
                <div className={form.consent}>
                  <input
                    id={field("agree")}
                    type="checkbox"
                    checked={details.agree}
                    onChange={(event) => change("agree", event.target.checked)}
                    aria-invalid={errors.agree ? true : undefined}
                    aria-describedby={describedBy("agree")}
                  />
                  <label htmlFor={field("agree")}>
                    I agree to these terms and to the{" "}
                    {/* A new tab, so reading it never loses what the guest has typed. */}
                    <a href={pages.privacy.path} target="_blank" rel="noopener">
                      privacy notice<span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                    .
                  </label>
                  {error("agree")}
                </div>
              </div>

              {notice && notice.kind !== "terms" ? (
                <div ref={noticeRef} tabIndex={-1} role="alert" className={styles.notice}>
                  <NoticeText notice={notice} travellers={travellers} />
                  {notice.kind === "no_payment_page" ? (
                    <p>
                      <button type="button" className={`${buttons.button} ${buttons.secondary}`} aria-disabled={sending || undefined} onClick={tryAgain}>
                        {sending ? "Opening the payment page…" : "Try again"}
                      </button>
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className={form.actions}>
                <button type="submit" className={`${buttons.button} ${buttons.primary}`} aria-disabled={sending || undefined}>
                  {sending ? "Opening the payment page…" : total ? `Hold my seat: ${total}` : "Hold my seat"}
                </button>
              </div>
              <p className="visually-hidden" aria-live="polite">
                {sending ? "Sending your booking and opening the payment page." : ""}
              </p>
              <p className={form.note}>
                You type your card details on the payment company’s page, never on this website, and have {durationText(rules.pay_minutes)}{" "}
                to finish there. Nothing is charged until the team confirms your seat.
              </p>
            </>
          ) : null}
        </form>
      </div>
    </Block>
  );
}

function Row({ term, strong = false, children }: { term: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{term}</dt>
      <dd className={strong ? `${styles.strong} tnum` : "tnum"}>{children}</dd>
    </div>
  );
}

function NoticeText({ notice, travellers }: { notice: Notice; travellers: number }) {
  switch (notice.kind) {
    case "price":
      return (
        <p>
          The card price for this departure changed while you were booking, so nothing has been booked. It is now{" "}
          {formatUsd(notice.now)} for each traveller (it was {formatUsd(notice.was)}): {formatUsd(notice.now * travellers)} in
          all. To go ahead at this price, press Hold my seat again.
        </p>
      );
    case "sold_out":
      return <p>This departure is no longer sold by card, so nothing has been booked. Please choose another, or ask the team above.</p>;
    case "no_payment_page":
      return (
        <p>
          Your booking is saved, but the payment page couldn’t be opened just now. Nothing has been held or charged. Please try
          again in a moment: trying again won’t book twice.
        </p>
      );
    case "problem":
      return <p>{problemText(notice.failure)}</p>;
    default:
      return null;
  }
}

function problemText(failure: TripFailure): string {
  switch (failure.problem) {
    case "rate_limited":
      return `Several bookings have come from this connection recently. Please try again ${waitText(failure.retryAfterSeconds)}, or ask the team above.`;
    case "busy":
      return "Our booking line is busy right now, so nothing has been booked. Please try again in a minute, or ask the team above.";
    case "not_configured":
      return "Booking by card isn’t open just now, so nothing has been booked. Please ask the team above, and pay in cash at the desk.";
    case "unavailable":
      return "We couldn’t send your booking just now. Please try again in a moment (sending it again won’t book twice), or ask the team above.";
    default:
      return failure.issues[0]?.message ?? "Please check your booking and try again, or ask the team above.";
  }
}
