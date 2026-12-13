"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchTripCatalogue } from "@/lib/trips/flow";
import type { OpenCatalogue, TripCatalogue } from "@/lib/trips/types";

/** A departure chosen in the rides menu, for the card form; `turn` counts the choices, so the same one can be chosen again. */
export interface TripPick {
  readonly optionId: string;
  readonly turn: number;
}

interface Trips {
  /** The rides the house sells by card: the published ones at first, then Shadow's own answer for this visit. */
  readonly catalogue: OpenCatalogue | null;
  /** Shadow has answered for this visit: the card form may take a booking. */
  readonly live: boolean;
  readonly pick: TripPick | null;
  /** The rides menu chose a departure: the card form takes it up. */
  choose(optionId: string): void;
  /** Asks Shadow again (a new price, new terms, a departure gone). An answer that is open replaces the rides. */
  refresh(): Promise<TripCatalogue>;
}

const TripsContext = createContext<Trips | null>(null);

/**
 * The rides on /trips, shared by the menu and the card form. The page gives
 * the rides it was built with (lib/trips/published.ts), so the menu is in the
 * page's HTML for a search engine, an assistant and a slow phone alike. Once
 * the page runs, Shadow Check-in is asked for this visit (GET /api/trips) and
 * its answer is the truth from then on: the same rides as a rule, a new price
 * when one changed since the page was built, or none at all, in which case
 * the menu and the form both go and the page is as it always was.
 */
export function TripsLive({ published, children }: { published: OpenCatalogue | null; children: ReactNode }) {
  const [state, setState] = useState<{ catalogue: OpenCatalogue | null; live: boolean }>({ catalogue: published, live: false });
  const [pick, setPick] = useState<TripPick | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchTripCatalogue(controller.signal).then((answer) => {
      // A lookup that was called off (the page was left) says nothing about the rides.
      if (!controller.signal.aborted) setState({ catalogue: answer.online ? answer : null, live: true });
    });
    return () => controller.abort();
  }, []);

  const choose = useCallback((optionId: string) => {
    setPick((before) => ({ optionId, turn: (before?.turn ?? 0) + 1 }));
  }, []);

  const refresh = useCallback(async () => {
    const answer = await fetchTripCatalogue();
    // Closed now: the form says so in its own words and keeps what the guest wrote, so the rides stay as they were.
    if (answer.online) setState({ catalogue: answer, live: true });
    return answer;
  }, []);

  const trips = useMemo<Trips>(() => ({ ...state, pick, choose, refresh }), [state, pick, choose, refresh]);
  return <TripsContext value={trips}>{children}</TripsContext>;
}

/** The rides, inside TripsLive. */
export function useTrips(): Trips {
  const trips = useContext(TripsContext);
  if (!trips) throw new Error("useTrips needs TripsLive around it");
  return trips;
}
