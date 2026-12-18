import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { policies, times } from "@/content/stay";
import { DirectRequest } from "./DirectRequest";

describe("the direct booking ticket", () => {
  it("shows an estimate and separate deposit with only the two guest-initiated contact actions", () => {
    const html = renderToStaticMarkup(createElement(DirectRequest, {
      whatsapp: "https://wa.me/0",
      email: "desk@example.com",
      pricing: { usd: policies.directRates.value.usd, deposit: policies.deposit.value.amount, cutoff: times.checkInUntil.value },
    }));
    expect(html).toContain("Estimated US$18 by card");
    expect(html.indexOf("Estimated US$")).toBeLessThan(html.indexOf("<details"));
    expect(html).toContain("1 guest · 2 nights · Breakfast included");
    expect(html).toContain(`Separate refundable deposit of ${policies.deposit.value.amount} per guest`);
    expect(html).toContain("Arrival time &amp; pod preferences");
    expect(html).toContain("Ask about availability on WhatsApp");
    expect(html).toContain("Your bed is booked once reception confirms.");
    expect(html.indexOf("</details>")).toBeLessThan(html.indexOf('data-booking-action="whatsapp"'));
    expect(html.match(/data-booking-action=/g)).toHaveLength(2);
    expect(html).toMatch(/href="https:\/\/wa.me\/0\?text=[^"]+" data-booking-action="whatsapp"/);
    expect(html).toMatch(/href="mailto:desk@example.com\?subject=[^"]+" data-booking-action="email"/);
    expect(html).not.toContain("<form");
  });
});
