# House of Jars

The website of House of Jars Hostel, a calm dorm hostel in Ban Anou, central Vientiane. It lives at [www.houseofjars.la](https://www.houseofjars.la).

Every page is static HTML. Small APIs sit behind it: **Shadow**, the house's AI concierge (Claude); the **message form**, which forwards messages to Shadow Check-in, the system the house uses to run the front desk; and **online booking**, which shows free beds and sends booking requests to Shadow Check-in for the team to confirm (the guest pays at the house).

## Run it

Node 22 (see `.nvmrc`).

```bash
npm ci
cp .env.example .env.local   # optional: without keys the site works and both features fall back to contact details
npm run dev                  # http://localhost:3000
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build and server |
| `npm run lint` | ESLint (Next.js core web vitals and TypeScript rules) |
| `npm run typecheck` | Generates Next's route types, then `tsc --noEmit` (strict) |
| `npm test` | Vitest unit tests |
| `npm run content:check` | Lists every fact the house has not confirmed yet (`-- --strict` fails if any remain) |
| `npm run shadow:profile` | Rebuilds the house profile for Shadow Check-in |
| `npm run shadow:walk` | Rebuilds the [private walkthrough for Shadow](docs/CONTENT.md#the-private-walkthrough-for-shadow) from the house model |
| `npm run smoke` | Browser smoke test against a running server (see below) |
| `npm run fake-shadow` | A stand-in for Shadow Check-in's public API on port 4010, to try online booking locally ([docs/BOOKING_API.md](docs/BOOKING_API.md)) |
| `npm run indexnow` | After a deploy: tells Bing and the other IndexNow search engines which pages changed (see [docs/SEO.md](docs/SEO.md)) |
| `npm run menu:pdf` | Makes the café menu card's two PDFs in Chromium from the card the menu page shows, holds them to it (its words and prices, fonts, colours, fit, tags and paper edges), then writes them to `public/menu/` and review sheets to `film-frames/menu/` (`-- --only office\|shop` for one, `-- --check` to compare a fresh build with the committed files and write nothing) |
| `npm run social -- house-rules` | Builds a social piece from `scripts/social/pieces/` in Chromium and ffmpeg: a 9:16 silent film, an email GIF and 4:5 still cards (`--only video\|gif\|still` for one format, `--check` to hold every output to the piece's spec: reading time, safe zones, a seamless loop, fonts, colour, the files' formats) |

The film, its cover, the still cards and the post's caption and alt texts go to `social/{piece}/` (not served by the site); the email GIF (the `@2x` file ships; the exact `<img>` tag for the email is in the post file), its 1x fallback and a still of its first frame go to `public/email/`. A test fails when the post file no longer matches the piece's facts in `content/`: rebuild and commit every output then. Frames and review sheets (a contact sheet, the safe zones, the GIF's key frames, the cards side by side) go to `film-frames/social/{piece}/`, which git ignores.

### Printing the menu

The menu page links two PDFs of the café's menu card, front then back, made by `npm run menu:pdf` from the same card the page shows (`components/menu/MenuFaces.tsx`), in the house's own Figtree, embedded:

- `public/menu/house-of-jars-menu-a4.pdf` (at `/menu/house-of-jars-menu-a4.pdf`) is for any office printer: A4, with the orange inside an 8 mm white mat, since office printers can't print to the edge. Print it at actual size (100%), on both sides of the paper; nothing has to line up through it.
- `public/menu/house-of-jars-menu-a4-bleed.pdf` (at `/menu/house-of-jars-menu-a4-bleed.pdf`) is for a print shop: pages of 216 × 303 mm, the A4 trim with 3 mm of bleed on every side, the orange running to the edge, and the trim and bleed set in the file (TrimBox and BleedBox), with no crop marks, since shops add their own.

Chromium writes sRGB colour only, with no CMYK or PDF/X, so the shop converts the colours: ask it for a printed proof of the orange, held next to a current card, before a full run. The site's own print of `/menu` prints both sides too, but embeds its variable Figtree as Type 3 fonts; for a file to send, use the PDFs.

The engine needs a full Chromium at `CHROMIUM_PATH` (default `/opt/pw-browsers/chromium`): the headless shell has no PDF viewer, which it uses to check each page's edges. A run writes nothing unless every check passes, and the same card always makes the same bytes, so a rebuild with nothing changed leaves git clean. `film-frames/menu/` (ignored by git) gets each page at 150 dpi and `compare.png`, the new card beside the team's photographs of today's (`photos/menus/`).

### Changing a price

1. Edit `content/menu.ts`, `menu.asOf` included (the PDFs carry it as their date; the card never shows it).
2. Run `npm run menu:pdf`.
3. Look at the pages in `film-frames/menu/`.
4. Commit `content/` and `public/menu/` together.

Until the PDFs are made again, `npm test` fails, naming the file, the page and the line that is out of date (`scripts/menu-pdf/menu-pdf.test.ts`); a change to what the card is drawn from (its components and stylesheets, the colours, the mark, the icons) fails it too, by the fingerprint each PDF carries in its Keywords (`scripts/menu-pdf/fingerprint.ts`). `next build` never waits on the PDFs.

### Smoke test

```bash
npm run build && npm run start -- -p 3000
BASE_URL=http://localhost:3000 npm run smoke   # in a second terminal
```

It visits every page, guides included, at 390 × 844 and 1440 × 900 in light and dark mode and checks the status code, console errors, a single `h1`, the title, canonical and Open Graph tags, sideways scrolling, and the page's JSON-LD (valid against the schema.org types the site uses, and stating no fact that isn't firm). It checks the sitemap, `llms.txt`, `llms-full.txt`, the logo and the IndexNow key file, that a `/book?check_in=…` link fills in the form, then opens Shadow and tries the message form. Without Shadow Check-in, `/book` must offer only the booking sites and the team's contact details. Screenshots go to `./screenshots` (git-ignored). It drives the Chromium at `CHROMIUM_PATH` (default `/opt/pw-browsers/chromium`) through `playwright-core` and never downloads a browser.

To walk online booking too, build and start the site against a fake Shadow Check-in that the smoke test runs itself (`test/fake-shadow.ts`, its rooms and rates are test fixtures):

```bash
export SHADOW_API_URL=http://127.0.0.1:4010 SHADOW_INQUIRY_KEY=sck_fakeShadowCheckinKeyForLocalTestsOnly000000
npm run build && npm run start -- -p 3000
BASE_URL=http://localhost:3000 FAKE_SHADOW_PORT=4010 npm run smoke   # in a second terminal, same variables
```

It then books on a phone (light and dark) and a desktop, choosing the dates by keyboard, checks what the fake received, and tries beds taken while booking (409), a price that changes while booking (409 `price_changed`), a request Shadow takes without holding beds, booking closed (503) and a busy line (429). It also checks Shadow's free-beds card at 390 and 1440 px in light and dark: the smoke test doesn't fake Claude, so the chat window gets a canned reply carrying a card, which must show the stay and its rooms, and **Book these dates** must open the booking form at those dates. (The server side, a Claude that calls `check_availability` against a fake Shadow Check-in, is covered by the unit tests in `lib/concierge/`.) In both builds it follows dated `/book` links without a reload, as Shadow's replies do. Start the site afresh for each run: its own booking limits would still count the last run's bookings. Against a real Shadow Check-in it books nothing and sends nothing.

## Environment

All optional. See `.env.example`.

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical URLs, sitemap, Open Graph. Defaults to the house's domain, `https://www.houseofjars.la` (the bare `houseofjars.la` redirects there). |
| `SHADOW_CONCIERGE_KEY` | With `SHADOW_API_URL`, send validated conversation history to Shadow Check-in’s guest AI. This takes priority over a local model key. The account selects the property and applies its guest budget. On failure, answer from the local FAQ. This key cannot submit bookings or inquiries. |
| `ANTHROPIC_API_KEY` | Optional standalone concierge when account mode is off. Without it the chat matches common questions to the public FAQ used for the Shadow house profile. Unrecognized questions get team contacts and the chat stays open. This mode has no live lookups or message drafts. |
| `CONCIERGE_MODEL` | The Claude model for Shadow. Defaults to `claude-opus-5`. |
| `CONCIERGE_DAILY_TOKEN_BUDGET` | Shadow's daily spending ceiling per server instance, in input-token equivalents. Defaults to 1,000,000 (about US$5 a day at Claude Opus 5 list prices); `0` keeps Shadow resting. |
| `SHADOW_API_URL`, `SHADOW_INQUIRY_KEY` | Shadow Check-in's address and the property's inbound key: where messages and booking requests go. With both, `/book` offers online booking and Shadow, the concierge, can check free beds (read when the site is built: redeploy after setting them). Without both, `/api/inquiry`, `/api/availability` and `/api/booking` answer `503`, and `/book` shows the booking sites and the team's contact details (no message form: nothing could send it), and the booking card offers WhatsApp. The same two switch on booking a trip seat by card on `/trips` ([docs/TRIPS_API.md](docs/TRIPS_API.md)), shown only while Shadow Check-in sells trips online; without them `/api/trips` answers `{"online":false}` and `/api/trips/booking` `503`. |
| `BOOKING_TEST_PAYMENTS` | `on` lets `/book` offer payments to Shadow Check-in's test bank and `/trips` offer trips whose catalogue says `"test": true` (no money moves). For a preview or a demo only: leave it unset on the live site. |
| `SHADOW_STATS_KEY`, `SITE_STATS` | A Shadow Check-in key (Settings → Website) the site uses only to count visits and talks with Shadow for the house's numbers (Insights › Website; `docs/INQUIRY_API.md`, "Website counts"), with `SHADOW_API_URL`. Unset, the site counts with `SHADOW_INQUIRY_KEY` when that is set. With `SHADOW_API_URL` and `SHADOW_STATS_KEY` alone, the site counts while online booking and the message form stay off. It counts in production and off Vercel, never on a preview; `SITE_STATS=off` stops it. |
| `SHADOW_APP_URL` | Where the team signs in to Shadow Check-in. Read at build time; when set (https only), the footer shows a small "Team sign in" link, otherwise it is hidden. |
| `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` | Verification tags for Google Search Console and Bing Webmaster Tools. Read at build time; unset, no tag. |
| `INDEXNOW_KEY` | The IndexNow key the site serves at `/indexnow-key.txt` (404 until set) and `npm run indexnow` uses. |

## How it is built

- **Next.js 16** (App Router, React 19, TypeScript strict), plain CSS with custom-property tokens and CSS Modules. Fonts are self-hosted from `@fontsource`: Figtree, with Noto Sans Lao for Lao (`app/fonts.ts`).
- **Content** lives in `content/*.ts`, one typed source of truth for the pages, JSON-LD, `/llms.txt` and Shadow's knowledge. Every fact carries `confirmed` and `source`; nothing unconfirmed is dressed up as certain, and unknowns are left out. See [docs/CONTENT.md](docs/CONTENT.md).
- **Brand and art**: the brand kit is in `brand/` (logos, icons, `tokens.json`; see `brand/README.md`), and `app/globals.css` carries its tokens. The arch mark (`components/brand/mark-shape.ts`, also `public/brand/mark.svg` and `app/icon.svg`) is drawn once per page as a symbol, with the arch outline as the clip path that frames photographs. The house's own photographs are web copies in `public/photos/`, listed with their alt text and captions in `content/photos.ts` (originals in `photos/`). Where there is no photograph yet, the illustration set in `public/art/` (listed in `components/art/drawings.ts`) stands in; photographs and drawings share `components/PhotoFrame.tsx`, and each drawing carries its own night colours. The Open Graph images (`lib/og.tsx`) set the mark, the page title and a dorm photo in the arch. `/the-house` shows the house in section with numbered notes (`components/house/`), labelled as an illustration until the real layout is known. Shadow is drawn flat in SVG (`components/shadow/`) everywhere except the home page's "Ask Shadow" section, which keeps the 3D mascot. Pages cross-fade with React's `<ViewTransition>` (`app/layout.tsx`); budgets: the hero photo and each page header's drawing are the only images loaded with priority, and about 20 kB of inline SVG per page at most.
- **Shadow** (`lib/concierge/`, `app/api/concierge`): the chat window (`components/concierge/`) loads only when a guest first opens it. The route validates the conversation, rate-limits per IP, and streams Claude's reply as newline-delimited JSON. It uses the official `@anthropic-ai/sdk` with adaptive thinking at low effort, a cached system prompt built from the content layer (the tools and that prompt are the cached prefix; today's date in Vientiane follows in a small uncached block, so Shadow can work out "next Friday"), and server-side refusal fallbacks. Neither of Shadow's tools can change anything:
  - `prepare_inquiry` sends nothing: it turns what the guest said into a draft, signed by the server, that the chat window shows in full. Only the guest's own Send, after ticking the privacy box for that message, delivers it (`POST /api/concierge/send`), and the server sends exactly that draft, through the same code as the booking form, with no model call.
  - `check_availability` (`lib/concierge/availability.ts`), offered only with online booking, only reads. Its input is checked with zod, then the stay goes through the booking form's own lookup (`findAvailability` in `lib/booking/handler.ts`): the same checks and booking window, the same 60-second cache and the same lookup limits, counted against the guest's own address. Claude reads each room type's name, kind, fewest free beds and whether it can be booked, or why the stay can't be (past, too long, outside the window, fully booked, booking closed...), never a price; limits and failures come back as results Claude relays. When something can be booked, the server builds a card from Shadow Check-in's own answer, never from Claude's words, with a **Book these dates** link to `/book?check_in=…&check_out=…&guests=…`. Shadow says what is free and points to it, without promising a bed: nothing is held until the guest sends a booking request.

  The server signs each of Shadow's replies; the browser sends the signature back with the reply, and only signed replies reach Claude again as Shadow's own words, so a guest can't forge earlier turns. An unpublished amount in a reply triggers a replacement with the approved direct rate and links to Booking.com and Agoda (and the booking page, with online booking). Spend has a hard ceiling: `max_tokens` is 2,048 per call, a conversation gets at most 20 guest messages, a guest message at most three tool calls (a fourth is turned away with a tool error Claude explains), and each call reserves its worst case from a daily budget per server instance (`lib/concierge/budget.ts`) before it starts; when the budget is spent Shadow "rests" until midnight in Vientiane and the chat window shows the team's WhatsApp and email.
