"use client";

import dynamic from "next/dynamic";

/**
 * Booking a seat by card in its own chunk, fetched only on /trips and only in
 * a build with Shadow Check-in's address and key (app/trips/page.tsx). Until
 * Shadow says trips are sold by card it renders nothing.
 */
export const TripCard = dynamic(() => import("./TripBooking").then((module) => module.TripBooking));
