import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { airportTransport } from "@/content/area";
import { stationArrival } from "@/content/faq";
import { addressLines, identity, mapsSearch, whatsappUrl } from "@/content/identity";
import { photos } from "@/content/photos";
import { breakfast, policies, staff, times } from "@/content/stay";
import { pages } from "@/lib/site";
import ArrivalPage, { metadata } from "./page";

const html = renderToStaticMarkup(createElement(ArrivalPage));
const text = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]*>/g, " ");

describe("the arrival guide", () => {
  it("is shareable at its own URL with a readable driver card before the travel notes", () => {
    expect(metadata.alternates?.canonical).toBe(pages.arrival.path);
    expect(html).toContain("Share guide");
    expect(html).toContain("Copy address and driver message");
    expect(html).toContain('lang="lo"');
    expect(html).toContain(`lang="en">${identity.name.value}</strong>`);
    for (const line of addressLines()) expect(text).toContain(line);
    expect(html.replaceAll("&amp;", "&")).toContain(`href="${mapsSearch}"`);
    expect(html).toContain(`href="${whatsappUrl()}"`);
    expect(html).toContain(`href="tel:${identity.contact.phone.value.e164}"`);
    expect(html).toContain(`alt="${photos.entrance.alt}"`);
    expect(html.indexOf(photos.entrance.alt)).toBeLessThan(html.indexOf('id="transport"'));
  });

  it("separates independent arrivals from rides to the airport arranged at reception", () => {
    const [arrival, departure] = html.split('id="departure"');
    expect(arrival).toContain(airportTransport.value.arrival);
    expect(arrival).toContain(airportTransport.value.fare);
    expect(arrival).toContain(stationArrival);
    expect(arrival).not.toContain(airportTransport.value.departure);
    expect(departure).toContain(airportTransport.value.departure);
  });

  it("keeps each deadline, check-in rule and rate tied to the house's current facts", () => {
    for (const fact of [policies.unpaidHold, staff.hours, policies.earlyDeparture, breakfast.hours]) {
      expect(text).toContain(typeof fact.value === "string" ? fact.value : fact.value.late);
    }
    expect(text).toContain(`Check-in ${times.checkIn.value}–${times.checkInUntil.value}`);
    expect(text).toContain("Bring your passport");
    expect(text).toContain(`Quiet hours ${times.quietHours!.value}.`);
    expect(text).toContain(`Refundable deposit of ${policies.deposit.value.amount}`);
    const { usd, kip, baht, alipay } = policies.directRates.value;
    for (const rate of [`US$${usd}`, kip, baht, alipay]) expect(text).toContain(rate);
  });
});
