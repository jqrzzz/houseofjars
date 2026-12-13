import { describe, expect, it } from "vitest";
import { highlightStart, plain } from "./highlight";

/*
 * Highlight links into the menu card (MenuCard.tsx): which words a link ending
 * #:~:text=… leads to. The card opens the café side for words only that side
 * has; smoke walks that on a phone at two speeds (scripts/smoke.ts, menuCard).
 */
const menu = "https://www.houseofjars.la/menu";

describe("the words a highlight link starts at", () => {
  it("reads them from the address the visit began at, lower case", () => {
    expect(highlightStart(`${menu}#:~:text=Espresso%20single`, "/menu")).toBe("espresso single");
    expect(highlightStart(`${menu}#:~:text=Latte`, "/menu")).toBe("latte");
  });

  it("takes the start: not the word before it, the end or the word after", () => {
    expect(highlightStart(`${menu}#:~:text=Espresso-,single`, "/menu")).toBe("single");
    expect(highlightStart(`${menu}#:~:text=Espresso%20single,30%2C000`, "/menu")).toBe("espresso single");
    expect(highlightStart(`${menu}#:~:text=single,-30`, "/menu")).toBe("single");
    expect(highlightStart(`${menu}#:~:text=Hot-,Espresso,single,-30`, "/menu")).toBe("espresso");
  });

  it("takes the first highlight of several, and one that follows an element's id", () => {
    expect(highlightStart(`${menu}#:~:text=Espresso%20single&text=Latte`, "/menu")).toBe("espresso single");
    expect(highlightStart(`${menu}#cafe:~:text=Mocha`, "/menu")).toBe("mocha");
  });

  it("reads white space as the page's text is read: each run one space", () => {
    expect(highlightStart(`${menu}#:~:text=Fresh%20%20milk%0A250%20ml`, "/menu")).toBe("fresh milk 250 ml");
    expect(plain("  Fresh\n   milk\t250 ml ")).toBe(" fresh milk 250 ml ");
    expect(plain(null)).toBe("");
  });

  it("has none without a highlight, with a broken one, or without a record of the visit", () => {
    expect(highlightStart(menu, "/menu")).toBe("");
    expect(highlightStart(`${menu}#cafe`, "/menu")).toBe("");
    expect(highlightStart(`${menu}#:~:text=`, "/menu")).toBe("");
    expect(highlightStart(`${menu}#:~:text=%E0%A4%A`, "/menu")).toBe("");
    expect(highlightStart(undefined, "/menu")).toBe("");
    expect(highlightStart("not an address", "/menu")).toBe("");
  });

  it("has none when the visit began on another page: the record is still that page's after a link inside the site", () => {
    expect(highlightStart("https://www.houseofjars.la/faq#:~:text=Espresso%20single", "/menu")).toBe("");
    expect(highlightStart(`${menu}#:~:text=Espresso%20single`, "/faq")).toBe("");
  });
});
