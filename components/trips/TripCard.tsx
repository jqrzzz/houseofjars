"use client";

import dynamic from "next/dynamic";
import { useTrips } from "./TripsLive";

const TripBooking = dynamic(() => import("./TripBooking").then((module) => module.TripBooking));

/**
 * Booking a seat by card in its own chunk, fetched only on /trips, only in a
 * build with Shadow Check-in's address and key (app/trips/page.tsx), and only
 * while there are rides to book: while the house sells no trips by card a
 * visitor downloads none of it. The block itself still waits for Shadow's
 * answer for this visit (TripBooking.tsx).
 */
export function TripCard() {
  const { catalogue } = useTrips();
  return catalogue ? <TripBooking /> : null;
}
