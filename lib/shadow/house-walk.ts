import { houseOfJars } from "@/lib/house/house-of-jars";
import { buildShadowWalk } from "./walk";

const stacks = "On the plan, three stacks run along each side and one lies across by the door. Check the sides and the bunk labels in person, especially 09 above 08.";
const floor2 = "The second floor was copied from the first and has yet to be photographed.";

/** Public stops only. Leave staff spaces, fixture notes and route instructions in the source model. */
export function buildHouseWalk() {
  function rect(id: string) {
    const area = houseOfJars.areas.find((a) => a.id === id);
    if (!area) throw new Error(`Missing area ${id}.`);
    return area.rect;
  }
  // The model nests the door and desk inside the café. Show the seating side as its own stop.
  const seating = { ...rect("cafe"), x0: Math.max(rect("entrance").x1, rect("desk").x1) };
  return buildShadowWalk(houseOfJars, [
    { area: "terrace", kind: "outside", note: "Start at the street facing the house. Sizes and positions throughout this plan are approximate." },
    { area: "entrance", kind: "entrance", note: "Enter through the glass door on the left." },
    { area: "cafe", kind: "shared", rect: seating, note: "The plan marks the seating side of the café. Check its extent beside the counter." },
    { area: "desk", kind: "reception", note: "The café counter doubles as the front desk." },
    { area: "water", kind: "shared", note: "Find drinking water along the right wall beside the stairs." },
    { area: "toilet-ground", kind: "wash", note: "Pass the stairs and turn left for the shared toilet." },
    { area: "stairs-ground", kind: "stairs", note: "Return to the foot of the stairs. Take off shoes before going up." },
    { area: "landing-1", kind: "stairs", name: "First floor landing", note: "Leave shoes in the cubbies here." },
    { area: "dorm-h", kind: "sleep", note: stacks },
    { area: "bath-women", kind: "wash", note: "Cross the landing to the back of the house." },
    { area: "landing-2", kind: "stairs", name: "Second floor landing", note: `${floor2} Check the stairs and doorways.` },
    { area: "dorm-j", kind: "sleep", note: `${floor2} ${stacks}` },
    { area: "bath-men", kind: "wash", note: `${floor2} Check the bathroom location.` },
  ]);
}
