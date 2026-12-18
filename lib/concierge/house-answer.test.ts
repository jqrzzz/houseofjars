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
    ["Is breakfast included?", "Breakfast is included"],
    ["Is it a quiet hostel?", "quiet"],
    ["Where can I rent a helicopter?", "WhatsApp"],
  ])("%s", (question, fact) => {
    const reply = houseAnswer(question, "https://www.houseofjars.la", false);
    expect(reply).toContain(fact);
    expect(reply).not.toMatch(/\$8|8 USD|24.hour reception|14 pods/);
  });

  it("does not quote the bed rate as an airport fare", () => {
    expect(houseAnswer("How much is an airport taxi?", "https://www.houseofjars.la", false)).not.toContain("USD");
  });
});
