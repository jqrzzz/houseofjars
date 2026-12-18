import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RealPhotos } from "@/components/book/RealPhotos";
import { Hero } from "@/components/home/Hero";
import { photos } from "@/content/photos";
import { gallery, groups, nextIndex, swipeStep } from "./gallery";

describe("guest photo gallery", () => {
  it("gives every real house photo exactly one place in a category", () => {
    expect(gallery.map(({ key }) => key).sort()).toEqual(Object.keys(photos).sort());
    expect(groups.every((group) => gallery.some(({ name }) => group.name === name))).toBe(true);
  });

  it("keeps the entire gallery and direct photo links available before hydration", () => {
    const html = renderToStaticMarkup(createElement(RealPhotos));
    expect(html.match(/loading="lazy"/g)).toHaveLength(gallery.length);
    expect(html).not.toContain("<dialog");
    for (const { key } of gallery) {
      expect(html).toContain(`href="${photos[key].src}"`);
      expect(html).toContain(`alt="${photos[key].alt}"`);
    }
  });

  it("links the hero to a real pod and the arrival guide without loading the gallery", () => {
    const html = renderToStaticMarkup(createElement(Hero));
    expect(html).toContain(`href="${photos.podCurtain.src}"`);
    expect(html).toContain("See the real pod");
    expect(html).toContain('href="/arrival"');
    expect(html).toContain(photos.dormCorridor.drawnAlt);
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain(photos.podCurtain.alt);
  });

  it("wraps in either direction and ignores vertical swipes and taps", () => {
    expect(nextIndex(0, -1)).toBe(gallery.length - 1);
    expect(nextIndex(gallery.length - 1, 1)).toBe(0);
    expect(nextIndex(3, 1)).toBe(4);
    expect(swipeStep(90, 8)).toBe(-1);
    expect(swipeStep(-70, -24)).toBe(1);
    expect(swipeStep(4, 3)).toBe(0);
    expect(swipeStep(-75, 75)).toBe(0);
    expect(swipeStep(45, 135)).toBe(0);
  });
});
