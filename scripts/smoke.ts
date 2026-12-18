/**
 * Smoke test against a running production build:
 *
 *   npm run build && npm run start -- -p 3000     # in one terminal
 *   BASE_URL=http://localhost:3000 npm run smoke  # in another
 *
 * To walk the booking form too, build and start the site against a stand-in
 * for Shadow Check-in that this test runs itself (test/fake-shadow.ts):
 *
 *   export SHADOW_API_URL=http://127.0.0.1:4010 SHADOW_INQUIRY_KEY=sck_fakeShadowCheckinKeyForLocalTestsOnly000000
 *   npm run build && npm run start -- -p 3000
 *   BASE_URL=http://localhost:3000 FAKE_SHADOW_PORT=4010 npm run smoke
 *
 * Visits every page, guides included, on a phone (390 x 844) and a desktop
 * (1440 x 900), in light and dark, and checks the HTTP status, console
 * errors, exactly one h1, the title, canonical and Open Graph tags,
 * sideways scrolling, and the page's JSON-LD: one graph, valid against the
 * schema.org types the site uses (test/schema-org.ts), describing this page,
 * and stating no fact that isn't firm (content/certainty.ts). Also the
 * sitemap, robots.txt, llms.txt, llms-full.txt, the logo and the IndexNow key
 * file, the security headers, and that the API routes refuse cross-site
 * posts. Then it opens Shadow's window, checks that a /book link fills in the
 * dates and guests, and tries the booking form. Without API keys Shadow must
 * answer from the guest FAQ, and /book must offer booking
 * direct (the stay written out for WhatsApp and email), those contact
 * details and the booking sites, and no form that could never send. Against the fake Shadow
 * Check-in it walks online booking on a phone and a desktop (dates by
 * keyboard, beds, details, review, confirmation), then beds taken while
 * booking (409), a price that changes while booking (409 price_changed, then
 * the guest agrees to the new total), a request Shadow takes without holding
 * its beds, booking closed (503) and a busy line (429), and sends the message
 * form. In both, a dated /book link followed without a reload (as Next.js
 * follows the links in Shadow's replies), from another page and from /book
 * itself, must fill in the forms. With online booking, Shadow's free-beds
 * card is checked too, from a canned reply (this test doesn't fake Claude):
 * its stay, its rooms, and Book these dates opening /book at those dates.
 * Trips by card (docs/TRIPS_API.md): without Shadow Check-in /trips shows
 * no rides menu and no card block; against the fake it shows the menu of
 * rides with both prices first, the message form, then the card block, and
 * Book by card on the menu chooses that departure in the block. A guest
 * books a seat on a phone (from the menu) and a desktop (from the block's own
 * list: place, departure, date, travellers, details, terms, Hold my seat),
 * passes the fake payment page and comes back to /trips/booking held, then
 * confirmed once the fake's team confirms; a price that changes while
 * booking (409 price_changed, then the guest holds the seat at the new
 * price); an unknown booking; and a catalogue in test mode, which the site
 * (without BOOKING_TEST_PAYMENTS) must not offer. The door for AI assistants
 * (/api/mcp) offers its two rides tools only then, and answers from the same
 * rides.
 * Against a real Shadow Check-in nothing is sent (no test bookings or
 * inquiries reach the team). Screenshots are saved to ./screenshots.
 *
 * It also takes the acceptance evidence of docs/DESIGN.md §1, so a reviewer
 * can check the screenshots against it: the home page's HTML and script
 * budgets; the hero's first screen at 390 x 844, 1440 x 900 and a laptop's
 * 1366 x 768 (hero-*.png); the house story's shots, placed by its own cues,
 * from the street front to the curtain closed at the very end, which must
 * match the rest frame (theatre-*.png); every page with Motion: Still, with
 * no splash and nothing animating (still-*.png); and every page with the
 * site's theme chosen against the device's (light-on-dark-*.png,
 * dark-on-light-*.png).
 *
 * The café menu card has checks of its own (docs/DESIGN.md §10.14): on a
 * phone, in Day and Evening, its sides turn over by the plates, by the card's
 * own "on the other side" and by a hash, the hidden side waiting with
 * hidden="until-found"; under Still the turn is a swap; it reads without
 * JavaScript, side by side on a desktop and on paper; nothing shifts as it
 * loads; its scripts stay within MENU_JS_BUDGET; and its two PDFs are served,
 * readable and linked (menu-cafe-*.png).
 *
 * Start the site afresh for each run against the fake: the site's own limits
 * (per server instance, 10 booking requests at once, then one every 6
 * minutes) would still count the last run's bookings.
 *
 * Uses the Chromium at CHROMIUM_PATH (default /opt/pw-browsers/chromium)
 * and never downloads a browser.
 */
import { mkdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright-core";
import sharp from "sharp";
import { content } from "../content";
import { isFirm } from "../content/certainty";
import { photos } from "../content/photos";
import { policies } from "../content/stay";
import { formatMoney } from "../lib/booking/flow";
import { encodeEvent, type AvailabilityCard, type ConciergeEvent } from "../lib/concierge/protocol";
import { addDays, formatDay, houseToday, nightsBetween } from "../lib/dates";
import { dateWindow } from "../lib/inquiry/dates";
import { collectFacts, factsMentionedIn } from "../lib/content-audit";
import { EDITION_LIST, PDF_TITLE } from "../lib/menu/print-spec";
import { MOTION_KEY } from "../lib/motion/prefs";
import { metaTitle, sitePages } from "../lib/pages";
import { siteUrl } from "../lib/site";
import { SPLASH_KEY, THEME_KEY, themeColor } from "../lib/theme";
import { FAKE_ROOMS, FAKE_SHADOW_KEY, FAKE_TRIP_ROUTES, startFakeShadow, type FakeRoom, type FakeShadow } from "../test/fake-shadow";
import { typesOf, isA, validateJsonLd } from "../test/schema-org";
import { readPdf } from "./menu-pdf/pdf";

const base = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const executablePath = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";
const outDir = "screenshots";
const fakeShadowPort = process.env.FAKE_SHADOW_PORT ? Number(process.env.FAKE_SHADOW_PORT) : null;

interface Viewport {
  readonly name: string;
  readonly width: number;
  readonly height: number;
}
const viewports = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const satisfies readonly Viewport[];
/** A common laptop screen, shorter than the desktop's: the hero's first screen must hold there too. */
const laptop: Viewport = { name: "laptop", width: 1366, height: 768 };
const schemes = ["light", "dark"] as const;
type Scheme = (typeof schemes)[number];

/** Acceptance budgets (docs/DESIGN.md §1.6), in bytes: the home page's HTML as served, and its scripts gzipped. */
const HOME_HTML_BUDGET = 150_000;
const HOME_JS_BUDGET = 200_000;
/**
 * /menu's scripts, gzipped, as budgets() measures them: 161,689 bytes before
 * its card turned over (measured on the production build of 11 October 2026),
 * plus 3 kB for the card's island, MenuCard.tsx and turn.ts (§10.14).
 */
const MENU_JS_BUDGET = 161_689 + 3_072;

/** Every page as the running build names it: /book is named for online booking when the build has it. */
function routesFor(online: boolean) {
  return [
    ...sitePages(online).map((page) => ({
      name: page.path === "/" ? "home" : page.path.slice(1).replaceAll("/", "-"),
      path: page.path,
      title: metaTitle(page),
      status: 200,
    })),
    { name: "not-found", path: "/this-page-does-not-exist", title: null, status: 404 },
  ];
}
type Route = ReturnType<typeof routesFor>[number];

const softFacts = collectFacts(content, "content").filter((found) => !isFirm(found.fact));

const failures: string[] = [];
let checks = 0;
function check(ok: boolean, label: string) {
  checks++;
  if (!ok) failures.push(label);
}

const trimSlash = (url: string | null) => url?.replace(/\/+$/, "") ?? null;

let visitor = 0;

/** A visitor's own choices, kept in their browser as the site keeps them (lib/theme.ts, lib/motion/prefs.ts). */
interface Choices {
  /** Day or Evening chosen on the site, whatever the device's colour scheme. */
  theme?: Scheme;
  /** Motion: Still. */
  still?: boolean;
  /** Past the visit's first page, so no logo splash. */
  skipSplash?: boolean;
}

/**
 * Opens a page and records console errors, except responses the test expects
 * (e.g. a 503 from an API). Each visitor comes from its own address (the site
 * reads X-Forwarded-For when no proxy sets it), so the site's limits per
 * client apply to each walk on its own.
 */
async function open(browser: Browser, viewport: Viewport, scheme: Scheme, choices: Choices = {}) {
  visitor += 1;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    colorScheme: scheme,
    extraHTTPHeaders: { "x-forwarded-for": `198.51.${100 + Math.floor(visitor / 250)}.${visitor % 250}` },
  });
  // Before any of the site's scripts run, as if the visitor had chosen these on an earlier page.
  await context.addInitScript(
    ({ keys, theme, still, skipSplash }) => {
      try {
        if (theme) localStorage.setItem(keys.theme, theme);
        if (still) localStorage.setItem(keys.motion, "still");
        if (skipSplash) sessionStorage.setItem(keys.splash, "1");
      } catch {
        // Storage blocked: the site falls back to Auto, Full and its splash.
      }
    },
    { keys: { theme: THEME_KEY, motion: MOTION_KEY, splash: SPLASH_KEY }, ...choices },
  );
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page, errors };
}

/**
 * Scrolls through once so lazy images load, waits for them, then lets the
 * hero animation finish. Images the page doesn't show (a drawing hidden on
 * phones) never load, by design, so they are not waited for.
 */
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    // No named functions in here: tsx would wrap them in a helper the browser doesn't have.
    const shown = [...document.images].filter((image) => !image.complete && image.checkVisibility());
    await Promise.race([
      Promise.all(shown.map((image) => image.decode().catch(() => null))),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]);
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
}

async function visit(browser: Browser, route: Route, viewport: Viewport, scheme: Scheme) {
  const { context, page, errors } = await open(browser, viewport, scheme);
  const label = `${route.path} (${viewport.name}, ${scheme})`;
  const response = await page.goto(base + route.path, { waitUntil: "networkidle" });
  check(response?.status() === route.status, `${label}: HTTP ${response?.status()}, expected ${route.status}`);
  await settle(page);

  const found = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelectorAll("h1").length,
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => node.textContent ?? ""),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
    ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? null,
    // The house's real photographs (public/photos/), however the image optimiser spells their address.
    realPhotos: [...document.images].filter((image) => /(^|\/|%2F)photos(\/|%2F)/.test(image.currentSrc || image.src)).length,
  }));

  // The browser logs the 404 response of the not-found page itself.
  const unexpected = errors.filter((error) => !(route.status === 404 && error.includes("404")));
  check(unexpected.length === 0, `${label}: console errors: ${unexpected.join(" | ")}`);
  check(found.h1 === 1, `${label}: ${found.h1} h1 elements, expected 1`);
  check(found.overflow <= 0, `${label}: scrolls sideways by ${found.overflow}px`);
  // The home page previews three photographs from the booking gallery.
  if (route.path === "/book") check(found.realPhotos >= 9, `${label}: ${found.realPhotos} real photographs, expected the 9 of "Real photos"`);
  else if (route.path === "/") check(found.realPhotos === 3, `${label}: ${found.realPhotos} real photographs, expected 3`);
  else if (route.path === "/arrival") {
    check(found.realPhotos === 1 && await page.getByAltText(photos.entrance.alt, { exact: true }).count() === 1, `${label}: expected the entrance photo`);
  } else check(found.realPhotos === 0, `${label}: ${found.realPhotos} real photographs on a page that should show only drawings`);
  if (route.status === 200) {
    const expected = trimSlash(new URL(route.path, `${siteUrl}/`).toString());
    check(found.title === route.title, `${label}: title "${found.title}", expected "${route.title}"`);
    check(trimSlash(found.canonical) === expected, `${label}: canonical ${found.canonical}, expected ${expected}`);
    check(Boolean(found.ogImage), `${label}: no og:image`);
    checkJsonLd(label, found.jsonLd, new URL(route.path, `${siteUrl}/`).toString());
  } else {
    check(found.jsonLd.length === 0, `${label}: structured data on a page that doesn't exist`);
  }

  await page.screenshot({ path: `${outDir}/${route.name}-${viewport.width}-${scheme}.png`, fullPage: true });
  await context.close();
}

