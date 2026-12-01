import { describe, expect, it } from "vitest";
import { kip, menu } from "@/content/menu";
import { mentionsMoney } from "@/lib/concierge/guard";
import { buildHouseKnowledge } from "@/lib/concierge/knowledge";
import { buildSystemPrompt } from "@/lib/concierge/prompt";
import { buildLlmsFullTxt } from "@/lib/llms";
import { cardPrices } from "./card";
import { menuInWords } from "./words";

const site = "https://thehouseofjars.com";
const page = `${site}/menu`;
const words = menuInWords(page);
const text = words.join("\n");

describe("the café menu in words", () => {
  it("names every drink the card prices, hot and iced, with the menu's small print", () => {
    const [hot, iced] = words;
    for (const drink of menu.drinks.value) {
      const name = drink.detail ? `${drink.name} (${drink.detail})` : drink.name;
      expect(hot!.includes(name), `${name} hot`).toBe(drink.hot !== null);
      expect(iced!.includes(name), `${name} iced`).toBe(drink.iced !== null);
    }
    expect(hot).toBe(
      "Coffee and tea, hot: Espresso (single), Espresso (double), Americano, Cappuccino, Latte, Mocha, Chocolate, Lipton tea, Honey ginger tea and Fresh milk (180 ml).",
    );
    expect(iced).toBe("Iced or cold: Americano, Cappuccino, Latte, Mocha, Chocolate and Fresh milk (250 ml, cold).");
  });

  it("says what a staying guest's breakfast is, and every drink it can be changed to", () => {
    expect(text).toContain("A staying guest's included breakfast is 2 fried eggs, salad, baguette and fruit, with a hot Americano, a hot espresso or a hot Lipton tea.");
    for (const item of menu.stayingGuests.change.value) expect(text).toContain(item.detail ? `${item.name} (${item.detail})` : item.name);
    expect(text).toContain("Added to the plate for an extra charge: egg.");
    expect(text).toContain("The café takes cash only.");
  });

  it("gives none of the card's prices, and no money: the menu page has them", () => {
    for (const price of new Set([...cardPrices("front"), ...cardPrices("back")])) expect(text).not.toContain(kip(price));
    expect(text).not.toMatch(/\d{2},\d{3}|\b(?:kip|LAK)\b/i);
    expect(mentionsMoney(text)).toBe(false);
    expect(words.at(-1)).toBe(`Every price is on the menu page, which also has the card to print: ${page}`);
  });

  it("is what Shadow knows about the café and what llms-full.txt says, each line once", () => {
    for (const onlineBooking of [false, true]) {
      const knowledge = buildHouseKnowledge(site, { onlineBooking });
      const full = buildLlmsFullTxt(site, { onlineBooking });
      for (const line of words) {
        expect(knowledge.split(`- ${line}`)).toHaveLength(2);
        expect(full.split(`- ${line}`)).toHaveLength(2);
      }
      expect(full).toContain("\n## Café menu\n");
    }
  });

  it("has Shadow link the menu page for a café price, and never the booking sites", () => {
    for (const onlineBooking of [false, true]) {
      const prompt = buildSystemPrompt(site, { onlineBooking });
      expect(prompt).toContain("- The café's prices are on the menu page, whose link is in the knowledge below.");
      expect(prompt).toContain("A question about the café is never one for the booking sites.");
      expect(prompt).toContain(page);
    }
  });
});
