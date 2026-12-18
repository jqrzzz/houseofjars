"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** The page this page load counted last; null before its first. */
let counted: string | null = null;

/** Where the browser came from, without the path: "https://www.google.com", "android-app://com.google.android.gm". */
function cameFrom(): string | null {
  try {
    const from = new URL(document.referrer);
    return `${from.protocol}//${from.host}`;
  } catch {
    return null;
  }
}

function count(report: object) {
  fetch("/api/page-view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(report),
    referrerPolicy: "origin",
    credentials: "omit",
    keepalive: true,
  }).catch(() => {
    // Not counted; the visitor never notices.
  });
}

// Count the link chosen, never its URL, message, or any form fields.
function clicked(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || (event.type === "auxclick" && event.button !== 1)) return;
  const { destination, bookingAction } = link.dataset;
  if (destination) return count({ measure: "destination", value: destination });
  const platform = link.hostname === "www.booking.com" ? "booking" : link.hostname === "www.agoda.com" ? "agoda" : undefined;
  if (platform || bookingAction) count({ measure: "booking_click", value: platform || bookingAction });
}

function optedOut() {
  return navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/**
 * Tells the site's server that a page was seen (POST /api/page-view, which
 * adds it to the house's counts in Shadow). Nothing is stored in the browser
 * and no cookie is set. The first page the browser loads also says where it
 * came from (the site before, without its path, and a link's own utm_source),
 * which the server reduces to a name such as "google" or "chatgpt". A browser
 * that asks sites not to follow it (Do Not Track, Global Privacy Control) is
 * not counted.
 */
export function PageCounter() {
  const path = usePathname();

  useEffect(() => {
    if (optedOut()) return;
    document.addEventListener("click", clicked, true);
    document.addEventListener("auxclick", clicked, true);
    return () => {
      document.removeEventListener("click", clicked, true);
      document.removeEventListener("auxclick", clicked, true);
    };
  }, []);

  useEffect(() => {
    if (optedOut()) return;
    // Once per page seen, however often React runs this (twice in development).
    if (path === counted) return;
    // A page reloaded, or come back to with Back, is not a new visit.
    const navigation = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const landing = counted === null && navigation?.type !== "reload" && navigation?.type !== "back_forward";
    counted = path;
    const view = landing
      ? { path, landing, referrer: cameFrom(), utm_source: new URLSearchParams(window.location.search).get("utm_source") }
      : { path };
    count(view);
  }, [path]);

  return null;
}
