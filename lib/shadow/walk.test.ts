import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { houseOfJars } from "@/lib/house/house-of-jars";
import { buildHouseWalk } from "./house-walk";
import { buildShadowProfile } from "./profile";
import { buildShadowWalk, walkJson, type WalkModel } from "./walk";

const walk = buildHouseWalk();
const dorms = walk.stops.filter((s) => s.kind === "sleep");

describe("the private House of Jars walkthrough", () => {
  it("matches the committed file (run npm run shadow:walk after changing the model)", () => {
    const json = walkJson(walk);
    expect(readFileSync(join(process.cwd(), "shadow/house-walk.json"), "utf8")).toBe(json);
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(512 * 1024);
    expect(walk).toMatchObject({ format: "shadow-walk", version: 1 });
  });

  it("walks only public stops from the street upstairs and leaves every stop for review", () => {
    expect(walk.stops.map((s) => [s.floor, s.kind, s.name])).toEqual([
      [0, "outside", "Terrace"],
      [0, "entrance", "Entrance"],
      [0, "shared", "Café"],
      [0, "reception", "Front desk"],
      [0, "shared", "Water"],
      [0, "wash", "Toilet"],
      [0, "stairs", "Stairs"],
      [1, "stairs", "First floor landing"],
      [1, "sleep", "Dorm H"],
      [1, "wash", "Women's bathroom"],
      [2, "stairs", "Second floor landing"],
      [2, "sleep", "Dorm J"],
      [2, "wash", "Men's bathroom"],
    ]);
    for (const stop of walk.stops) {
      expect(stop.confirmed).toBe(false);
      expect(stop.roomId).toBeNull();
      if (stop.kind !== "sleep") expect(stop.beds).toEqual([]);
      if (stop.floor === 2) expect(stop.note).toContain("copied from the first");
    }
    expect(walk.stops[0]?.note).toContain("approximate");
  });

  it("uses one decimetre grid across floors and keeps adjoining areas separate", () => {
    expect(walk.stops[0]).toMatchObject({ x: 0, y: 0, w: 44, d: 25 });
    expect(walk.stops[1]).toMatchObject({ x: 2, y: 26 });
    for (const room of dorms) expect(room).toMatchObject({ x: 2, y: 26, w: 40, d: 86 });
    for (const a of walk.stops) {
      for (const b of walk.stops) {
        if (a === b || a.floor !== b.floor) continue;
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.d <= b.y || b.y + b.d <= a.y).toBe(true);
      }
    }
  });

  it("matches all 28 profile labels, floors and bunk types, including the skipped numbers", () => {
    const rooms = buildShadowProfile().rooms;
    expect(dorms.flatMap((s) => s.beds)).toHaveLength(28);
    expect(dorms.map(({ name, floor, beds }) => ({ name, floor, beds: beds.map(({ name, type }) => ({ name, type })) }))).toEqual(
      rooms.map(({ name, floor, beds }) => ({ name, floor, beds: beds.map(({ name, type }) => ({ name, type })) })),
    );
  });

  it("keeps the seven real pairs on their recorded sides, with 09 above 08 and 17 across the doorway end", () => {
    // The owner's register, top then bottom. x increases rightwards from the street, y towards the back.
    const stacks = [
      ["01", "02", 84, 71], ["03", "05", 84, 47], ["06", "07", 84, 17],
      ["09", "08", 16, 15], ["11", "10", 16, 46], ["15", "12", 16, 76],
      ["17", "16", 26, 94],
    ] as const;
    for (const room of dorms) {
      const prefix = room.name.slice(-1);
      expect(room.beds).toHaveLength(14);
      for (const [top, bottom, x, y] of stacks) {
        expect(room.beds).toContainEqual({ name: prefix + top, type: "top_bunk", x, y, bedId: null });
        expect(room.beds).toContainEqual({ name: prefix + bottom, type: "bottom_bunk", x, y, bedId: null });
      }
    }
  });

  it("maps each physical pod centre to within half a percentage point of the source", () => {
    for (const fixture of houseOfJars.fixtures.filter((f) => f.type === "pod")) {
      const area = houseOfJars.areas.find((a) => a.id === fixture.area)!;
      const bed = dorms.find((s) => s.name === area.name)!.beds.find((b) => b.name === fixture.label)!;
      const { x0, x1, y0, y1 } = area.rect;
      const centreX = (fixture.box.x0 + fixture.box.x1) / 2;
      const centreY = (fixture.box.y0 + fixture.box.y1) / 2;
      expect(Math.abs(centreX - (x0 + (bed.x * (x1 - x0)) / 100))).toBeLessThanOrEqual((x1 - x0) / 200);
      expect(Math.abs(centreY - (y0 + (bed.y * (y1 - y0)) / 100))).toBeLessThanOrEqual((y1 - y0) / 200);
    }
  });
});

describe("another property", () => {
  const model: WalkModel = {
    floors: [{ id: "garden", level: -1 }],
    areas: [
      { id: "private", floor: "garden", name: "Private office", rect: { x0: 0, x1: 2, y0: 1, y1: 3 } },
      { id: "rose", floor: "garden", name: "Rose room", rect: { x0: 2, x1: 6, y0: 1, y1: 6 } },
    ],
    fixtures: [
      { area: "rose", floor: "garden", type: "bed", variant: "double", label: "R-1", box: { x0: 2, x1: 4, y0: 3, y1: 5 } },
    ],
  };
  const room = { area: "rose", kind: "sleep" } as const;

  it("uses only the chosen model, stops and notes, with bed centres relative to the room", () => {
    const areas = model.areas.map((area) => ({ ...area, note: "Private comment" }));
    expect(buildShadowWalk({ ...model, areas }, [room]).stops).toEqual([{
      name: "Rose room", kind: "sleep", floor: -1, x: 20, y: 10, w: 40, d: 50, note: "", confirmed: false, roomId: null,
      beds: [{ name: "R-1", type: "double", x: 25, y: 60, bedId: null }],
    }]);
    expect(() => buildShadowWalk(model, [])).toThrow(/one stop/);
    expect(() => buildShadowWalk(model, [{ ...room, note: "<tag>" }])).toThrow();
  });

  it("rejects broken routes, ambiguous beds and out-of-range data before export", () => {
    expect(() => buildShadowWalk(model, [{ ...room, area: "missing" }])).toThrow(/Unknown walk area/);
    expect(() => buildShadowWalk(model, [room, room])).toThrow(/overlaps/);
    expect(() => buildShadowWalk({ ...model, fixtures: [...model.fixtures, ...model.fixtures] }, [room])).toThrow(/Duplicate bed/);
    expect(() => buildShadowWalk(model, [{ ...room, rect: { x0: 2, x1: 2.5, y0: 1, y1: 6 } }])).toThrow(/outside/);
    expect(() => buildShadowWalk(model, [{ ...room, note: "two\nlines" }])).toThrow();
    expect(() => buildShadowWalk(model, [{ ...room, note: "a".repeat(301) }])).toThrow();
    expect(() => buildShadowWalk(model, Array(121).fill(room))).toThrow(/120 stops/);
  });
});