/** One JSON-LD graph, valid schema.org, about this page, with no fact stated that isn't firm. */
function checkJsonLd(label: string, scripts: string[], url: string) {
  check(scripts.length === 1, `${label}: ${scripts.length} JSON-LD scripts, expected 1`);
  let data: unknown;
  try {
    data = JSON.parse(scripts[0] ?? "");
  } catch {
    check(false, `${label}: JSON-LD does not parse`);
    return;
  }
  const problems = validateJsonLd(data);
  check(problems.length === 0, `${label}: JSON-LD: ${problems.join("; ")}`);
  const graph = ((data as { "@graph"?: unknown[] })["@graph"] ?? []) as Record<string, unknown>[];
  const webpages = graph.filter((node) => typesOf(node).some((type) => isA(type, "WebPage")));
  check(webpages.length === 1 && webpages[0]!.url === url, `${label}: JSON-LD does not describe ${url}`);
  const soft = factsMentionedIn(scripts[0] ?? "", softFacts).map((found) => found.path);
  check(soft.length === 0, `${label}: JSON-LD states facts that aren't firm: ${soft.join(", ")}`);
}

/**
 * A /book link fills in the message form, as llms.txt tells assistants; the form is named for them. Without
 * online booking the link fills in booking direct instead: the stay, written out for WhatsApp and email.
 */
