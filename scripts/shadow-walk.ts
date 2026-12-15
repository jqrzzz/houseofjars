/** Rebuild the private walkthrough after editing the house model (npm run shadow:walk). */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildHouseWalk } from "../lib/shadow/house-walk";
import { walkJson } from "../lib/shadow/walk";

const dir = join(process.cwd(), "shadow");
mkdirSync(dir, { recursive: true });
const walk = buildHouseWalk();
writeFileSync(join(dir, "house-walk.json"), walkJson(walk));
const beds = walk.stops.reduce((sum, stop) => sum + stop.beds.length, 0);
console.log(`wrote shadow/house-walk.json: ${walk.stops.length} stops, ${beds} beds`);