- **Inquiries** (`lib/inquiry/`, `app/api/inquiry`): validated with zod against the contract in [docs/INQUIRY_API.md](docs/INQUIRY_API.md), then forwarded server-side to Shadow Check-in with the property's key.
- **Online booking** (`lib/booking/`, `app/api/availability`, `app/api/booking`, `components/book/BookingFlow.tsx`): the website side of the booking contract in [docs/BOOKING_API.md](docs/BOOKING_API.md). `/book` becomes a step-by-step booking ticket (an accessible date-range calendar on the house's days in Vientiane, the free beds each night, prices only when Shadow Check-in returns them, the guest's details, a review, then a reference and what happens next). Availability is cached for 60 seconds per query; both routes are rate-limited strictly inside Shadow Check-in's limits. The form's JavaScript is its own chunk (`components/book/OnlineBooking.tsx`), fetched on `/book` only when online booking is on; without Shadow Check-in the page is the booking sites and the team's contact details.
- **Trips by card** (`lib/trips/`, `app/api/trips`, `app/api/trips/booking`, `app/api/trips/booking/[id]`, `components/trips/`, `app/trips/booking`): the website side of [docs/TRIPS_API.md](docs/TRIPS_API.md). While Shadow Check-in's catalogue says the house sells trips online (and, in test mode, only with `BOOKING_TEST_PAYMENTS=on`), the trips page gains two blocks around its message form, which stays where it was. Above it, "Rides and prices" (`RideMenu.tsx`): every ride by region, and inside each ride its departures with their times, the cash price at reception and the card price in dollars. Below it, the quieter "Book a seat by card" block (`TripBooking.tsx`): a place, a departure, then the date, the travellers, the guest's details, the house's terms and a button that holds the seat. "Book by card" on a departure in the menu chooses it in the block, and `/trips?option=<id>&date=YYYY-MM-DD&travellers=N#card` opens the page with it chosen. The menu is in the page's HTML: the page is built with the rides (`lib/trips/published.ts`) and built again about every ten minutes (`revalidate = 600`), and each visit then asks `GET /api/trips` (`TripsLive.tsx`), whose answer is the truth from then on: a price that changed shows, and when trips aren't sold by card the menu and the block both go. The block takes money, so it is never in the built page. `GET /api/trips` is the catalogue (cached 60 seconds, `{"online":false}` in every off case); `POST /api/trips/booking` forwards the guest's booking with the website's own `return_url` (`/trips/booking`; the browser never sends one), at most 3 an hour and 6 a day per guest and 20 an hour per instance; `GET /api/trips/booking/{id}` is where a booking stands. The guest pays on the payment company's hosted page (`window.location.assign`, no payment script on this site) and comes back to `/trips/booking?trip=<id>`, a page left out of the sitemap and search (`noindex`) that follows the booking from held to confirmed (with the ticket), declined, expired, lapsed or refunded. The block's JavaScript is its own chunk (`components/trips/TripCard.tsx`). The same rides are published for search engines and AI assistants: [docs/SEO.md](docs/SEO.md), "Rides for search engines and AI assistants".
- **Rate limits** are in-memory token buckets and sliding windows (`lib/rate-limit.ts`) keyed on the client's IPv4 address or IPv6 /64. Inquiries from the form and from Shadow share one gate (`lib/inquiry/gate.ts`) that stays strictly inside Shadow Check-in's 30-an-hour limit for the website's key; booking requests and availability lookups have their own (`lib/booking/limits.ts`). The numbers on both sides are in [docs/INQUIRY_API.md](docs/INQUIRY_API.md) and [docs/BOOKING_API.md](docs/BOOKING_API.md). On serverless hosting each instance keeps its own buckets; if abuse becomes a problem, move them to a shared store such as Redis. The API routes accept only JSON from the site's own pages (`rejectCrossSite` in `lib/http.ts`).
- **Security headers** (`next.config.ts`): a Content-Security-Policy that keeps every page static (Next's "without nonces" variant: inline scripts allowed, everything else only from this site, no framing, no plugins), HSTS, nosniff, Referrer-Policy, Cross-Origin-Opener-Policy and Permissions-Policy.
- **Search and AI assistants** ([docs/SEO.md](docs/SEO.md)): every fact is in the server-rendered HTML. Each page carries one JSON-LD graph (`lib/structured-data.ts`: the WebSite, the Hostel, the page and its breadcrumbs) built only from firm facts (`content/certainty.ts`), checked against schema.org by `test/schema-org.ts`. Answer-first guides live in `content/guides.ts` and render at `/guides/…`. Titles and descriptions are in `lib/site.ts`, the full page list with dates in `lib/pages.ts` (sitemap `lastmod`). `app/robots.ts` welcomes search and AI crawlers; `/llms.txt` and `/llms-full.txt` (`lib/llms.ts`) give assistants the same content as text; `/book?check_in=…&check_out=…&guests=…` fills in the message form; IndexNow and search-engine verification come from env.

No card details are taken on the site: guests book on `/book` and pay at the house (or on the payment company's page where Shadow Check-in offers it), on Booking.com or Agoda, or by talking to the team; a trip seat booked by card on `/trips` is paid on the payment company's hosted page, and paying cash at the desk costs less.
