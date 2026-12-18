import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { whatsappUrl } from "@/content/identity";
import type { ChatMessage } from "@/lib/concierge/chat";
import { houseAnswer } from "@/lib/concierge/house-answer";
import { starterQuestions } from "@/lib/concierge/starters";
import { pages, siteUrl } from "@/lib/site";
import { ConciergePanel } from "./ConciergePanel";
import { ReplyActions } from "./ReplyActions";

function links(content: string, overrides: Partial<ChatMessage> = {}) {
  const html = renderToStaticMarkup(createElement(ReplyActions, {
    message: { content, role: "assistant", state: "final", ...overrides },
    onNavigate: () => {},
  }));
  return [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
}

describe("Shadow's mobile welcome", () => {
  it("keeps one mascot, the team link and starter questions just above the composer", () => {
    const html = renderToStaticMarkup(createElement(ConciergePanel, { open: true, prefill: null, onClose: () => {} }));
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toMatch(/Sabaidee!\s+How can I help with your stay\?/);
    expect(html).toContain("AI can make mistakes.");
    expect(html).toContain(`href="${pages.book.path}#contact"`);
    for (const question of starterQuestions("/")) expect(html).toContain(question);
    expect(html).toMatch(/<\/ul><\/div><form [^>]*>.*<textarea/);
    expect(html).toContain('role="status" aria-live="polite"');
  });
});

describe("Shortcuts on Shadow's latest answer", () => {
  it.each([
    ["How much is a pod?", [pages.book.path]],
    ["Can I check in after 21:00?", [pages.arrival.path, whatsappUrl()]],
    ["How do I get here from the airport?", [pages.arrival.path]],
    ["Where are you located?", [pages.arrival.path]],
    ["How do I book?", [pages.book.path, whatsappUrl()]],
    ["How do I get to the airport?", []],
    ["When is breakfast?", []],
    ["What time are quiet hours?", []],
  ] as const)("suggests relevant links for the FAQ answer to %s", (question, destinations) => {
    expect(links(houseAnswer(question, siteUrl, false))).toEqual(destinations);
  });

  it("never copies an address, phone number or chat text into a button", () => {
    expect(links("For availability, WhatsApp https://wa.me/000000?text=hello or visit https://example.org")).toEqual([
      pages.book.path, whatsappUrl(),
    ]);
  });

  it("waits for a complete answer and defers to the dated card when present", () => {
    const text = "Check availability on WhatsApp";
    expect(links(text, { role: "user" })).toEqual([]);
    expect(links(text, { state: "streaming" })).toEqual([]);
    expect(links(text, { state: "failed" })).toEqual([]);
    expect(links(text, { truncated: true })).toEqual([]);
    expect(links(text, { cards: [{
      check_in: "2026-10-01", check_out: "2026-10-02", guests: 1, nights: 1,
      rooms: [{ name: "Dorm H", kind: "mixed_dorm", free: 1 }],
    }] })).toEqual([]);
  });
});
