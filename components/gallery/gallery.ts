import type { photos } from "@/content/photos";

export type PhotoKey = keyof typeof photos;

// Categories are shortcuts within one continuous gallery, so a swipe never
// runs into a dead end (including when starting on the single locker photo).
export const groups = [
  { name: "Pods", keys: ["podCurtain", "podLadder"] },
  { name: "Dorms", keys: ["dormCorridor", "dormFan"] },
  { name: "Lockers", keys: ["locker"] },
  { name: "House", keys: ["wallOfJars", "stairsJar", "lamp", "entrance"] },
] as const satisfies readonly { name: string; keys: readonly PhotoKey[] }[];

export const gallery = groups.flatMap(({ name, keys }) => keys.map((key) => ({ key, name })));

export function nextIndex(current: number, step: 1 | -1) {
  return (current + step + gallery.length) % gallery.length;
}

/** Ignore taps, small adjustments and mostly vertical gestures. */
export function swipeStep(x: number, y: number) {
  if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(y) * 1.5) return 0;
  return x < 0 ? 1 : -1;
}
