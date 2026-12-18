import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { primaryNav } from "@/lib/site";
import { ConciergeLauncher } from "../concierge/ConciergeLauncher";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

vi.mock("next/navigation", () => ({ usePathname: () => "/arrival" }));

const header = renderToStaticMarkup(createElement(SiteHeader));
const phone = header.match(/<details\b.*?<\/details>/s)?.[0] ?? "";
const paths = (html: string) => Array.from(html.matchAll(/href="([^"]+)"/g), ([, path]) => path);

describe("guest navigation", () => {
  it("puts arrival first and includes every main page once in a native phone menu", () => {
    expect(phone).toMatch(/<summary\b.*?>Menu<\/span>/);
    expect(phone).toContain('aria-label="Getting here"');
    expect(phone).toContain('aria-label="Your stay"');
    expect(phone).toContain('aria-label="Explore"');
    expect(phone).toMatch(/<a [^>]*aria-current="page"[^>]*>I’m arriving today<\/a>/);
    expect(paths(phone)[0]).toBe("/arrival");
    expect(paths(phone).sort()).toEqual(["/arrival", "/menu", "/guides", ...primaryNav.map(({ path }) => path)].sort());
  });

  it("keeps the desktop links in order and the theme control labelled", () => {
    expect(paths(header.match(/<nav\b.*?<\/nav>/s)?.[0] ?? "")).toEqual(primaryNav.map(({ path }) => path));
    expect(header).toContain('class="for-day">Dark</span>');
    expect(header).toContain('class="for-evening">Light</span>');
  });

  it("offers a native path back up from the phone dock and from the footer when it steps aside", () => {
    for (const component of [ConciergeLauncher, SiteFooter]) {
      expect(renderToStaticMarkup(createElement(component))).toMatch(/<a [^>]*href="#top"[^<]*Back to top/);
    }
  });
});
