import { menu, type MenuDrink } from "@/content/menu";
import { joinList, orList } from "@/content/text";

/*
 * The café's menu in sentences, from content/menu.ts: what is served, hot
 * and iced, what a staying guest's breakfast is and which drinks it can be
 * changed to, for Shadow (lib/concierge/knowledge.ts) and for the file
 * assistants read (llms-full.txt, lib/llms.ts). No prices: Shadow quotes no
 * money he was not given in a sentence about it (lib/concierge/guard.ts), and
 * llms-full.txt is held to the same rule, so both send the reader to the
 * menu page, where the card (lib/menu/card.ts) prints every price.
 */

/** "Espresso (single)", "Fresh milk (250 ml, cold)", "Latte": a name with the menu's small print. */
function label(item: { readonly name: string; readonly detail?: string }): string {
  return item.detail ? `${item.name} (${item.detail})` : item.name;
}

const served = (drinks: readonly MenuDrink[], how: "hot" | "iced") => drinks.filter((drink) => drink[how] !== null).map(label);

/**
 * The menu, a sentence to a line, ending on the page that has the prices.
 * Deterministic, so Shadow's cached prompt stays byte for byte the same.
 */
export function menuInWords(menuPage: string): string[] {
  const { stayingGuests } = menu;
  const drinks = menu.drinks.value;
  return [
    `Coffee and tea, hot: ${joinList(served(drinks, "hot"))}.`,
    `Iced or cold: ${joinList(served(drinks, "iced"))}.`,
    `Breakfast from the café menu, for anyone: ${menu.breakfast.value.map(label).join("; ")}.`,
    `A staying guest's included breakfast is ${joinList(stayingGuests.plate.value)}, with ${orList(stayingGuests.drink.value.map((drink) => `a ${drink}`))}.`,
    `For an extra charge, a staying guest can change that drink to: ${orList(stayingGuests.change.value.map(label))}.`,
    `${stayingGuests.another.value} Added to the plate for an extra charge: ${joinList(stayingGuests.add.value.map((item) => label(item).toLowerCase()))}.`,
    menu.eggs.value,
    ...(menu.cashOnly.value ? ["The café takes cash only."] : []),
    `Every price is on the menu page, which also has the card to print: ${menuPage}`,
  ];
}
