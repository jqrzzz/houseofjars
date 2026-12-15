/** A portable Shadow walkthrough from the areas a property has chosen to share. */
import { z } from "zod";
import type { Rect } from "@/lib/house/types";

const percent = z.int().min(0).max(100);
const position = z.int().min(0).max(2000);
const size = z.int().min(1).max(500);
const bedSchema = z.object({
  name: z.string().trim().regex(/^[A-Za-z0-9_ -]{1,12}$/),
  type: z.enum(["top_bunk", "bottom_bunk", "single", "double"]).nullable(),
  x: percent,
  y: percent,
  bedId: z.null(),
});
const stopSchema = z.object({
  name: z.string().trim().min(1).max(60).regex(/^[^\p{Cc}\p{Zl}\p{Zp}<>]+$/u),
  kind: z.enum(["entrance", "reception", "sleep", "wash", "stairs", "shared", "outside", "staff"]),
  floor: z.int().min(-3).max(99),
  x: position,
  y: position,
  w: size,
  d: size,
  note: z.string().trim().max(300).regex(/^[^\p{Cc}\p{Zl}\p{Zp}<>]*$/u),
  confirmed: z.literal(false),
  roomId: z.null(),
  beds: z.array(bedSchema).max(120),
});

export type WalkBed = z.infer<typeof bedSchema>;
export type WalkStop = z.infer<typeof stopSchema>;
export type ShadowWalk = { format: "shadow-walk"; version: 1; stops: WalkStop[] };

/** The portion of a HouseModel needed here. A different property can supply just this, in metres. */
export interface WalkModel {
  readonly floors: readonly { id: string; level: number }[];
  readonly areas: readonly { id: string; floor: string; name: string; rect: Rect }[];
  readonly fixtures: readonly {
    area: string;
    floor: string;
    type: string;
    label?: string;
    variant?: string;
    box: Rect;
  }[];
}

/** Only these areas, in this order, and only these notes. The model may also contain staff information. */
export interface WalkStep {
  area: string;
  kind: WalkStop["kind"];
  name?: string;
  note?: string;
  /** Choose one rectangle for a shared or irregular space. */
  rect?: Rect;
}

function bedType(variant = ""): WalkBed["type"] {
  if (/\bupper\b/.test(variant)) return "top_bunk";
  if (/\blower\b/.test(variant)) return "bottom_bunk";
  return variant === "single" || variant === "double" ? variant : null;
}

function bedsIn(model: WalkModel, area: WalkModel["areas"][number], room: Rect): WalkBed[] {
  const beds = model.fixtures
    .filter((f) => f.area === area.id && (f.type === "pod" || f.type === "bed"))
    .map(({ floor, box, label, variant }) => {
      if (floor !== area.floor || !label) throw new Error(`Check the bed labels and floor for ${area.name}.`);
      const x = (box.x0 + box.x1) / 2;
      const y = (box.y0 + box.y1) / 2;
      if (x < room.x0 || x > room.x1 || y < room.y0 || y > room.y1) throw new Error(`${label} lies outside ${area.name}.`);
      return {
        name: label.trim(),
        type: bedType(variant),
        x: Math.round((100 * (x - room.x0)) / (room.x1 - room.x0)),
        y: Math.round((100 * (y - room.y0)) / (room.y1 - room.y0)),
        bedId: null,
      };
    });
  if (new Set(beds.map((b) => b.name.toLowerCase())).size !== beds.length) throw new Error(`Duplicate bed label in ${area.name}.`);
  return beds.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

export function buildShadowWalk(model: WalkModel, route: readonly WalkStep[]): ShadowWalk {
  if (!route.length) throw new Error("Select at least one stop.");
  if (route.length > 120) throw new Error("A walk can have at most 120 stops.");
  const steps = route.map((step) => {
    const area = model.areas.find((a) => a.id === step.area);
    if (!area) throw new Error(`Unknown walk area ${step.area}.`);
    return { step, area, rect: step.rect ?? area.rect };
  });
  // One origin for the whole building. Round edges, so adjacent rooms keep their shared boundary.
  const left = Math.min(0, ...steps.map(({ rect }) => rect.x0));
  const front = Math.min(0, ...steps.map(({ rect }) => rect.y0));
  const dm = (edge: number, origin: number) => Math.round((edge - origin) * 10);
  const stops: WalkStop[] = [];
  for (const { step, area, rect } of steps) {
    const x = dm(rect.x0, left);
    const y = dm(rect.y0, front);
    const stop = stopSchema.parse({
      name: step.name ?? area.name,
      kind: step.kind,
      floor: model.floors.find((f) => f.id === area.floor)?.level,
      x,
      y,
      w: dm(rect.x1, left) - x,
      d: dm(rect.y1, front) - y,
      note: step.note ?? "",
      confirmed: false,
      roomId: null,
      beds: step.kind === "sleep" ? bedsIn(model, area, rect) : [],
    });
    const overlap = stops.find((s) => s.floor === stop.floor && x < s.x + s.w && s.x < x + stop.w && y < s.y + s.d && s.y < y + stop.d);
    if (overlap) throw new Error(`${stop.name} overlaps ${overlap.name} on floor ${stop.floor}.`);
    stops.push(stop);
  }
  return { format: "shadow-walk", version: 1, stops };
}

export function walkJson(walk: ShadowWalk): string {
  const json = `${JSON.stringify(walk, null, 2)}\n`;
  if (Buffer.byteLength(json) > 512 * 1024) throw new Error("The walk exceeds Shadow's 512 KiB limit.");
  return json;
}
