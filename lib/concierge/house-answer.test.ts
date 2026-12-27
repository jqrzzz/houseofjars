import { describe, expect, it } from "vitest";
import { houseAnswer } from "./house-answer";

describe("Shadow without a model key", () => {
  it.each([
    ["Is a dorm bed still $8 a night?", "9 USD per pod per night"],
    ["How much is a bed?", "9 USD per pod per night"],
    ["How many pods per floor?", "13 pods for guests"],
    ["Is reception open 24/7?", "Reception closes at night"],
    ["Can I check in at midnight?", "JUU, our night guard"],
    ["How far is the airport?", "5.9 km (3.7 mi) by road"],
    ["What time can I check in?", "14:00"],
    ["Can I check in early?", "09:00"],
    ["Can I arrive at 11 pm?", "no regular check-in after that"],
    ["Can you pick me up at Wattay?", "don’t offer airport pickup"],
    ["How do I get to the airport?", "Pay the driver in cash"],
    ["What if I leave at 6 with a deposit?", "at least a day ahead"],
    ["Do you have a lower bunk?", "team will need to confirm"],
    ["Do you take Alipay?", "65 CNY"],
    ["Can I pay in Thai baht?", "300 THB"],
    ["My Booking.com card was declined", "securely in Booking.com"],
    ["What happens if my reservation is unpaid?", "15:00"],
    ["What are quiet hours?", "22:00"],
    ["Where can I refill my bottle?", "free drinking water"],
    ["Do you have shampoo?", "free in the showers"],
    ["I don’t eat eggs", "extra fruit and salad"],
    ["Can you book my train?", "Ask reception about train options"],
    ["Do you have lockers?", "locker number matches"],
    ["Is breakfast included?", "Breakfast is included"],
    ["Is it a quiet hostel?", "quiet"],
    ["Where can I rent a helicopter?", "WhatsApp"],
  ])("%s", (question, fact) => {
    const reply = houseAnswer(question, "https://www.houseofjars.la", false);
    expect(reply).toContain(fact);
    expect(reply).not.toMatch(/\$8|8 USD|24.hour reception|14 pods/);
  });

  it("answers train enquiries without treating reception as a question about opening hours", () => {
    const response = houseAnswer("Can I buy my train tickets at reception?", "https://www.houseofjars.la", false);
    expect(response).toMatch(/^Ask reception about train options/);
    expect(response).not.toMatch(/JUU|closes at night/);
  });

  it("keeps the hold deadline when payment and booking questions are combined", () => {
    const response = houseAnswer("Can I pay in baht or Alipay? How long is an unpaid booking held?", "https://www.houseofjars.la", false);
    for (const detail of ["300 THB", "65 CNY", "15:00"]) expect(response).toContain(detail);
  });

  it("answers the guest’s own question without replaying the FAQ’s yes or no", () => {
    const response = houseAnswer("Is it quiet at night?", "https://www.houseofjars.la", false);
    expect(response).toMatch(/^Quiet hours from 22:00/);
    expect(houseAnswer("Is it a party hostel?", "https://www.houseofjars.la", false)).toMatch(/^No\./);
  });

  it("keeps airport pickup and outbound help separate", () => {
    const ask = (q: string) => houseAnswer(q, "https://www.houseofjars.la", false);
    expect(ask("How do I get from Wattay Airport?")).not.toContain("Pay the driver");
    expect(ask("How much to the airport?")).not.toMatch(/50,000|pickup|USD/);
    expect(ask("When are quiet hours?")).not.toContain("07:00");
    expect(ask("How much is luggage storage?")).not.toContain("USD");
    expect(ask("How do I get the deposit refunded?")).not.toContain("cancel");
  });

  it("does not quote the bed rate as an airport fare", () => {
    expect(houseAnswer("How much is an airport taxi?", "https://www.houseofjars.la", false)).not.toContain("USD");
  });
});
