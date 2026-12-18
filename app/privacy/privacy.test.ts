import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./page";

/** The notice as a reader sees it, for a build with or without online booking. */
function notice(online: boolean): string {
  vi.stubEnv("SHADOW_API_URL", online ? "https://shadow.example" : "");
  vi.stubEnv("SHADOW_INQUIRY_KEY", online ? "key" : "");
  return renderToStaticMarkup(createElement(PrivacyPage))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:])/g, "$1");
}

describe("the privacy notice", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("without online booking, says the dates and trips go by WhatsApp or email, and describes no form", () => {
    const text = notice(false);
    expect(text).toContain("When you send us your dates or a trip");
    expect(text).toContain("open it in WhatsApp or your email app. Nothing passes through this website");
    expect(text).not.toContain("When you send a message from the booking page");
    expect(text).not.toContain("When you request a booking");
    expect(text).not.toMatch(/booking form|the form\b/);
    expect(text).toContain("Chat questions go to the AI when you press Send");
  });

  it("with online booking, describes both forms, and the trips page's hand-off", () => {
    const text = notice(true);
    expect(text).toContain("When you request a booking");
    expect(text).toContain("When you send a message from the booking page");
    expect(text).toContain("When you send us a trip");
    expect(text).toContain("you tick the consent box before submitting it");
  });

  it("with online booking, says what a trip booked by card sends, and that card details never touch the site", () => {
    const text = notice(true);
    expect(text).toContain("When you book a trip seat by card");
    expect(text).toContain("The departure, the date, the number of travellers, the price you were shown and the terms you agreed to.");
    expect(text).toContain("Your card details go straight to Stripe: they never touch this website");
    expect(text).toContain("Stripe takes card payments for trips booked by card");
    expect(text).toContain("the team never sees your card number. For your receipt the house keeps only the kind of card and its last four digits.");
    // Shadow Check-in's own periods (its trips clean-up): 30 and 90 days unconfirmed, a year after travel once confirmed.
    expect(text).toContain("if your seat is not confirmed, we delete your details within 90 days");
    expect(text).toContain("one year after the day of travel");
    const offline = notice(false);
    expect(offline).not.toContain("Stripe");
    expect(offline).not.toContain("by card");
  });

  it("describes the Shadow account connection and calendar check", () => {
    expect(notice(false)).toContain("Last updated 18 December 2026");
    for (const text of [notice(false), notice(true)]) {
      expect(text).toContain("recent conversation to Shadow Check-in and Anthropic");
      expect(text).toContain("A check does not hold a bed or make a booking.");
    }
  });

  it("names what the browser remembers, and that it stays on the device", () => {
    for (const text of [notice(false), notice(true)]) {
      expect(text).toContain("Day or Evening and Still choices (in local storage)");
      expect(text).toContain("the opening curtain this visit (in session storage); these stay on your device");
    }
  });
});
