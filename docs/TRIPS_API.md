# Trips API (website ↔ Shadow Check-in)

A guest books a bus, minivan or train on the house's website and pays by card. The website lists the trips the house sells online (each with two prices: cash at the house, and card online), takes the booking and sends the guest to the payment page, where their card is **held, not charged**. Shadow tells the team; a member checks the seat with the bus company and answers in Shadow: **Seat confirmed** charges the card and emails the ticket and receipt, **Bus full** lets the hold go and nothing is charged. Card details never touch the website or Shadow.

The website calls Shadow only from its server, with the property's inbound key (the same key as [BOOKING_API.md](BOOKING_API.md) and [INQUIRY_API.md](INQUIRY_API.md)). Both sides must match this contract exactly; the website keeps the same file in its own `docs/TRIPS_API.md`.

## Rules of the trade (the owner's, 13 December 2026)

- Cash at the house is the cheap way and the house says so before the guest books. Card online costs more (the desk price plus the house's mark-up, in US dollars): it pays for the card company, the currency exchange, taxes and the handling.
- Book at least `cutoff_hours` (24) before the departure. No same-day bookings.
- The card is held when the guest books and charged only when the team confirms the seat. The team answers within `answer_minutes` (180), counted between `answer_from` and `answer_until` (08:00 to 20:00, the house's time).
- Bus full (or not running): the hold is let go, nothing is charged, and the team may point to another departure.
- Once confirmed: no cancellation, change or refund (a change of mind, a missed pick-up). If the bus company cancels, the house gives the money back.
- Anyone may book, not only guests sleeping at the house. Pick-up is at the house.

## Money

Every amount in this contract is a whole number in the currency's smallest unit: cents for `USD`, whole kip for `LAK`, satang for `THB` (so 1,200 baht is `120000`). Card prices are in `USD` and are whole dollars (a multiple of 100). The website formats them.

## Switching it on

| Where | Setting | Effect |
| --- | --- | --- |
| Shadow | Trips, Settings: **Sold on the website** on, with a payment company | The catalogue answers `"online": true` and bookings are taken. Off (the default): `"online": false` and no routes. |
| Shadow server | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe serves the server's primary property (`SHADOW_PRIMARY_PROPERTY_ID`). A test key (`sk_test_…`) makes every answer `"test": true`: no money moves. |
| Website | `SHADOW_API_URL` and `SHADOW_INQUIRY_KEY` | As for online booking. Either missing: `/trips` is the message form only. |
| Website | `BOOKING_TEST_PAYMENTS=on` | The website offers trips whose catalogue says `"test": true` (the test bank, or Stripe's test mode). Leave it unset on the live site: there a test payment would book a seat nobody paid for, so `/trips` stays the message form until the real payments are on. |

## Shadow Check-in's endpoints (the contract)

**Auth.** `Authorization: Bearer sck_…`, the property's inbound key, from the website's server only. No endpoint returns personal data.

### `GET {SHADOW_API_URL}/api/public/trips`

`200`:

```json
{
  "property": { "name": "House of Jars", "timezone": "Asia/Vientiane" },
  "online": true,
  "test": false,
  "currency": "USD",
  "rules": {
    "cutoff_hours": 24,
    "window_days": 60,
    "max_travellers": 12,
    "pay_minutes": 30,
    "answer_minutes": 180,
    "answer_from": "08:00",
    "answer_until": "20:00"
  },
  "pickup_place": "House of Jars reception",
  "seller": { "name": "string or null", "statement": "string or null" },
  "terms": { "version": "12 hex characters", "lines": ["One sentence per line.", "…"] },
  "routes": [
    {
      "id": "uuid", "kind": "bus", "region": "Laos", "from": "Vientiane", "to": "Vang Vieng", "note": null,
      "options": [
        {
          "id": "uuid", "label": "Minivan",
          "pickup": "08:30", "departs": "09:00", "arrives": "11:00", "arrives_days": 0,
          "desk": { "amount": 200000, "currency": "LAK" },
          "price": 1600
        }
      ]
    }
  ]
}
```

- `online: false` means the house sells no trips by card now: `routes` is empty and the website shows its message form only. The other keys are still present.
- `kind` is `bus`, `train` or `tour`. `region` is a heading for the list (`"Laos"`, `"Thailand"`, …) or `null`. `note` is one line about the route for the guest (`"Crosses into Thailand: bring your passport."`) or `null`.
- An option is one departure the guest can choose: `label` is the vehicle or class (`"Minivan"`, `"Sleeping bus"`, `"2nd class sleeper, lower berth"`). `pickup` is when the guest is collected at `pickup_place` (`null`: the team tells the guest), `departs` when it leaves, `arrives` about when it gets there (`null`: not given), all `HH:MM` in the property's time; `arrives_days` is 0 the same day, 1 the next day.
- `desk` is the cash price at the house for one traveller, in the currency the house takes it in. `price` is the card price for one traveller in `currency` (`USD`). Only options the house sells online and can price are listed; a route with none is left out.
- `rules`: a departure can be booked while its `pickup` on that date (its `departs` when it has no pick-up time), in the property's time, is at least `cutoff_hours` away, and its date is at most `window_days` from today (the property's day); a booking is for 1 to `max_travellers`; the guest has `pay_minutes` on the payment page. Shadow is the judge: the website works the first bookable date out for the guest, and a date Shadow refuses comes back as a `date` issue.
- `seller` is who takes the card payment (the legal name) and what the card statement shows; either may be `null` until the owner fills it in.
- `terms.lines` are the terms the guest agrees to, as Shadow stores them with the booking; `terms.version` changes whenever a line changes.
- `test: true`: payments go to the test bank or to the payment company's test mode. No money moves.
- Errors: `401 {"error":"unauthorized"}`, `429 {"error":"rate_limited"}`, `503 {"error":"not_configured"}` (Shadow's service role is not set, or the trips tables are not there yet), `500 {"error":"server_error"}`.

### `POST {SHADOW_API_URL}/api/public/trip-bookings`

Body (strict: unknown keys are rejected; strings are trimmed):

```json
{
  "client_ref": "uuid",
  "option_id": "uuid",
  "date": "YYYY-MM-DD",
  "travellers": 2,
  "name": "1..120 chars",
  "email": "valid email, at most 254 chars",
  "phone": "5..40 chars or null",
  "staying": true,
  "note": "<=500 chars or null",
  "unit_price": 1600,
  "terms_version": "the catalogue's terms.version",
  "agree": true,
  "return_url": "https://www.houseofjars.la/trips/booking"
}
```

`email` is required: the ticket and the receipt go there. `staying` is `true`, `false` or `null` (whether the guest sleeps at the house; not asked). `agree` must be `true`: the guest ticked the terms. `unit_price` is the card price for one traveller the guest saw. `return_url` (an `http(s)` address of at most 500 characters) is the website's page for the booking; Shadow adds `?trip=<id>` and the payment page sends the guest back there.

| Status | Body | When |
| --- | --- | --- |
| 201 | the receipt (below), `status: "pending"`, with `payment.url` | Stored. The website sends the guest to `payment.url`. `payment.url` is `null` when the payment company could not be reached: the website offers to try again by sending the same body with the same `client_ref`. |
| 200 | the receipt as it stands now | This `client_ref` was already received. Nothing new is stored and no price is checked, whatever has changed since (the price, the terms); a payment page is opened if the booking still waits for one. |
| 409 | `{"error":"price_changed","unit_price":1700}` | The card price is no longer the one the guest saw (`unit_price` is `null` when there is none now). Nothing was stored: the website shows the new price and sends again with it and a new `client_ref`. |
| 409 | `{"error":"terms_changed"}` | `terms_version` is not the current one. Nothing was stored: the website reads the catalogue again and shows the terms again. |
| 409 | `{"error":"unavailable"}` | The option is no longer sold online. |
| 400 | `{"error":"invalid_request","issues":[{"field","message"}]}` | Not JSON, not the contract, or against the house's rules: `option_id`, `date` (too close to the departure, in the past, or beyond the window), `travellers`, `name`, `email`, `phone`, `note`, `unit_price`, `terms_version`, `agree`, `return_url`. |
| 401 | `{"error":"unauthorized"}` | Missing, malformed, unknown or revoked key. Checked before the body is read. |
| 413 | `{"error":"payload_too_large"}` | Body over 16 KB. |
| 429 | `{"error":"rate_limited"}` | More than **20 trip bookings through this key in any hour**. |
| 503 | `{"error":"not_configured"}` | The house sells no trips online, or its payment company is not set up on this server. A `client_ref` already received is still answered with 200, except one that still waits for its first payment page: none is opened any more, and that booking runs out by itself with nothing held. |
| 500 | `{"error":"server_error"}` | Anything unexpected. The website may resend with the same `client_ref`. |

### `GET {SHADOW_API_URL}/api/public/trip-bookings/{id}`

Where a trip booking stands, for the website's page the payment page sends the guest back to: `200` with the receipt as it stands now. `404 {"error":"not_found"}` for an id that is not a trip booking of the key's property. `401` as above. The payment company's message usually arrives before the guest is back; the website asks again every few seconds while the booking is `pending`, and every minute or so while it is `held`.

### The receipt

```json
{
  "id": "uuid",
  "reference": "HOJ-T7K3M9",
  "status": "pending",
  "test": false,
  "trip": {
    "kind": "bus", "from": "Vientiane", "to": "Vang Vieng", "label": "Minivan",
    "date": "2026-12-20", "pickup": "08:30", "departs": "09:00", "arrives": "11:00", "arrives_days": 0,
    "pickup_place": "House of Jars reception", "travellers": 2
  },
  "money": {
    "currency": "USD", "unit_price": 1600, "total": 3200, "charged": 0, "refunded": 0,
    "desk": { "amount": 200000, "currency": "LAK" }
  },
  "payment": { "url": "https://…", "expires_at": "ISO" },
  "answer_by": null,
  "decline": null
}
```

The trip and the prices are the ones the guest booked, kept as they were. The receipt never carries the guest's name, email or phone. Instants (`payment.expires_at`, `answer_by`) are ISO 8601 with an offset, as the database prints them (`2026-12-14T04:00:00+00:00`).

| `status` | Means | Also set |
| --- | --- | --- |
| `pending` | Stored; the guest has not finished the payment page yet. | `payment` (`url` may be `null`), until `payment.expires_at`. |
| `held` | The card is held, not charged. The team is checking the seat. | `answer_by`: when the team's answer is due (ISO). `payment` is `null` from here on. |
| `confirmed` | The seat is confirmed and the card charged. | `money.charged` is the amount taken. |
| `declined` | The team could not get the seat. The hold was let go; nothing was charged. | `decline`: `{ "reason": "full" \| "not_running" \| "other", "note": "string or null", "suggest": { "option_id": "uuid", "date": "YYYY-MM-DD" } \| null }`. `suggest` is another departure the team offers: the website links to its form with it chosen. |
| `expired` | The payment page was not finished in time. Nothing was held. | |
| `lapsed` | The team did not answer in time. The hold was let go; nothing was charged. | |
| `refunded` | Confirmed, then all the money was given back (the bus company cancelled). | `money.refunded`. A part given back keeps `confirmed` with `money.refunded` above 0. |

`pending` ends as `held` or `expired`. `held` ends as `confirmed`, `declined` or `lapsed`. `confirmed` may end as `refunded`. Nothing else changes.

## Limits on both sides

| Where | Limit |
| --- | --- |
| Shadow, catalogue lookups per key | **600 in any hour**. The website caches the answer for 60 seconds. |
| Website, catalogue lookups for what it publishes | one each time the trips page, `/llms.txt` or `/llms-full.txt` is built: with the site, then about every 10 minutes each (the rides are in the page's HTML and in those two files) |
| Shadow, trip bookings per key | **20 in any hour** (counted from the bookings stored). A repeat of a `client_ref` is answered from the stored booking. |
| Shadow, body size | 16 KB |
| Website, new trip bookings per client (an IPv4 address or IPv6 /64) | at most 3 in any hour and 6 in any day |
| Website, trip bookings per server instance | at most 20 in any hour |

## The payment company's messages

`POST {SHADOW}/api/trips/payments/{provider}/webhook` (`stripe` or `testbank`): the payment company tells Shadow that a card was held, a payment page lapsed, a hold was let go, a charge went through or money was given back. Its signature is the authentication. For Stripe, add this address as a webhook endpoint in the Stripe dashboard with the events `checkout.session.completed`, `checkout.session.expired`, `payment_intent.canceled`, `payment_intent.succeeded`, `charge.refunded` and `charge.dispute.created`, and put its signing secret in `STRIPE_WEBHOOK_SECRET`. Choose **Snapshot** payloads (Stripe's dashboard may offer Thin ones first; a thin event carries no object and Shadow ignores it) and the API version `2026-11-18.endive`, the one Shadow asks Stripe with (`lib/trips/pay/stripe.ts`). The same Stripe account may serve other products: Shadow only acts on payments it made itself (they carry `metadata.shadow_trip`), and anything else listening on that account should likewise leave payments carrying `shadow_trip` alone.

## Try it

```bash
curl -s "$SHADOW_API_URL/api/public/trips" -H "Authorization: Bearer $SHADOW_INQUIRY_KEY"

curl -s -X POST "$SHADOW_API_URL/api/public/trip-bookings" \
  -H "Authorization: Bearer $SHADOW_INQUIRY_KEY" -H "Content-Type: application/json" \
  -d '{"client_ref":"3f0a1c2e-5b6d-4e7f-8a9b-0c1d2e3f4a5b","option_id":"<an option id from the catalogue>","date":"2026-12-20","travellers":1,"name":"Test Guest","email":"test@example.com","phone":null,"staying":null,"note":null,"unit_price":<its price>,"terms_version":"<the catalogue terms.version>","agree":true,"return_url":"https://www.houseofjars.la/trips/booking"}'
```
