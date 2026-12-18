import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { photos } from "@/content/photos";
import { HousePhotos } from "./HousePhotos";

it("shows three lazy-loaded house photos and links to the full gallery", () => {
  const html = renderToStaticMarkup(createElement(HousePhotos));
  expect(html.match(/<img\b/g)).toHaveLength(3);
  expect(html.match(/loading="lazy"/g)).toHaveLength(3);
  for (const photo of [photos.dormCorridor, photos.podCurtain, photos.wallOfJars]) {
    expect(html).toContain(`alt="${photo.alt}"`);
    expect(html).toContain(photo.caption);
  }
  expect(html).toContain('href="/book#photos"');
});