async function bookingLink(browser: Browser, mode: BookingMode) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  const { earliest } = dateWindow();
  const day = (offset: number) => new Date(Date.parse(`${earliest}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
  const [checkIn, checkOut] = [day(10), day(13)];
  await page.goto(`${base}/book?check_in=${checkIn}&check_out=${checkOut}&guests=2#message`, { waitUntil: "networkidle" });
  if (mode === "off") {
    const direct = page.locator("#message");
    check(await direct.getByRole("heading", { name: "Send your dates" }).isVisible(), "booking link: no Send your dates section");
    const whatsapp = (await direct.getByRole("link", { name: /^Ask about availability on WhatsApp/ }).getAttribute("href")) ?? "";
    const email = (await direct.getByRole("link", { name: "Send by email" }).getAttribute("href")) ?? "";
    const asked = `2 beds from ${formatDay(checkIn, "long")} to ${formatDay(checkOut, "long")} (3 nights)`;
    check(
      whatsapp.startsWith("https://wa.me/") && decodeURIComponent(whatsapp).includes(asked),
      `booking link: the WhatsApp request doesn't carry the stay: ${decodeURIComponent(whatsapp).slice(0, 160)}`,
    );
    check(email.startsWith("mailto:") && decodeURIComponent(email).includes(asked), "booking link: the email request doesn't carry the stay");
    check(errors.length === 0, `booking link: console errors: ${errors.join(" | ")}`);
    await context.close();
    return;
  }
  const form = page.getByRole("form", { name: "Send the team a message" });
  await form.getByLabel("Check-in").waitFor();
  await page.waitForFunction(() => (document.querySelector<HTMLInputElement>('input[name="guests"]')?.value ?? "") !== "");
  const values = [
    await form.getByLabel("Check-in").inputValue(),
    await form.getByLabel("Check-out").inputValue(),
    await form.getByLabel("Guests").inputValue(),
  ];
  check(
    values.join() === [checkIn, checkOut, "2"].join(),
    `booking link: form shows ${values.join(", ")}, expected ${checkIn}, ${checkOut}, 2`,
  );
  check(errors.length === 0, `booking link: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** Keyboard users land on the skip link first. */
async function skipLink(browser: Browser) {
  const { context, page } = await open(browser, viewports[1], "light");
  await page.goto(`${base}/the-house`, { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  const text = await page.evaluate(() => document.activeElement?.textContent?.trim());
  check(text === "Skip to content", `skip link: first Tab focused "${text}"`);
  await context.close();
}

async function concierge(browser: Browser, viewport: Viewport, scheme: Scheme) {
  const { context, page, errors } = await open(browser, viewport, scheme);
  const label = `concierge (${viewport.name}, ${scheme})`;
  await page.goto(`${base}/`, { waitUntil: "networkidle" });

  // A question on the home page opens the window, pre-filled.
  const question = page.locator("[data-ask-shadow]", { hasText: "Is breakfast included?" });
  await question.scrollIntoViewIfNeeded();
  await question.click();
  const dialog = page.getByRole("dialog", { name: "Shadow" });
  await dialog.waitFor({ state: "visible" });
  const input = dialog.getByRole("textbox", { name: "Your question for Shadow" });
  check((await input.inputValue()) === "Is breakfast included?", `${label}: question not pre-filled`);
  check(await input.evaluate((node) => node === document.activeElement), `${label}: focus not in the message box`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/concierge-${viewport.width}-${scheme}.png` });

  await dialog.getByRole("button", { name: "Send" }).click();
  // The status line says Shadow is writing, then announces his reply.
  await page.waitForFunction(
    () => {
      const status = (document.querySelector("dialog [aria-live='polite']")?.textContent ?? "").trim();
      return status.length > 0 && status !== "Shadow is writing…";
    },
    undefined,
    { timeout: 60_000 },
  );
  check(await input.isEnabled(), `${label}: chat closed after the breakfast question`);
  await page.screenshot({ path: `${outDir}/concierge-reply-${viewport.width}-${scheme}.png` });

  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/**
 * Free beds in Shadow's reply (check_availability). This test doesn't fake
 * Claude, so the chat window is given a canned reply in the protocol's own
 * events, carrying a card as the server builds it from Shadow Check-in's
 * answer. The card must show the stay and its rooms, and Book these dates
 * must open /book at those dates without a reload.
 */
async function conciergeCard(browser: Browser, viewport: Viewport, scheme: Scheme, offset: number) {
  const { context, page, errors } = await open(browser, viewport, scheme);
  const label = `free beds card (${viewport.name}, ${scheme})`;
  const [checkIn, checkOut] = [houseDay(offset), houseDay(offset + 2)];
  const card: AvailabilityCard = {
    check_in: checkIn,
    check_out: checkOut,
    nights: 2,
    guests: 2,
    rooms: [
      { name: FAKE_ROOMS[0]!.name, kind: "mixed_dorm", free: FAKE_ROOMS[0]!.beds },
      { name: FAKE_ROOMS[1]!.name, kind: "female_dorm", free: FAKE_ROOMS[1]!.beds },
    ],
  };
  const reply: ConciergeEvent[] = [
    { type: "availability", card },
    { type: "text", text: "Yes: beds are free for those two nights, in the mixed dorm and the female dorm. " },
    { type: "text", text: "Press Book these dates below to book them; nothing is held for you until you send the request." },
    { type: "done" },
  ];
  await page.route("**/api/concierge", (route) =>
    route.fulfill({ status: 200, contentType: "application/x-ndjson; charset=utf-8", body: reply.map(encodeEvent).join("") }),
  );

  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const question = page.locator("[data-ask-shadow]", { hasText: "Is breakfast included?" });
  await question.scrollIntoViewIfNeeded();
  await question.click();
  const dialog = page.getByRole("dialog", { name: "Shadow" });
  await dialog.waitFor({ state: "visible" });
  await dialog.getByRole("textbox", { name: "Your question for Shadow" }).fill("Any beds for two of us, for two nights?");
  await dialog.getByRole("button", { name: "Send" }).click();

  const shown = dialog.getByRole("region", { name: "Free beds for your dates" });
  await shown.waitFor();
  const text = (await shown.textContent()) ?? "";
  check(
    text.includes(`${formatDay(checkIn)} to ${formatDay(checkOut)} 2 nights`) &&
      card.rooms.every((room) => text.includes(`${room.name} ${room.free} beds free every night`)),
    `${label}: shows "${text.slice(0, 160)}"`,
  );
  const book = shown.getByRole("link", { name: "Book these dates" });
  const href = await book.getAttribute("href");
  check(href === `/book?check_in=${checkIn}&check_out=${checkOut}&guests=2`, `${label}: Book these dates links to ${href}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/concierge-card-${viewport.width}-${scheme}.png` });

  await book.click();
  await dialog.waitFor({ state: "hidden" });
  const flow = page.locator("#book-online");
  await flow.getByRole("heading", { name: "Choose your beds" }).waitFor();
  const stay = (await flow.getByRole("complementary", { name: "Your stay" }).textContent()) ?? "";
  check(
    stay.includes(formatDay(checkIn)) && stay.includes(formatDay(checkOut)),
    `${label}: /book shows "${stay.slice(0, 80)}", expected ${checkIn} to ${checkOut}`,
  );
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** The message form: sent to the fake Shadow Check-in; never sent to a real one, and not there without one. */
async function bookingForm(browser: Browser, viewport: Viewport, mode: BookingMode, fake: FakeShadow | null) {
  const label = `message form (${viewport.name})`;
  if (mode !== "fake") {
    console.log(`${label}: ${mode === "live" ? "Shadow Check-in is configured, so the form is not submitted" : "no form without Shadow Check-in"}.`);
    return;
  }
  const { context, page, errors } = await open(browser, viewport, "light");

  await page.goto(`${base}/book`, { waitUntil: "networkidle" });
  const form = page.getByRole("form", { name: "Send the team a message" });
  await form.getByLabel("Your name").fill("Smoke Test");
  await form.getByRole("textbox", { name: "Email" }).fill("smoke@example.com");
  await form.getByLabel("Your message").fill("Checking the form works.");
  await form.getByLabel(/I agree to the privacy notice/).check();
  check((await form.getByRole("link", { name: /privacy notice/ }).getAttribute("target")) === "_blank", `${label}: the privacy notice link leaves the form`);
  const sent = fake?.inquiries.size ?? 0;
  await form.getByRole("button", { name: "Send message" }).click();
  await page.getByText("Your message is with the team").waitFor();
  check(fake?.inquiries.size === sent + 1, `${label}: the fake Shadow Check-in received ${(fake?.inquiries.size ?? 0) - sent} inquiries, expected 1`);
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/**
 * Online booking's switch: "off" when the site has no Shadow Check-in, "fake"
 * when it talks to this test's stand-in, "live" when it talks to a real one.
 */
type BookingMode = "off" | "fake" | "live";

/** A day at the house, counted from today in Vientiane, as the booking calendar counts. */
const houseDay = (offset: number) => addDays(houseToday(), offset);

async function bookingMode(context: BrowserContext, fake: FakeShadow | null): Promise<BookingMode> {
  const before = fake?.calls.length ?? 0;
  // Dates no earlier run asked about in the last minute, so the site's cache can't answer for Shadow.
  const from = houseDay(100 + (Date.now() % 97));
  const response = await context.request.get(`${base}/api/availability?check_in=${from}&check_out=${addDays(from, 1)}&guests=1`);
  if (fake && fake.calls.length > before) return "fake";
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return response.status() === 503 && body?.error === "not_configured" ? "off" : "live";
}

/** /book with or without online booking, and the booking card that leads there. */
async function bookingPages(browser: Browser, mode: BookingMode) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  await page.goto(`${base}/book`, { waitUntil: "networkidle" });
  const online = (await page.locator("#book-online").count()) === 1;
  const h1 = (await page.locator("h1").textContent())?.trim();
  if (mode === "off") {
    check(!online && h1 === "Book direct", `/book without Shadow Check-in: online booking ${online ? "shown" : "hidden"}, h1 "${h1}"`);
  } else {
    check(
      online && h1 === "Book a bed",
      `/book with Shadow Check-in: online booking ${online ? "shown" : "missing: was the site built with SHADOW_API_URL and SHADOW_INQUIRY_KEY?"}, h1 "${h1}"`,
    );
  }
  for (const site of ["Booking.com", "Agoda"]) {
    check(await page.locator("#online").getByRole("link", { name: new RegExp(`^${site}`) }).isVisible(), `/book: no ${site} link`);
  }
  const messageForm = await page.getByRole("form", { name: "Send the team a message" }).count();
  if (mode === "off") {
    check(messageForm === 0, "/book without Shadow Check-in: a message form that could never send");
    check(
      await page.locator("#message").getByRole("link", { name: /^Ask about availability on WhatsApp/ }).isVisible(),
      "/book without Shadow Check-in: no Ask about availability on WhatsApp at #message",
    );
    // Booking direct comes before the booking sites.
    const order = await page.evaluate(() => [...document.querySelectorAll("main section[id]")].map((section) => section.id));
    check(order.indexOf("message") < order.indexOf("online"), `/book: the booking sites come before booking direct (${order.join(", ")})`);
  } else {
    check(messageForm === 1, "/book: no message form");
  }

  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  // The rating strip under the hero: each booking and review site as a badge linking to the house's page there.
  const strip = page.locator('section[aria-label="Booking and review sites"]');
  for (const site of ["Booking.com", "Agoda", "Tripadvisor"]) {
    check(await strip.getByRole("link", { name: new RegExp(`^${site}`) }).isVisible(), `home: no ${site} badge in the rating strip`);
  }
  if (mode === "off") {
    const checkInDay = addDays(houseToday(), 10);
    const card = page.locator('[data-hides-launcher]').filter({ has: page.locator("#booking-card-title") });
    const whatsapp = card.getByRole("link", { name: /^Ask about availability on WhatsApp/ });
    check((await whatsapp.getAttribute("href"))?.startsWith("https://wa.me/") ?? false, "booking card: no WhatsApp link");
    check((await card.getByRole("link", { name: "Send by email" }).getAttribute("href"))?.startsWith("mailto:") ?? false, "booking card: no email link");
    // Choosing a date writes it into the request.
    await card.locator('input[type="date"]').fill(checkInDay);
    check(
      decodeURIComponent((await whatsapp.getAttribute("href")) ?? "").includes(formatDay(checkInDay, "long")),
      "booking card: the chosen date isn't in the WhatsApp request",
    );
  } else {
    const card = page.locator('form[aria-labelledby="booking-card-title"]');
    const [action, button] = [await card.getAttribute("action"), (await card.getByRole("button").textContent())?.trim()];
    check(action === "/book" && button === "See free beds", `booking card: "${button}" to ${action}, expected "See free beds" to /book`);
  }
  check(errors.length === 0, `booking pages: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** A guest's whole booking, the dates chosen by keyboard, with a screenshot of each step. */
async function bookingWalk(browser: Browser, viewport: Viewport, scheme: Scheme, fake: FakeShadow, offset: number) {
  const { context, page, errors } = await open(browser, viewport, scheme);
  const label = `booking (${viewport.name}, ${scheme})`;
  const flow = page.locator("#book-online");
  const shot = (step: string) => flow.screenshot({ path: `${outDir}/booking-${step}-${viewport.width}-${scheme}.png` });
  const [checkIn, checkOut] = [houseDay(offset), houseDay(offset + 2)];

  await page.goto(`${base}/book`, { waitUntil: "networkidle" });
  await flow.getByText("Online booking is open until").waitFor();
  // From today's day, the calendar's one tab stop: arrows to the check-in, Enter, two nights on, Enter.
  await flow.locator('[data-day][tabindex="0"]').focus();
  for (let day = 0; day < offset; day++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const names = [
    await flow.locator(`[data-day="${checkIn}"]`).getAttribute("aria-label"),
    await flow.locator(`[data-day="${checkOut}"]`).getAttribute("aria-label"),
  ];
  check(
    Boolean(names[0]?.endsWith("check-in") && names[1]?.endsWith("check-out")),
    `${label}: the keyboard chose "${names.join('" and "')}"`,
  );
  await flow.getByRole("button", { name: "More guests" }).click();
  // Each weekday column is named in full for screen readers (F1W-10).
  check((await flow.getByRole("columnheader", { name: "Monday", exact: true }).count()) >= 1, `${label}: the calendar's columns have no names`);
  await shot("1-dates");
  await flow.getByRole("button", { name: "See free beds" }).click();

  await flow.getByRole("heading", { name: "Choose your beds" }).waitFor();
  // A private room is priced as a whole (per_room_per_night), a dorm per guest.
  const priceOf = async (room: FakeRoom) =>
    (await flow.locator("label", { has: page.getByRole("radio", { name: room.name }) }).textContent()) ?? "";
  const [dormPrice, roomPrice] = [await priceOf(FAKE_ROOMS[0]!), await priceOf(FAKE_ROOMS[2]!)];
  // The dorm's nightly rate depends on the weekday; the private room's (USD 36 a night, whole) doesn't.
  check(
    dormPrice.includes("per guest per night") &&
      !dormPrice.includes("per room") &&
      roomPrice.includes(`${formatMoney(36, "USD")}per room per night`) &&
      roomPrice.includes(`${formatMoney(72, "USD")} in all for 2 guests, 2 nights`),
    `${label}: the beds' prices read "${dormPrice.slice(-120)}" and "${roomPrice.slice(-120)}"`,
  );
  await flow.getByRole("radio", { name: FAKE_ROOMS[0]!.name }).check();
  await shot("2-beds");
  await flow.getByRole("button", { name: "Continue" }).click();

  await flow.getByRole("heading", { name: "Your details" }).waitFor();
  await flow.getByRole("textbox", { name: "Your name" }).fill("Smoke Test");
  await flow.getByRole("textbox", { name: "Email" }).fill("smoke@example.com");
  await flow.getByRole("textbox", { name: "WhatsApp or phone" }).fill("+856 20 5555 0100");
  await flow.getByRole("radio", { name: "WhatsApp" }).check();
  await flow.getByLabel("Arrival time").fill("15:30");
  await flow.getByRole("checkbox", { name: /I agree to the privacy notice/ }).check();
  // Reading the notice opens a new tab, so nothing typed here is lost (F1W-06).
  const privacy = flow.getByRole("link", { name: /privacy notice/ });
  check((await privacy.getAttribute("target")) === "_blank", `${label}: the privacy notice link leaves the form`);
  await shot("3-details");
  await flow.getByRole("button", { name: "Continue" }).click();

  await flow.getByRole("heading", { name: "Check and send" }).waitFor();
  const payment = flow.getByRole("definition").filter({ hasText: /^At the house/ });
  check((await payment.count()) === 1, `${label}: the review doesn't say the guest pays at the house`);
  await shot("4-review");
  await flow.getByRole("button", { name: "Send booking request" }).click();

  await flow.getByRole("heading", { name: "Booking request sent" }).waitFor();
  const reference = (await flow.getByText(/^[A-Z0-9]+-[A-Z0-9]{6}$/).textContent())?.trim();
  await shot("5-confirmation");
  const booked = [...fake.bookings.values()].find((booking) => booking.response.reference === reference);
  const sent = booked?.request;
  check(
    sent?.check_in === checkIn &&
      sent.check_out === checkOut &&
      sent.guests === 2 &&
      sent.room_type_id === FAKE_ROOMS[0]!.id &&
      sent.name === "Smoke Test" &&
      sent.preferred_contact === "whatsapp" &&
      sent.arrival_time === "15:30",
    `${label}: Shadow received ${JSON.stringify(sent)} for ${reference}`,
  );
  check(await flow.getByText(/Nothing to pay now/).isVisible(), `${label}: the confirmation doesn't say when to pay`);
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** Someone else takes the beds while the guest is booking (Shadow answers 409): they choose again, details kept. */
async function bookingTaken(browser: Browser, fake: FakeShadow) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  const label = "booking, beds taken (phone)";
  const flow = page.locator("#book-online");
  const [dorm, other] = [FAKE_ROOMS[0]!, FAKE_ROOMS[1]!];
  const [checkIn, checkOut] = [houseDay(20), houseDay(23)];

  // A link with dates, as an assistant would write it, goes straight to the beds.
  await page.goto(`${base}/book?check_in=${checkIn}&check_out=${checkOut}&guests=2`, { waitUntil: "networkidle" });
  await flow.getByRole("heading", { name: "Choose your beds" }).waitFor();
  await flow.getByRole("radio", { name: dorm.name }).check();
  await flow.getByRole("button", { name: "Continue" }).click();
  await flow.getByRole("textbox", { name: "Your name" }).fill("Smoke Test");
  await flow.getByRole("textbox", { name: "Email" }).fill("smoke@example.com");
  await flow.getByRole("checkbox", { name: /I agree to the privacy notice/ }).check();
  await flow.getByRole("button", { name: "Continue" }).click();
  await flow.getByRole("heading", { name: "Check and send" }).waitFor();

  fake.occupy(dorm.id, checkIn, checkOut, dorm.beds);
  await flow.getByRole("button", { name: "Send booking request" }).click();
  await flow.getByRole("alert").filter({ hasText: "those beds were taken" }).waitFor();
  await flow.getByRole("radio", { name: other.name }).waitFor();
  check(await flow.getByRole("radio", { name: dorm.name }).isDisabled(), `${label}: the full dorm can still be chosen`);
  await flow.screenshot({ path: `${outDir}/booking-taken-390-light.png` });

  await flow.getByRole("radio", { name: other.name }).check();
  await flow.getByRole("button", { name: "Continue" }).click();
  const name = await flow.getByRole("textbox", { name: "Your name" }).inputValue();
  check(name === "Smoke Test", `${label}: the guest's details were lost ("${name}")`);
  await flow.getByRole("button", { name: "Continue" }).click();
  const price = flow.locator("dl").first().getByRole("definition").filter({ hasText: /^Confirmed by the team/ });
  check((await price.count()) === 1, `${label}: a room without a rate shows a price`);
  await flow.getByRole("button", { name: "Send booking request" }).click();
  await flow.getByRole("heading", { name: "Booking request sent" }).waitFor();
  check(
    await flow.getByText(/The team confirms the price with your booking/).isVisible(),
    `${label}: the confirmation doesn't say the team confirms the price`,
  );
  const unexpected = errors.filter((error) => !error.includes("409"));
  check(unexpected.length === 0, `${label}: console errors: ${unexpected.join(" | ")}`);
  await context.close();
}

/**
 * The house changes its rate while a guest is booking: nothing is booked, the
 * review shows the new total and the guest books at it (F1W-03). Shadow also
 * takes this request without holding its beds (its hold limits), so the
 * confirmation says the team will confirm availability (F1W-01).
 */
async function bookingPriceChange(browser: Browser, fake: FakeShadow) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  const label = "booking, price changed (phone)";
  const flow = page.locator("#book-online");
  const dorm = FAKE_ROOMS[0]!;
  const [checkIn, checkOut] = [houseDay(30), houseDay(32)];
  const rate = 150_000;
  const total = rate * nightsBetween(checkIn, checkOut);
  const totalText = formatMoney(total, "LAK");
  try {
    await page.goto(`${base}/book?check_in=${checkIn}&check_out=${checkOut}&guests=1`, { waitUntil: "networkidle" });
    await flow.getByRole("radio", { name: dorm.name }).check();
    await flow.getByRole("button", { name: "Continue" }).click();
    await flow.getByRole("textbox", { name: "Your name" }).fill("Smoke Test");
    await flow.getByRole("textbox", { name: "Email" }).fill("price-change@example.com");
    await flow.getByRole("checkbox", { name: /I agree to the privacy notice/ }).check();
    await flow.getByRole("button", { name: "Continue" }).click();
    await flow.getByRole("heading", { name: "Check and send" }).waitFor();

    fake.setRate(dorm.id, { currency: "LAK", amount: rate });
    fake.state.holdsPerContact = 0;
    const before = fake.bookings.size;
    await flow.getByRole("button", { name: "Send booking request" }).click();
    const notice = flow.getByRole("alert").filter({ hasText: "The price changed while you were booking" });
    await notice.waitFor();
    check(((await notice.textContent()) ?? "").includes(totalText), `${label}: the notice doesn't give the new total ${totalText}`);
    check(fake.bookings.size === before, `${label}: Shadow booked at a price the guest hadn't seen`);
    const price = ((await flow.locator("dl").first().textContent()) ?? "").includes(totalText);
    check(price, `${label}: the review's price isn't the new total`);
    await flow.screenshot({ path: `${outDir}/booking-price-changed-390-light.png` });

    await flow.getByRole("button", { name: "Send booking request" }).click();
    await flow.getByRole("heading", { name: "Booking request sent" }).waitFor();
    const sent = [...fake.bookings.values()].at(-1)?.request;
    check(
      fake.bookings.size === before + 1 && sent?.quoted_total === total && sent.quoted_currency === "LAK",
      `${label}: Shadow received ${JSON.stringify(sent)}`,
    );
    const confirmation = (await flow.textContent()) ?? "";
    check(confirmation.includes(`The total is ${totalText}`), `${label}: the confirmation doesn't give the total agreed`);
    check(
      confirmation.includes("The team will confirm availability") && !confirmation.includes("Your beds are held for you until"),
      `${label}: a request without a hold reads as held`,
    );
    await flow.screenshot({ path: `${outDir}/booking-no-hold-390-light.png` });
  } finally {
    fake.setRate(dorm.id, dorm.rate);
    fake.state.holdsPerContact = 2;
  }
  const unexpected = errors.filter((error) => !error.includes("409"));
  check(unexpected.length === 0, `${label}: console errors: ${unexpected.join(" | ")}`);
  await context.close();
}

/**
 * A dated /book link followed without a reload, as Next.js follows the links
 * in Shadow's replies: from another page, then from /book itself. The booking
 * form (when the build has it) opens at the free beds for those dates, and
 * the message form below has them too (F1W-04).
 */
async function bookingSoftNavigation(browser: Browser, mode: BookingMode, fake: FakeShadow | null) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  const label = "dated link without a reload";
  if (mode === "off") {
    // Without online booking the link fills in booking direct: the request written out for WhatsApp.
    await page.goto(`${base}/faq`, { waitUntil: "networkidle" });
    for (const [checkIn, nights, where] of [
      [houseDay(60), 2, "from /faq"],
      [houseDay(64), 3, "on /book"],
    ] as const) {
      await page.evaluate(
        (url) => (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(url),
        `/book?check_in=${checkIn}&check_out=${addDays(checkIn, nights)}&guests=2`,
      );
      const asked = `2 beds from ${formatDay(checkIn, "long")}`;
      const carries = await page
        .waitForFunction(
          (words) => decodeURIComponent(document.querySelector<HTMLAnchorElement>('#message a[href^="https://wa.me/"]')?.href ?? "").includes(words),
          asked,
          { timeout: 10_000 },
        )
        .then(() => true, () => false);
      check(carries, `${label} (${where}): the WhatsApp request doesn't carry ${checkIn}, ${nights} nights`);
    }
    check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
    await context.close();
    return;
  }
  const flow = page.locator("#book-online");
  const message = page.getByRole("form", { name: "Send the team a message" });
  const stayShown = async () => (await flow.getByRole("complementary", { name: "Your stay" }).textContent()) ?? "";
  const shows = (text: string, checkIn: string, checkOut: string) => text.includes(formatDay(checkIn)) && text.includes(formatDay(checkOut));
  await page.goto(`${base}/faq`, { waitUntil: "networkidle" });
  // Days no other walk asks about, so Shadow (or the fake) is asked about them.
  const links = [
    [houseDay(60), 2, "from /faq"],
    [houseDay(64), 3, "on /book"],
  ] as const;
  for (const [checkIn, nights, where] of links) {
    const checkOut = addDays(checkIn, nights);
    // What next/link does when a guest clicks a link in Shadow's reply.
    await page.evaluate(
      (url) => (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(url),
      `/book?check_in=${checkIn}&check_out=${checkOut}&guests=2`,
    );
    await page.waitForFunction((day) => document.querySelector<HTMLInputElement>('input[name="check_in"]')?.value === day, checkIn);
    const dates = [
      await message.getByLabel("Check-in").inputValue(),
      await message.getByLabel("Check-out").inputValue(),
      await message.getByLabel("Guests").inputValue(),
    ].join();
    check(dates === [checkIn, checkOut, "2"].join(), `${label} (${where}): the message form shows ${dates}`);
    await flow.getByRole("heading", { name: "Choose your beds" }).waitFor();
    const stay = await stayShown();
    check(shows(stay, checkIn, checkOut), `${label} (${where}): the booking form shows "${stay.slice(0, 80)}", expected ${checkIn} to ${checkOut}`);
    if (fake) {
      const asked = fake.calls.some((call) => call.path === `/api/public/availability?check_in=${checkIn}&check_out=${checkOut}&guests=2`);
      check(asked, `${label} (${where}): the free beds for the linked dates were never looked up`);
      await flow.getByRole("radio", { name: FAKE_ROOMS[0]!.name }).waitFor();
    }
  }
  await flow.screenshot({ path: `${outDir}/booking-soft-link-390-light.png` });
  // Back: the second link's dates one step back, then the first link's beds again.
  await page.goBack();
  await flow.getByRole("heading", { name: "When would you like to stay?" }).waitFor();
  await page.goBack();
  await flow.getByRole("heading", { name: "Choose your beds" }).waitFor();
  const [checkIn, nights] = links[0];
  await page.waitForFunction(
    (day) => document.querySelector("#book-online aside")?.textContent?.includes(day) ?? false,
    formatDay(checkIn),
  );
  const stay = await stayShown();
  check(shows(stay, checkIn, addDays(checkIn, nights)), `${label}: Back to the first link shows "${stay.slice(0, 80)}"`);
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** Shadow Check-in not taking bookings (503), then a busy line (429) that clears. */
async function bookingClosedAndBusy(browser: Browser, fake: FakeShadow) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  const flow = page.locator("#book-online");
  // Dates nobody asked about yet, so the site's cache doesn't answer instead.
  const link = (offset: number) => `${base}/book?check_in=${houseDay(offset)}&check_out=${houseDay(offset + 2)}&guests=3`;
  try {
    fake.state.mode = "not_configured";
    await page.goto(link(40), { waitUntil: "networkidle" });
    await flow.getByRole("heading", { name: "Online booking isn’t open just now" }).waitFor();
    check(
      (await flow.getByRole("link", { name: /^Booking\.com/ }).first().isVisible()) &&
        (await flow.getByRole("link", { name: "Send the team a message", exact: true }).isVisible()),
      "booking closed: the other ways to book are missing",
    );
    await flow.screenshot({ path: `${outDir}/booking-closed-390-light.png` });

    fake.state.mode = "rate_limited";
    await page.goto(link(50), { waitUntil: "networkidle" });
    const busy = flow.getByRole("alert").filter({ hasText: "Our booking line is busy" });
    await busy.waitFor();
    check(await busy.getByText("Open WhatsApp").isVisible(), "booking busy: no contact details");
    await flow.screenshot({ path: `${outDir}/booking-busy-390-light.png` });
    fake.state.mode = "open";
    await busy.getByRole("button", { name: "Try again" }).click();
    await flow.getByRole("radio", { name: FAKE_ROOMS[0]!.name }).waitFor();
  } finally {
    fake.state.mode = "open";
  }
  const unexpected = errors.filter((error) => !error.includes("503"));
  check(unexpected.length === 0, `booking closed and busy: console errors: ${unexpected.join(" | ")}`);
  await context.close();
}

const kB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

/** A page's HTML as served (bytes), and the scripts it loads (all but nomodule ones), gzipped as a server sends them. */
async function pageWeight(context: BrowserContext, path: string) {
  const html = await (await context.request.get(base + path)).body();
  const scripts = new Set(
    [...html.toString("utf8").matchAll(/<script\b[^>]*>/g)]
      .map(([tag]) => tag)
      .filter((tag) => !/\snomodule\b/i.test(tag))
      .flatMap((tag) => /\ssrc="([^"]+)"/.exec(tag)?.[1]?.replaceAll("&amp;", "&") ?? []),
  );
  let js = 0;
  for (const src of scripts) js += gzipSync(await (await context.request.get(new URL(src, `${base}/`).toString())).body()).length;
  return { html: html.length, scripts: scripts.size, js };
}

/**
 * The budgets (docs/DESIGN.md §1.6): the home page's HTML as served, and the
 * scripts it loads, gzipped as a server sends them; and the menu page's
 * scripts, which its turning card may grow by 3 kB at most (§10.14). The
 * house's two longest pages are reported against the home page's HTML
 * figure, as warnings.
 */
async function budgets(context: BrowserContext) {
  const home = await pageWeight(context, "/");
  check(home.html <= HOME_HTML_BUDGET, `/: the HTML is ${home.html} bytes, over its budget of ${HOME_HTML_BUDGET}`);
  check(home.js <= HOME_JS_BUDGET, `/: its ${home.scripts} scripts are ${home.js} bytes gzipped, over their budget of ${HOME_JS_BUDGET}`);
  console.log(`Budgets: / HTML ${kB(home.html)} of ${kB(HOME_HTML_BUDGET)}; its scripts ${kB(home.js)} gzipped of ${kB(HOME_JS_BUDGET)}.`);
  const menu = await pageWeight(context, "/menu");
  check(menu.js <= MENU_JS_BUDGET, `/menu: its ${menu.scripts} scripts are ${menu.js} bytes gzipped, over their budget of ${MENU_JS_BUDGET}`);
  console.log(`Budgets: /menu's scripts ${kB(menu.js)} gzipped of ${kB(MENU_JS_BUDGET)} (${menu.js} bytes).`);
  for (const path of ["/the-house", "/house-rules"]) {
    const size = (await (await context.request.get(base + path)).body()).length;
    const over = size > HOME_HTML_BUDGET;
    console.log(`${over ? "Warning: " : ""}${path} HTML is ${kB(size)}${over ? `, more than the home page's budget of ${kB(HOME_HTML_BUDGET)}` : ""}.`);
  }
}

/**
 * The hero's first screen (docs/DESIGN.md §1.1, §10.5): in every viewport,
 * the h1, why to book direct, Book and Ask Shadow are on it; beside them on
 * wide screens the whole dorm drawing, down to its foot, and on phones its
 * top, under the words. The drawing is the largest paint. Seen at rest
 * (Still), where the lamps have dropped into place, and saved as
 * hero-{size}-{scheme}.png.
 */
async function hero(browser: Browser, viewport: Viewport, scheme: Scheme) {
  const { context, page, errors } = await open(browser, viewport, scheme, { theme: scheme, still: true, skipSplash: true });
  const label = `hero (${viewport.width}x${viewport.height}, ${scheme})`;
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const section = page.locator('section[aria-labelledby="hero-title"]');
  const onFirstScreen = async (name: string, locator: Locator, whole = true) => {
    const box = await locator.boundingBox();
    const [top, bottom] = box ? [Math.round(box.y), Math.round(box.y + box.height)] : [NaN, NaN];
    check(
      top >= 0 && (whole ? bottom <= viewport.height : top < viewport.height),
      `${label}: ${name} is ${whole ? "not all" : "not"} on the first screen (${box ? `y ${top} to ${bottom} of ${viewport.height}` : "not found"})`,
    );
  };
  await onFirstScreen("the h1", section.locator("h1"));
  await onFirstScreen(`"${policies.directPriceShort.value}"`, section.getByText(policies.directPriceShort.value, { exact: true }));
  await onFirstScreen("Book", section.getByRole("link", { name: /^Book/ }));
  await onFirstScreen("Ask Shadow", section.getByRole("button", { name: "Ask Shadow" }));
  // The hero sets the words beside the photo from 60rem (960 px) up.
  // Day and Evening twins share the alt text; the theme shows one of them.
  const dorm = section.getByAltText(photos.dormCorridor.drawnAlt, { exact: true }).locator("visible=true");
  await onFirstScreen("the dorm drawing", dorm, viewport.width >= 960);
  const largest = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        new PerformanceObserver((list) => {
          const element = (list.getEntries().at(-1) as (PerformanceEntry & { element?: Element | null }) | undefined)?.element;
          resolve(element instanceof HTMLImageElement ? element.alt : (element?.tagName.toLowerCase() ?? "unknown"));
        }).observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => resolve("not reported"), 3_000);
      }),
  );
  check(largest === photos.dormCorridor.drawnAlt, `${label}: the largest paint is "${largest}", not the dorm drawing`);
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await page.screenshot({ path: `${outDir}/hero-${viewport.width}x${viewport.height}-${scheme}.png` });
  await context.close();
}

