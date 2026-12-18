import { describe, expect, it } from "vitest";
import { tripFromLink, tripLinks, tripRequestText } from "./request";

const contact = { whatsapp: "https://wa.me/8562023978946", email: "house@example.com" };

describe("trip enquiries", () => {
  it("keeps both bus and minivan in the preview, WhatsApp and email", () => {
    const trip = { ...tripFromLink("?kind=bus&to=Vang+Vieng"), date: "2026-10-09", people: 2, note: "Morning & afternoon." };
    const text = tripRequestText(trip);
    expect(text).toContain("bus or minivan options to Vang Vieng for 2 people on Friday 9 October 2026, with times and prices?");
    expect(text).not.toMatch(/book|hold|reserv|where can I buy/i);
    expect(text).toContain("Morning & afternoon.");
    const links = tripLinks(trip, contact);
    const email = new URL(links.email).searchParams;
    expect(email.get("subject")).toBe("Trip options: bus or minivan to Vang Vieng, Fri 9 Oct, 2 people");
    expect(email.get("body")).toBe(text);
    expect(new URL(links.whatsapp).searchParams.get("text")).toBe(text);
  });

  it.each([
    ["", "train options for 1 person"],
    ["?kind=tour&to=Buddha+Park", "tour options (Buddha Park) for 1 person"],
  ])("asks for information only when the date is open (%s)", (query, details) => {
    const text = tripRequestText(tripFromLink(query));
    expect(text).toContain(`${details}, with times and prices? My date is still open.`);
    expect(text).not.toMatch(/book|hold|reserv/i);
  });

  it("asks reception where to buy train tickets in both channels", () => {
    const trip = tripFromLink("?kind=train&to=Luang+Prabang");
    const text = tripRequestText(trip);
    expect(text).toContain("train options to Luang Prabang");
    expect(text).toContain("Where can I buy tickets?");
    expect(text).not.toMatch(/book|hold|reserv/i);
    const links = tripLinks(trip, contact);
    expect(new URL(links.whatsapp).searchParams.get("text")).toBe(text);
    expect(new URL(links.email).searchParams.get("body")).toBe(text);
  });
});
