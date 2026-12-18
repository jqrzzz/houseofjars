import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { faqFor } from "@/content/faq";
import { inlineToText } from "@/content/inline";
import { FaqList, searchFaq } from "./FaqList";

const groups = faqFor(false);
const ids = (query: string) => searchFaq(groups, query).flatMap((g) => g.entries.map((entry) => entry.id));

describe("guest questions", () => {
  it("renders native disclosures, answers and existing topic and question links before JavaScript", () => {
    const html = renderToStaticMarkup(createElement(FaqList, { groups }));
    expect(html).toContain('href="#arriving-and-leaving"');
    expect(html).toContain('id="arriving-and-leaving"');
    expect(html).toContain('href="/menu"');
    expect(html).toContain('type="search"');
    expect(html).toContain('role="status"');
    const entries = groups.flatMap((group) => group.entries);
    expect(html.match(/<summary\b/g)).toHaveLength(entries.length);
    for (const entry of entries) {
      expect(html).toContain(`<details id="${entry.id}"`);
      const text = html.split(`<details id="${entry.id}"`)[1]!.split("</details>")[0]!
        .replace(/<[^>]*>/g, "").replaceAll(" (opens in a new tab)", "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
      expect(text).toContain(inlineToText(entry.answer));
    }
  });

  it("finds visible answers and link text, even with accents, spaces and hyphens omitted", () => {
    for (const spelling of ["wifi", "Wi-Fi", "WI FI"]) expect(ids(spelling)).toEqual(["comfort"]);
    expect(ids("  CAFE MENU ")).toEqual(["breakfast"]);
    expect(ids("What time is breakfast?")).toContain("breakfast");
    expect(ids("checkin LATE")).toContain("reception");
    expect(ids("pickup airport")).toContain("airport");
    expect(ids("bottle refill")).toEqual(["water"]);
    expect(ids("luggage")).toContain("luggage");
  });

  it("searches only the selected booking policy and handles empty queries", () => {
    expect(searchFaq(groups, "  ")).toEqual(groups);
    expect(ids("unmatchedterm")).toEqual([]);
    expect(ids("free beds")).not.toContain("prices");
    const online = searchFaq(faqFor(true), "free beds");
    expect(online.flatMap((group) => group.entries).some((entry) => entry.id === "prices")).toBe(true);
  });
});