/**
 * Two shots of one stage, compared in 4 px cells, each cell's colours
 * averaged: the hair's-breadth differences in how a moving layer's edges are
 * drawn even out, while anything a reader would see (a curtain half open, a
 * tag gone, the thread not drawn) leaves cells whose colour differs by more
 * than 96 of 255. Those are marked in red on a copy of the first shot.
 */
async function differingCells(first: string, second: string, marked: string) {
  const [a, b] = await Promise.all([first, second].map((path) => sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  const { width, height } = a!.info;
  if (width !== b!.info.width || height !== b!.info.height) return { cells: 1, where: `${width}x${height} against ${b!.info.width}x${b!.info.height}` };
  const cell = 4;
  const found: [number, number][] = [];
  for (let top = 0; top + cell <= height; top += cell) {
    for (let left = 0; left + cell <= width; left += cell) {
      let worst = 0;
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let y = top; y < top + cell; y++) {
          for (let x = left; x < left + cell; x++) sum += a!.data[(y * width + x) * 3 + channel]! - b!.data[(y * width + x) * 3 + channel]!;
        }
        worst = Math.max(worst, Math.abs(sum) / (cell * cell));
      }
      if (worst > 96) found.push([left, top]);
    }
  }
  if (found.length === 0) return { cells: 0, where: "" };
  const red = { create: { width: cell, height: cell, channels: 4 as const, background: { r: 255, g: 0, b: 0, alpha: 0.85 } } };
  await sharp(first)
    .composite(found.map(([left, top]) => ({ input: red, left, top })))
    .toFile(marked);
  const [xs, ys] = [found.map(([x]) => x), found.map(([, y]) => y)];
  return { cells: found.length, where: `x ${Math.min(...xs)} to ${Math.max(...xs) + cell}, y ${Math.min(...ys)} to ${Math.max(...ys) + cell}` };
}

/**
 * The house story's shots (docs/DESIGN.md §1.2), saved as
 * theatre-{width}-{scheme}-{shot}.png. Each is placed by StageDirector's own
 * cues (#theatre-cues, HouseTheatre.tsx), whose tops cross the middle of the
 * screen as their act or stop begins: the street front as Act A begins, the
 * front half gone, the 1st floor lifted with its tags as Act B ends, the thread at
 * each stop of the walk, and the end. The end is where the section's view
 * timeline ends, which takes the page's scroll padding as its inset (4.5rem
 * on phones), not where the section's foot meets the screen's. There the
 * curtain must be closed, and the end frame must match the rest frame, which
 * Still shows at the same place.
 */
async function theatre(browser: Browser, viewport: Viewport, scheme: Scheme) {
  const label = `theatre (${viewport.name}, ${scheme})`;
  const file = (shot: string) => `${outDir}/theatre-${viewport.width}-${scheme}-${shot}.png`;
  // A clip of the screen, not the element's own screenshot, which scrolls the sticky stage clear of the scroll padding first.
  const shoot = async (page: Page, shot: string) => {
    const box = await page.locator("#theatre").boundingBox();
    if (box) await page.screenshot({ path: file(shot), clip: box });
    return box !== null;
  };
  const scrollTo = (page: Page, y: number) => page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
  const curtain = (page: Page) =>
    page.evaluate(() => {
      const cloth = document.querySelector("#theatre [data-cloth]");
      const transform = cloth ? getComputedStyle(cloth).transform : null;
      return transform === "none" ? "matrix(1, 0, 0, 1, 0, 0)" : transform;
    });

  const { context, page, errors } = await open(browser, viewport, scheme, { theme: scheme, skipSplash: true });
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const tour = page.locator("details > summary", { hasText: "Explore the house" });
  check(!await page.locator("#theatre").isVisible(), `${label}: tour should start folded`);
  await tour.click();
  await page.locator("#theatre").waitFor({ state: "visible" });
  const shots = await page.evaluate(() => {
    const section = document.getElementById("the-house-story");
    const cues = [...document.querySelectorAll<HTMLElement>("#theatre-cues > span")];
    if (!section || cues.length === 0) return null;
    const at = cues.map((cue) => ({
      act: cue.dataset.act ?? "",
      stop: Number(cue.dataset.stop ?? -1),
      y: cue.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2,
    }));
    const stops = [...section.querySelectorAll("[data-stop] h3")].map((heading) => heading.textContent?.trim() ?? "");
    const a = at.find((cue) => cue.act === "a")?.y ?? 0;
    const b = at.find((cue) => cue.act === "b")?.y ?? a;
    const walk = at.filter((cue) => cue.act === "c");
    // The view timeline's end inset: the page's scroll padding while the section leaves it at auto.
    const inset = getComputedStyle(section).getPropertyValue("view-timeline-inset").trim().split(/\s+/).at(-1) ?? "auto";
    const padding = inset === "auto" || inset === "" ? getComputedStyle(document.documentElement).scrollPaddingBottom : inset;
    const end = section.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + (parseFloat(padding) || 0);
    return [
      { shot: "1-street-front", y: a },
      // Three quarters through Act A: the front holds for its first half, so here it is half gone.
      { shot: "2-opening", y: a + (b - a) * 0.75 },
      { shot: "3-floor-1-lifted", y: (walk[0]?.y ?? b) - 2 },
      ...walk.map((cue, k) => ({
        shot: `${k + 4}-${(stops[cue.stop] ?? `stop ${cue.stop}`).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        y: cue.y + 40,
      })),
      // A pixel past it, as scrolling stops on whole pixels and the section rarely ends on one.
      { shot: "end", y: Math.ceil(end) + 1 },
    ];
  });
  if (!shots) {
    check(false, `${label}: no #the-house-story with StageDirector's cues`);
    await context.close();
    return;
  }
  for (const { shot, y } of shots) {
    await scrollTo(page, y);
    await page.waitForTimeout(600);
    if (shot === "end") {
      // Let the stage's phrases (lights, motes, a breath of wind) finish first.
      await page
        .waitForFunction(
          () =>
            document
              .getAnimations()
              .every(
                (animation) =>
                  animation.timeline !== document.timeline ||
                  animation.playState !== "running" ||
                  !(animation.effect as KeyframeEffect | null)?.target?.closest("#theatre"),
              ),
          undefined,
          { timeout: 8_000 },
        )
        .catch(() => check(false, `${label}: the stage's phrases are still playing 8 s after the story's end`));
    }
    check(await shoot(page, shot), `${label}: no #theatre to photograph at ${shot}`);
  }
  const closed = await curtain(page);
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();

  // The rest frame, at the same place.
  const end = shots.at(-1)!.y;
  const still = await open(browser, viewport, scheme, { theme: scheme, still: true, skipSplash: true });
  await still.page.goto(`${base}/`, { waitUntil: "networkidle" });
  await still.page.locator("details > summary", { hasText: "Explore the house" }).click();
  await scrollTo(still.page, end);
  await still.page.waitForTimeout(600);
  await shoot(still.page, "still");
  const resting = await curtain(still.page);
  check(closed !== null && closed === resting, `${label}: at the story's end the curtain is ${closed ?? "missing"}, at rest ${resting ?? "missing"}`);
  const differ = await differingCells(file("end"), file("still"), file("end-against-still"));
  check(differ.cells === 0, `${label}: the end frame and the rest frame (Still) differ in ${differ.cells} places (${differ.where}): see ${file("end-against-still")}`);
  await still.context.close();
}

/**
 * Motion: Still (docs/DESIGN.md §1.4, §4.5), on every page, each the first page
 * of a visit (a new tab): no splash, and nothing animating one second after
 * load, nor once the page has been scrolled through. Saved as
 * still-{page}-{width}.png.
 */
async function stillPages(browser: Browser, routes: readonly Route[], viewport: Viewport) {
  const { context, page: first } = await open(browser, viewport, "light", { still: true });
  await first.close();
  for (const route of routes) {
    const page = await context.newPage();
    const label = `${route.path} (${viewport.name}, Still)`;
    await page.goto(base + route.path, { waitUntil: "load" });
    await page.waitForTimeout(1_000);
    const atLoad = await page.evaluate(() => ({
      splash: document.documentElement.classList.contains("splash"),
      moving: document.getAnimations().map((animation) => (animation as CSSAnimation).animationName ?? animation.constructor.name),
    }));
    check(!atLoad.splash, `${label}: the splash shows`);
    check(atLoad.moving.length === 0, `${label}: ${atLoad.moving.length} animations one second after load: ${atLoad.moving.slice(0, 6).join(", ")}`);
    await settle(page);
    const moving = await page.evaluate(() => document.getAnimations().length);
    check(moving === 0, `${label}: ${moving} animations once the page has been scrolled through`);
    await page.screenshot({ path: `${outDir}/still-${route.name}-${viewport.width}.png`, fullPage: true });
    await page.close();
  }
  await context.close();
}

/**
 * The theme chosen on the site wins over the device's (docs/DESIGN.md §1.3):
 * Day on a device in dark mode, and Evening on one in light mode. Every page
 * takes the chosen theme's colours, and no art of the other theme shows (the
 * stage's layers, the drawings and the game's plans come in .for-day and
 * .for-evening twins). Saved as {theme}-on-{device}-{page}.png.
 */
async function chosenTheme(browser: Browser, routes: readonly Route[]) {
  for (const [theme, device] of [["light", "dark"], ["dark", "light"]] as const) {
    const { context, page: first } = await open(browser, viewports[1], device, { theme, still: true, skipSplash: true });
    await first.close();
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(themeColor[theme].slice(k, k + 2), 16));
    for (const route of routes) {
      const page = await context.newPage();
      const label = `${route.path} (${theme === "light" ? "Day" : "Evening"} chosen, device ${device})`;
      await page.goto(base + route.path, { waitUntil: "networkidle" });
      await settle(page);
      const found = await page.evaluate((other) => ({
        page: getComputedStyle(document.body).backgroundColor,
        wrong: [...document.querySelectorAll(other)]
          .filter((element) => element.checkVisibility())
          .map((element) => element.getAttribute("src") ?? element.getAttribute("href") ?? element.tagName.toLowerCase()),
      }), theme === "light" ? ".for-evening" : ".for-day");
      check(found.page === `rgb(${r}, ${g}, ${b})`, `${label}: the page is ${found.page}, not ${themeColor[theme]}`);
      check(found.wrong.length === 0, `${label}: the other theme's art shows: ${found.wrong.slice(0, 4).join(", ")}`);
      await page.screenshot({ path: `${outDir}/${theme}-on-${device}-${route.name}.png`, fullPage: true });
      await page.close();
    }
    await context.close();
  }
}

/** Which of the menu card's sides show, its wrappers' hidden attributes, the hash, the history's length and the focus. */
const menuSides = (page: Page) =>
  page.evaluate(() => ({
    front: document.getElementById("breakfast")?.checkVisibility() ?? false,
    back: document.getElementById("cafe")?.checkVisibility() ?? false,
    frontHidden: document.querySelector('[data-face-wrap="front"]')?.getAttribute("hidden") ?? null,
    backHidden: document.querySelector('[data-face-wrap="back"]')?.getAttribute("hidden") ?? null,
    hash: location.hash,
    history: history.length,
    focused: document.activeElement?.id ?? "",
  }));

const MENU_PLATES = 'nav[aria-label="Sides of the menu card"] a';

/**
 * The café menu card (docs/DESIGN.md §10.14). On a phone in Day and Evening,
 * once the island has hydrated ([data-turn]): the café side waits behind
 * breakfast with hidden="until-found", the plates are big enough to tap,
 * Breakfast is the current one, and nothing on the hidden side takes focus.
 * Tapping Café turns the card within 1.2 s, sets #cafe without a new history
 * entry and focuses the café's title; the board's "on the other side" turns
 * it too; a hash into the hidden side reveals it (beforematch). Under Still
 * the turn is a swap with nothing animating, and /menu#cafe opens on the
 * café. Then the card without JavaScript (both sides stacked, the plates
 * jump links), on a desktop (side by side, no plates) and printed from a phone
 * (both sides; no plates, panel or shades). Saved as menu-cafe-390-{scheme}.png.
 */
async function menuCard(browser: Browser) {
  for (const scheme of schemes) {
    const label = `/menu card (phone, ${scheme === "light" ? "Day" : "Evening"})`;
    const { context, page, errors } = await open(browser, viewports[0], scheme, { theme: scheme });
    await page.goto(`${base}/menu`, { waitUntil: "networkidle" });
    await page.locator("[data-menu-card][data-turn]").waitFor({ state: "attached" });
    let sides = await menuSides(page);
    check(sides.front && !sides.back && sides.frontHidden === null && sides.backHidden === "until-found", `${label}: after hydration ${JSON.stringify(sides)}`);
    const plates = await page.locator(MENU_PLATES).evaluateAll((links) =>
      links.map((link) => [Math.round(link.getBoundingClientRect().width), Math.round(link.getBoundingClientRect().height)]),
    );
    check(plates.length === 2 && plates.every(([width = 0, height = 0]) => width >= 44 && height >= 44), `${label}: the plates measure ${JSON.stringify(plates)}, under 44 x 44`);
    check((await page.locator(`${MENU_PLATES}[data-side-link="front"]`).getAttribute("aria-current")) === "true", `${label}: Breakfast isn't the current plate`);
    const focusable = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>("#cafe a[data-side-link]");
      link?.focus();
      return link !== null && document.activeElement === link;
    });
    check(!focusable, `${label}: a link on the hidden café side takes focus`);

    // Tapping Café turns the card.
    const before = sides.history;
    await page.locator(`${MENU_PLATES}[data-side-link="back"]`).click();
    const turned = await page
      .waitForFunction(
        () =>
          document.getElementById("cafe")?.checkVisibility() &&
          document.querySelector('[data-face-wrap="front"]')?.getAttribute("hidden") === "until-found" &&
          location.hash === "#cafe" &&
          document.activeElement?.id === "menu-back-title",
        undefined,
        { timeout: 1_200 },
      )
      .then(() => true, () => false);
    sides = await menuSides(page);
    check(turned && sides.history === before, `${label}: 1.2 s after tapping Café: ${JSON.stringify(sides)} (history ${before} before)`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/menu-cafe-390-${scheme}.png` });

    // Back to breakfast by its plate; then a hash into the hidden café side: the browser reveals it (beforematch) and the card follows.
    const breakfastPlate = page.locator(`${MENU_PLATES}[data-side-link="front"]`);
    const backToBreakfast = async () => {
      await breakfastPlate.click();
      await page.waitForFunction(() => document.activeElement?.id === "menu-front-title", undefined, { timeout: 2_000 }).catch(() => undefined);
    };
    await backToBreakfast();
    await page.evaluate(() => {
      location.hash = "#cafe";
    });
    const revealed = await page
      .waitForFunction(
        () => document.getElementById("cafe")?.checkVisibility() && document.querySelector('[data-face-wrap="front"]')?.getAttribute("hidden") === "until-found",
        undefined,
        { timeout: 2_000 },
      )
      .then(() => true, () => false);
    check(revealed, `${label}: location.hash = "#cafe" doesn't reveal the café: ${JSON.stringify(await menuSides(page))}`);

    // The card's own "on the other side", on the board.
    await backToBreakfast();
    await page.locator('#breakfast a[data-side-link="back"]').click();
    const board = await page
      .waitForFunction(() => document.getElementById("cafe")?.checkVisibility() && document.activeElement?.id === "menu-back-title", undefined, { timeout: 2_000 })
      .then(() => true, () => false);
    check(board, `${label}: the board's "on the other side" doesn't turn to the café's title: ${JSON.stringify(await menuSides(page))}`);
    check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
    await context.close();
  }

  // Still: the card swaps at once, and nothing animates.
  {
    const { context, page, errors } = await open(browser, viewports[0], "light", { still: true });
    await page.goto(`${base}/menu`, { waitUntil: "networkidle" });
    await page.locator("[data-menu-card][data-turn]").waitFor({ state: "attached" });
    await page.locator(`${MENU_PLATES}[data-side-link="back"]`).click();
    const running = await page.evaluate(() => document.getAnimations().length);
    const sides = await menuSides(page);
    check(running === 0 && sides.back && sides.focused === "menu-back-title", `/menu card (phone, Still): ${running} animations right after tapping Café, ${JSON.stringify(sides)}`);
    check(errors.length === 0, `/menu card (phone, Still): console errors: ${errors.join(" | ")}`);
    await context.close();
  }

  // A link to the café side opens on it, its top in view.
  {
    const { context, page, errors } = await open(browser, viewports[0], "light");
    await page.goto(`${base}/menu#cafe`, { waitUntil: "networkidle" });
    await page.locator("[data-menu-card][data-turn]").waitFor({ state: "attached" });
    await page.waitForTimeout(500);
    const sides = await menuSides(page);
    const top = await page.evaluate(() => Math.round(document.getElementById("cafe")?.getBoundingClientRect().top ?? NaN));
    check(sides.back && !sides.front && top >= 0 && top < viewports[0].height / 2, `/menu#cafe (phone): ${JSON.stringify(sides)}, the café's top at ${top}px`);
    check(errors.length === 0, `/menu#cafe (phone): console errors: ${errors.join(" | ")}`);
    await context.close();
  }

  // Without JavaScript: both sides, stacked, and the plates are jump links.
  {
    const context = await browser.newContext({ viewport: { width: viewports[0].width, height: viewports[0].height }, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${base}/menu`, { waitUntil: "load" });
    const found = await page.evaluate(() => ({
      turn: document.querySelector("[data-menu-card]")?.hasAttribute("data-turn") ?? true,
      hidden: document.querySelectorAll("[data-menu-card] [hidden]").length,
      plates: [...document.querySelectorAll('nav[aria-label="Sides of the menu card"] a')].map((link) => link.getAttribute("href")),
      front: document.getElementById("breakfast")?.getBoundingClientRect().toJSON() as DOMRect | undefined,
      back: document.getElementById("cafe")?.getBoundingClientRect().toJSON() as DOMRect | undefined,
    }));
    check(
      !found.turn && found.hidden === 0 && found.plates.join() === "#breakfast,#cafe" && Boolean(found.front?.height && found.back?.height) && (found.back?.top ?? 0) >= (found.front?.bottom ?? Infinity),
      `/menu without JavaScript: ${JSON.stringify(found)}`,
    );
    await context.close();
  }

  // A desktop: the two sides side by side, no plates and no turning.
  {
    const { context, page, errors } = await open(browser, viewports[1], "light");
    await page.goto(`${base}/menu`, { waitUntil: "networkidle" });
    const found = await page.evaluate(() => ({
      turn: document.querySelector("[data-menu-card]")?.hasAttribute("data-turn") ?? true,
      plates: document.querySelector('nav[aria-label="Sides of the menu card"]')?.checkVisibility() ?? true,
      front: document.getElementById("breakfast")?.getBoundingClientRect().toJSON() as DOMRect | undefined,
      back: document.getElementById("cafe")?.getBoundingClientRect().toJSON() as DOMRect | undefined,
    }));
    check(
      !found.turn && !found.plates && Math.abs((found.front?.top ?? 0) - (found.back?.top ?? 1)) < 1 && (found.back?.left ?? 0) >= (found.front?.right ?? Infinity),
      `/menu (desktop): ${JSON.stringify(found)}`,
    );
    check(errors.length === 0, `/menu (desktop): console errors: ${errors.join(" | ")}`);
    await context.close();
  }

  // Printed from a phone that shows one side: both sides print, without the plates, the PDFs' panel or the shades.
  {
    const { context, page } = await open(browser, viewports[0], "light");
    await page.goto(`${base}/menu`, { waitUntil: "networkidle" });
    await page.locator("[data-menu-card][data-turn]").waitFor({ state: "attached" });
    await page.emulateMedia({ media: "print" });
    const found = await page.evaluate(() => ({
      front: document.getElementById("breakfast")?.getBoundingClientRect().height ?? 0,
      back: document.getElementById("cafe")?.getBoundingClientRect().height ?? 0,
      shown: [...document.querySelectorAll('nav[aria-label="Sides of the menu card"], #menu-print-title, [data-shade]')].filter((element) => element.checkVisibility()).length,
    }));
    check(found.front > 0 && found.back > 0 && found.shown === 0, `/menu printed (phone): ${JSON.stringify(found)}`);
    await context.close();
  }
}

/**
 * Nothing on /menu shifts as it loads, the card's turn mode included: the sum
 * of its layout shifts without recent input, after load and 2 s at rest.
 */
async function menuLayoutShifts(browser: Browser) {
  for (const viewport of viewports) {
    const { context, page } = await open(browser, viewport, "light");
    await page.goto(`${base}/menu`, { waitUntil: "load" });
    const shift = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let sum = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
              if (!entry.hadRecentInput) sum += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
          setTimeout(() => resolve(sum), 2_000);
        }),
    );
    check(shift === 0, `/menu (${viewport.name}): layout shifts of ${shift.toFixed(4)} as it loads`);
    await context.close();
  }
}

/**
 * The menu card's two PDFs (npm run menu:pdf, lib/menu/print-spec.ts) as the
 * site serves them from public/menu: PDF 1.4, two pages, titled as the card
 * (read with the engine's own reader), kept out of search results, and both
 * linked from /menu.
 */
async function menuPdfs(context: BrowserContext) {
  const menuPage = await (await context.request.get(`${base}/menu`)).text();
  for (const edition of EDITION_LIST) {
    const response = await context.request.get(base + edition.url);
    const body = await response.body();
    const type = response.headers()["content-type"] ?? "";
    check(response.status() === 200 && type.startsWith("application/pdf"), `${edition.url}: HTTP ${response.status()} ${type}`);
    check(body.subarray(0, 8).toString("latin1") === "%PDF-1.4", `${edition.url}: starts "${body.subarray(0, 8).toString("latin1")}", not "%PDF-1.4"`);
    check(response.headers()["x-robots-tag"] === "noindex", `${edition.url}: X-Robots-Tag ${response.headers()["x-robots-tag"]}, expected noindex`);
    try {
      const pdf = readPdf(body);
      check(pdf.pages.length === 2 && pdf.info.Title === PDF_TITLE, `${edition.url}: ${pdf.pages.length} pages titled "${pdf.info.Title}", expected 2 titled "${PDF_TITLE}"`);
    } catch (error) {
      check(false, `${edition.url}: unreadable (${error instanceof Error ? error.message : String(error)})`);
    }
    check(menuPage.includes(`href="${edition.url}"`), `/menu: no link to ${edition.url}`);
  }
}

async function files(context: BrowserContext) {
  // The same paths with or without online booking.
  const allPages = sitePages(false);
  const expectations = [
    { path: "/robots.txt", type: "text/plain", contains: "Sitemap:" },
    { path: "/sitemap.xml", type: "xml", contains: "<lastmod>" },
    { path: "/llms.txt", type: "text/plain", contains: "# House of Jars" },
    { path: "/llms-full.txt", type: "text/plain", contains: "## Questions and answers" },
    { path: "/icon.svg", type: "image/svg+xml" },
    { path: "/apple-icon", type: "image/png" },
    { path: "/logo.png", type: "image/png" },
    ...allPages.map((page) => ({
      path: `${page.path === "/" ? "" : page.path}/opengraph-image`,
      type: "image/png",
    })),
  ];
  for (const { path, type, contains } of expectations as { path: string; type: string; contains?: string }[]) {
    const response = await context.request.get(base + path);
    const ok =
      response.status() === 200 &&
      (response.headers()["content-type"] ?? "").includes(type) &&
      (!contains || (await response.text()).includes(contains));
    check(ok, `${path}: HTTP ${response.status()} ${response.headers()["content-type"]}`);
  }

  const sitemap = await (await context.request.get(`${base}/sitemap.xml`)).text();
  for (const page of allPages) {
    const url = new URL(page.path, `${siteUrl}/`).toString();
    check(sitemap.includes(`<loc>${url}</loc>`), `sitemap.xml: no ${url}`);
  }

  // Served once INDEXNOW_KEY is set on the server; until then, not found.
  const key = await context.request.get(`${base}/indexnow-key.txt`);
  const keyText = (await key.text()).trim();
  check(
    key.status() === 404 || (key.status() === 200 && /^[A-Za-z0-9-]{8,128}$/.test(keyText)),
    `/indexnow-key.txt: HTTP ${key.status()} "${keyText.slice(0, 40)}"`,
  );
}

/** Security headers on pages, files and images, and the API routes refusing requests from other sites. */
/* ---------- Trips by card (docs/TRIPS_API.md) ---------- */

const [vangVieng] = FAKE_TRIP_ROUTES;
const minivan = vangVieng!.options[0]!;

/** The menu's own link for a departure: its words name the ride for a screen reader. */
const bookByCard = (page: Page) =>
  page.locator("#rides").getByRole("link", {
    name: new RegExp(`^Book by card\\s*: ${vangVieng!.from} to ${vangVieng!.to}, ${minivan.label}, departs ${minivan.departs}$`),
  });

/**
 * /trips: the rides menu and the card block only with Shadow Check-in selling
 * trips online; the menu first, with both prices, and the card block always
 * after the message form. Book by card on the menu chooses that departure in
 * the block, with nothing else on the page moved.
 */
async function tripsPage(browser: Browser, mode: BookingMode) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  await page.goto(`${base}/trips`, { waitUntil: "networkidle" });
  const catalogue = (await (await context.request.get(`${base}/api/trips`)).json()) as { online?: boolean };
  if (mode === "off") {
    check(catalogue.online === false, "/api/trips without Shadow Check-in: not { online: false }");
    check((await page.locator("#card").count()) === 0, "/trips without Shadow Check-in: a card block");
    check((await page.locator("#rides").count()) === 0, "/trips without Shadow Check-in: a rides menu");
  } else if (mode === "fake") {
    const card = page.locator("#card");
    const rides = page.locator("#rides");
    await card.getByRole("heading", { name: "Book a seat by card" }).waitFor();
    await rides.getByRole("heading", { name: "Rides and prices" }).waitFor();
    const order = await page.evaluate(() => [...document.querySelectorAll("main section[id]")].map((section) => section.id));
    const [ridesAt, askAt, cardAt] = ["rides", "ask", "card"].map((id) => order.indexOf(id));
    check(ridesAt! >= 0 && ridesAt! < askAt! && askAt! < cardAt!, `/trips: not the rides, the message form, then the card block (${order.join(", ")})`);
    const lead = (await card.textContent()) ?? "";
    check(/cash/i.test(lead) && lead.includes("much more than the price at the desk"), "/trips: the card block doesn't say cash at the desk costs less");

    // The menu: every ride the fake sells, its lowest prices on its line, and each departure's own two prices inside.
    const listed = await rides.locator("details").count();
    check(listed === FAKE_TRIP_ROUTES.length, `/trips: the menu lists ${listed} rides, the fake sells ${FAKE_TRIP_ROUTES.length}`);
    const intro = (await rides.textContent()) ?? "";
    check(/Cash at reception, the cheaper way/.test(intro) && /Card online, which costs more/.test(intro), "/trips: the menu doesn't say which price is which");
    check(!/\d\s?%|mark-?up/i.test(intro), "/trips: the menu names a percentage or a mark-up");
    const line = rides.locator("summary", { hasText: vangVieng!.to });
    const lineText = ((await line.textContent()) ?? "").replace(/\s+/g, " ");
    check(lineText.includes("from ₭180,000") && lineText.includes("from $14"), `/trips: the Vang Vieng line reads "${lineText}"`);
    check((await rides.locator("details[open]").count()) === 0, "/trips: a ride is open before anyone opened it");
    await line.click();
    const open = ((await rides.locator("details[open]").textContent()) ?? "").replace(/\s+/g, " ");
    check(open.includes("₭200,000") && open.includes("$16") && open.includes(`departs ${minivan.departs}`), `/trips: the open ride reads "${open}"`);
    const book = bookByCard(page);
    check((await book.getAttribute("href")) === `/trips?option=${minivan.id}#card`, `/trips: Book by card links to ${await book.getAttribute("href")}`);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(sideways <= 0, `/trips: the page scrolls sideways by ${sideways}px with a ride open`);
    await rides.screenshot({ path: `${outDir}/trips-rides-${viewports[0].width}-light.png` });

    // Book by card: that departure chosen in the card block, the address a link to it, and the block's title in focus.
    await book.click();
    const chosen = card.getByRole("radio", { name: new RegExp(`^${minivan.label}`) });
    await chosen.waitFor();
    check(await chosen.isChecked(), "/trips: Book by card on the menu didn't choose the departure in the card block");
    const address = new URL(page.url());
    check(address.searchParams.get("option") === minivan.id && address.hash === "#card", `/trips: after Book by card the address is ${address.pathname}${address.search}${address.hash}`);
    await page.waitForFunction(() => document.activeElement?.id === "card-title", null, { timeout: 5_000 }).catch(() => undefined);
    check(await page.evaluate(() => document.activeElement?.id === "card-title"), "/trips: after Book by card the card block's title isn't in focus");
    check(await card.getByLabel("Date", { exact: true }).isVisible(), "/trips: no date to choose after Book by card");
  }
  check(errors.length === 0, `/trips: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** One message to the door for AI assistants (lib/agents/mcp.ts), as an assistant sends it: no browser's headers. */
async function askAssistantsDoor(context: BrowserContext, method: string, params?: unknown) {
  const response = await context.request.post(`${base}/api/mcp`, {
    headers: { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
    data: { jsonrpc: "2.0", id: 1, method, ...(params === undefined ? {} : { params }) },
  });
  const body = (await response.json()) as { result?: { tools?: { name: string }[]; content?: { text?: string }[]; isError?: boolean } };
  return body.result ?? {};
}

/** The door for AI assistants offers its rides tools only where trips are sold by card, and answers from the same rides. */
async function tripsForAssistants(browser: Browser, mode: BookingMode) {
  if (mode === "live") return;
  const { context } = await open(browser, viewports[0], "light");
  const names = ((await askAssistantsDoor(context, "tools/list")).tools ?? []).map((tool) => tool.name);
  const offered = ["trips", "trip_booking_link"].filter((name) => names.includes(name));
  if (mode === "off") {
    check(offered.length === 0, `assistants: rides tools without Shadow Check-in (${names.join(", ")})`);
  } else {
    check(offered.length === 2, `assistants: the rides tools aren't offered (${names.join(", ")})`);
    const rides = await askAssistantsDoor(context, "tools/call", { name: "trips", arguments: { to: vangVieng!.to } });
    const text = rides.content?.[0]?.text ?? "";
    check(
      rides.isError !== true && text.includes("Cash at reception ₭200,000; by card $16.") && text.includes(`${siteUrl}/trips?option=${minivan.id}#card`),
      `assistants: the trips tool answered "${text.slice(0, 200)}"`,
    );
    check(!text.includes(FAKE_TRIP_ROUTES[1]!.to), `assistants: rides to ${vangVieng!.to} also list ${FAKE_TRIP_ROUTES[1]!.to}`);
    const link = await askAssistantsDoor(context, "tools/call", { name: "trip_booking_link", arguments: { option_id: minivan.id, travellers: 2 } });
    const linkText = link.content?.[0]?.text ?? "";
    check(
      link.isError !== true && linkText.includes(`${siteUrl}/trips?option=${minivan.id}&travellers=2#card`) && linkText.includes("₭400,000 for 2 travellers"),
      `assistants: trip_booking_link answered "${linkText.slice(0, 200)}"`,
    );
    const unknown = await askAssistantsDoor(context, "tools/call", { name: "trip_booking_link", arguments: { option_id: "0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b" } });
    check(unknown.isError === true, "assistants: a link for a departure nobody sells");
  }
  await context.close();
}

/**
 * Opens a page that records where the fake payment page sends the guest back
 * to (the return_url, on the canonical site rather than the site under test)
 * and sends the guest to the same path here instead.
 */
async function openTrips(browser: Browser, viewport: Viewport, scheme: Scheme, fake: FakeShadow) {
  const opened = await open(browser, viewport, scheme);
  const returns: string[] = [];
  await opened.context.route(`${fake.url}/pay/trips/**`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const answer = await route.fetch({ maxRedirects: 0 });
    const location = answer.headers().location ?? "";
    returns.push(location);
    const back = new URL(location, fake.url);
    return route.fulfill({ status: 303, headers: { location: base + back.pathname + back.search } });
  });
  return { ...opened, returns };
}

/**
 * Fills in the card block for the minivan to Vang Vieng, two travellers, and
 * ticks the terms. The ride is chosen on the menu of rides ("menu") or in
 * the block's own list of places ("form").
 */
async function fillTrip(page: Page, via: "menu" | "form" = "form") {
  const card = page.locator("#card");
  await card.getByRole("heading", { name: "Book a seat by card" }).waitFor();
  if (via === "menu") {
    await page.locator("#rides").locator("summary", { hasText: vangVieng!.to }).click();
    await bookByCard(page).click();
  } else {
    await card.getByLabel(`From ${vangVieng!.from} to`).selectOption(vangVieng!.id);
    await card.getByRole("radio", { name: new RegExp(`^${minivan.label}`) }).check();
  }
  const date = card.getByLabel("Date", { exact: true });
  const first = await date.getAttribute("min");
  await date.fill(first ?? "");
  await card.getByLabel("Travellers").selectOption("2");
  await card.getByLabel("Your name").fill("Smoke Test");
  await card.getByRole("textbox", { name: "Email" }).fill("smoke@example.com");
  await card.getByRole("checkbox", { name: /I agree to these terms/ }).check();
  return { card, date: first };
}

/** A guest books a seat by card, passes the fake payment page, and follows the booking from held to confirmed. */
async function tripsWalk(browser: Browser, viewport: Viewport, scheme: Scheme, fake: FakeShadow) {
  const { context, page, errors, returns } = await openTrips(browser, viewport, scheme, fake);
  const label = `trips by card (${viewport.name}, ${scheme})`;
  await page.goto(`${base}/trips#card`, { waitUntil: "networkidle" });
  // On a phone from the menu of rides, on a desktop from the block's own list.
  const { card, date } = await fillTrip(page, viewport === viewports[0] ? "menu" : "form");
  check(Boolean(date), `${label}: the date has no first bookable day`);
  const summary = card.getByRole("region", { name: "Your booking" });
  check(((await summary.textContent()) ?? "").includes("₭400,000"), `${label}: the summary doesn't show the cash price for two`);
  await card.screenshot({ path: `${outDir}/trips-card-${viewport.width}-${scheme}.png` });

  const button = card.getByRole("button", { name: /^Hold my seat/ });
  check(((await button.textContent()) ?? "").trim() === "Hold my seat: $32", `${label}: the button says "${(await button.textContent())?.trim()}"`);
  const before = fake.tripBookings.size;
  await button.click();
  await page.waitForURL(/\/pay\/trips\//);
  check(fake.tripBookings.size === before + 1, `${label}: the fake received ${fake.tripBookings.size - before} trip bookings, expected 1`);
  const sent = [...fake.tripBookings.values()].at(-1)!.request;
  check(sent.return_url === `${siteUrl}/trips/booking`, `${label}: return_url ${String(sent.return_url)}`);
  check(sent.unit_price === minivan.price && sent.travellers === 2 && sent.agree === true, `${label}: the booking sent was ${JSON.stringify(sent)}`);
  check(sent.terms_version === fake.tripTermsVersion(), `${label}: terms_version ${String(sent.terms_version)}`);

  await page.getByRole("button", { name: "Hold my card" }).click();
  await page.waitForURL(/\/trips\/booking\?trip=/);
  const back = new URL(returns[0] ?? `${siteUrl}/`);
  check(back.origin + back.pathname === `${siteUrl}/trips/booking` && /^\?trip=[0-9a-f-]{36}$/.test(back.search), `${label}: sent back to ${back.href}`);
  check(page.url().startsWith(`${base}/trips/booking?trip=`), `${label}: came back to ${page.url()}`);
  await page.getByRole("heading", { name: "Your card is held, not charged" }).waitFor();
  check((await page.locator("h1").count()) === 1, `${label}: the return page has ${await page.locator("h1").count()} h1 elements`);
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  check(Boolean(robots?.includes("noindex")), `${label}: the return page's robots is "${robots}"`);
  const text = (await page.locator("main").textContent()) ?? "";
  check(!text.includes("smoke@example.com") && !text.includes("Smoke Test"), `${label}: the return page shows personal data`);
  await page.screenshot({ path: `${outDir}/trips-held-${viewport.width}-${scheme}.png`, fullPage: true });

  const id = new URL(page.url()).searchParams.get("trip")!;
  fake.setTripStatus(id, "confirmed");
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Your seat is confirmed" }).waitFor();
  check(await page.getByText("Show this page or the email at reception.").isVisible(), `${label}: no "Show this page" on the ticket`);
  check(await page.getByRole("button", { name: "Print" }).isVisible(), `${label}: no Print button on the ticket`);
  await page.screenshot({ path: `${outDir}/trips-confirmed-${viewport.width}-${scheme}.png`, fullPage: true });
  check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
  await context.close();
}

/** The card price changes while the guest books: the new price is shown, and holding the seat again books at it. */
async function tripsPriceChange(browser: Browser, fake: FakeShadow) {
  const { context, page, errors } = await openTrips(browser, viewports[0], "light", fake);
  const label = "trips: price changed";
  try {
    await page.goto(`${base}/trips#card`, { waitUntil: "networkidle" });
    const { card } = await fillTrip(page);
    fake.setTripPrice(minivan.id, minivan.price + 200);
    await card.getByRole("button", { name: "Hold my seat: $32" }).click();
    const button = card.getByRole("button", { name: "Hold my seat: $36" });
    await button.waitFor();
    check(await card.getByRole("checkbox", { name: /I agree to these terms/ }).isChecked(), `${label}: the terms were unticked`);
    check((await card.getByLabel("Your name").inputValue()) === "Smoke Test", `${label}: the name typed was lost`);
    await button.click();
    await page.waitForURL(/\/pay\/trips\//);
    const sent = [...fake.tripBookings.values()].at(-1)!.request;
    check(sent.unit_price === minivan.price + 200, `${label}: booked at ${String(sent.unit_price)}`);
  } finally {
    fake.setTripPrice(minivan.id, minivan.price);
  }
  // The browser logs the 409 response.
  const unexpected = errors.filter((error) => !error.includes("409"));
  check(unexpected.length === 0, `${label}: console errors: ${unexpected.join(" | ")}`);
  await context.close();
}

/** A booking the return page can't find, and a catalogue in test mode the live site must not offer. */
async function tripsUnknownAndTest(browser: Browser, fake: FakeShadow) {
  const { context, page, errors } = await open(browser, viewports[0], "light");
  await page.goto(`${base}/trips/booking?trip=0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "We cannot find that booking" }).waitFor();
  check(await page.getByRole("link", { name: "Back to trips" }).isVisible(), "trips: an unknown booking has no link back to /trips");
  await page.goto(`${base}/trips/booking`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "We cannot find that booking" }).waitFor();

  fake.state.tripsTest = true;
  try {
    // The site keeps the catalogue for a minute.
    await page.waitForTimeout(61_000);
    const catalogue = (await (await context.request.get(`${base}/api/trips`)).json()) as { online?: boolean };
    check(catalogue.online === false, "trips: a test-mode catalogue is offered without BOOKING_TEST_PAYMENTS");
    await page.goto(`${base}/trips`, { waitUntil: "networkidle" });
    // The page may have been built with the rides in it: they go as soon as this visit's own answer says so.
    await page.locator("#rides").waitFor({ state: "detached", timeout: 10_000 }).catch(() => undefined);
    check((await page.locator("#card").count()) === 0, "trips: a card block for a test-mode catalogue");
    check((await page.locator("#rides").count()) === 0, "trips: a rides menu for a test-mode catalogue");
  } finally {
    fake.state.tripsTest = false;
  }
  const unexpected = errors.filter((error) => !error.includes("404"));
  check(unexpected.length === 0, `trips: unknown booking: console errors: ${unexpected.join(" | ")}`);
  await context.close();
}

async function security(context: BrowserContext) {
  for (const path of ["/", "/book", "/robots.txt", "/opengraph-image"]) {
    const headers = (await context.request.get(base + path)).headers();
    const csp = headers["content-security-policy"] ?? "";
    for (const directive of ["default-src 'self'", "connect-src 'self'", "object-src 'none'", "frame-ancestors 'none'"]) {
      check(csp.includes(directive), `${path}: Content-Security-Policy lacks ${directive}`);
    }
    check((headers["strict-transport-security"] ?? "").startsWith("max-age="), `${path}: no Strict-Transport-Security`);
    check(headers["x-content-type-options"] === "nosniff", `${path}: no X-Content-Type-Options`);
  }
  const crossSiteLookup = await context.request.get(`${base}/api/availability?check_in=2030-01-01&check_out=2030-01-02&guests=1`, {
    headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
  });
  check(crossSiteLookup.status() === 403, `/api/availability: a cross-site GET got ${crossSiteLookup.status()}, expected 403`);
  for (const path of ["/api/trips", "/api/trips/booking/0b3a0f2e-5c4d-4e7f-8a9b-0c1d2e3f4a5b"]) {
    const crossSiteGet = await context.request.get(base + path, { headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } });
    check(crossSiteGet.status() === 403, `${path}: a cross-site GET got ${crossSiteGet.status()}, expected 403`);
  }
  for (const api of ["/api/inquiry", "/api/booking", "/api/trips/booking", "/api/concierge", "/api/concierge/send"]) {
    const crossSite = await context.request.post(base + api, {
      data: {},
      headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    });
    check(crossSite.status() === 403, `${api}: a cross-site POST got ${crossSite.status()}, expected 403`);
    const simple = await context.request.post(base + api, { data: "{}", headers: { "content-type": "text/plain" } });
    check(simple.status() === 415, `${api}: a text/plain POST got ${simple.status()}, expected 415`);
  }
}

/** The busiest mobile paths, without opening a messenger or invoking a booking endpoint. */
async function guestShortcuts(browser: Browser) {
  const { context, page, errors } = await open(browser, viewports[0], "dark", { still: true, skipSplash: true });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  const opener = page.getByRole("link", { name: "See the real pod" });
  const tab = opener.locator("span");
  const box = await tab.boundingBox();
  check(box !== null && box.height <= 52 && box.y + box.height < viewports[0].height, "home: the photo shortcut should fit the first phone screen");
  await opener.click();
  const photosDialog = page.getByRole("dialog", { name: "House photos" });
  await photosDialog.getByAltText(photos.podCurtain.alt).waitFor();
  await photosDialog.getByRole("button", { name: "Next photo" }).click();
  await photosDialog.getByAltText(photos.podLadder.alt).waitFor();
  await page.keyboard.press("ArrowLeft");
  await photosDialog.getByAltText(photos.podCurtain.alt).waitFor();
  await photosDialog.getByRole("button", { name: "Lockers" }).click();
  await photosDialog.getByAltText(photos.locker.alt).waitFor();
  await page.keyboard.press("Escape");
  await photosDialog.waitFor({ state: "hidden" });
  check(await opener.evaluate((el) => el === document.activeElement), "gallery: closing should return focus to the picture");
  await page.locator("header summary").click();
  await page.locator('header details[open] a[href="/arrival"]').click();
  await page.getByRole("button", { name: "Show your driver" }).click();
  const driver = page.getByRole("dialog", { name: "Show your driver" });
  await driver.getByAltText(photos.entrance.alt).waitFor();
  check(await driver.locator('a[href^="tel:"]').isVisible(), "arrival: no tap-to-call link in driver view");
  check(await driver.evaluate((el) => el.clientWidth >= el.scrollWidth), "arrival: driver view overflows");
  await driver.getByRole("button", { name: "Close driver view" }).click();
  await driver.waitFor({ state: "hidden" });
  await page.goto(base + "/faq#deposit", { waitUntil: "networkidle" });
  check(await page.locator("#deposit[open]").isVisible(), "FAQ: a shared deposit link should reveal its answer");
  const search = page.locator('input[type="search"]');
  await search.fill("wifi");
  await page.locator("#comfort[open]").waitFor();
  check((await page.locator("main details[open]").count()) === 1, "FAQ: Wi-Fi should show one matching open answer");
  await search.fill("xyzxyz");
  check(await page.getByRole("search").locator("[data-ask-shadow]").isVisible(), "FAQ: no way to ask Shadow after an empty search");
  check(errors.length === 0, `guest shortcuts: console errors: ${errors.join(" | ")}`);
  await context.close();
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const fake = fakeShadowPort
    ? await startFakeShadow({ port: fakeShadowPort, key: process.env.SHADOW_INQUIRY_KEY || FAKE_SHADOW_KEY })
    : null;
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext();
    await files(context);
    await security(context);
    await budgets(context);
    await menuPdfs(context);
    const mode = await bookingMode(context, fake);
    console.log(
      {
        off: "Online booking: off (no Shadow Check-in), checking the booking sites and the team's contact details.",
        fake: `Online booking: on, against the fake Shadow Check-in at ${fake?.url}.`,
        live: "Online booking: on, against a real Shadow Check-in, so nothing is booked or sent.",
      }[mode],
    );
    await context.close();

    const routes = routesFor(mode !== "off");
    for (const route of routes) {
      for (const viewport of viewports) {
        for (const scheme of schemes) await visit(browser, route, viewport, scheme);
      }
    }
    // The acceptance shots and checks (docs/DESIGN.md §1).
    for (const viewport of [...viewports, laptop]) {
      for (const scheme of schemes) await hero(browser, viewport, scheme);
    }
    for (const viewport of viewports) {
      for (const scheme of schemes) await theatre(browser, viewport, scheme);
    }
    for (const viewport of viewports) await stillPages(browser, routes, viewport);
    await chosenTheme(browser, routes);
    await guestShortcuts(browser);
    await skipLink(browser);
    await bookingLink(browser, mode);
    await concierge(browser, viewports[0], "light");
    await concierge(browser, viewports[1], "dark");
    await bookingPages(browser, mode);
    await tripsPage(browser, mode);
    await tripsForAssistants(browser, mode);
    await bookingSoftNavigation(browser, mode, fake);
    await menuCard(browser);
    await menuLayoutShifts(browser);
    // Shadow has check_availability only when the site takes bookings online.
    if (mode !== "off") {
      let offset = 80;
      for (const viewport of viewports) {
        for (const scheme of schemes) await conciergeCard(browser, viewport, scheme, (offset += 3));
      }
    }
    if (mode === "fake" && fake) {
      await bookingWalk(browser, viewports[0], "light", fake, 10);
      await bookingWalk(browser, viewports[1], "light", fake, 12);
      await bookingWalk(browser, viewports[0], "dark", fake, 14);
      await bookingTaken(browser, fake);
      await bookingPriceChange(browser, fake);
      await bookingClosedAndBusy(browser, fake);
      await tripsWalk(browser, viewports[0], "light", fake);
      await tripsWalk(browser, viewports[1], "dark", fake);
      await tripsPriceChange(browser, fake);
      await tripsUnknownAndTest(browser, fake);
    }
    for (const viewport of viewports) await bookingForm(browser, viewport, mode, fake);
  } finally {
    await browser.close();
    await fake?.close();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} of ${checks} checks failed:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`All ${checks} checks passed against ${base}. Screenshots are in ./${outDir}.`);
}

await main();
