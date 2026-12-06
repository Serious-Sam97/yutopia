// The detective's sound candidates (docs/plan/172-detective-in-depth.md phase 17): each slot's searches on Freesound
// (CC0, the most downloaded first — tools/sfx-search.mjs) → tools/sfx-detective.json, for tools/sfx-weather.mjs
// (LIST=tools/sfx-detective.json DIR=detective) to fetch and cut into public/sfx/detective. The game plays a slot's
// first candidate's takes (case-sound.ts, its own makings kept for a slot with none); the json's `pick` chooses
// another.
//   node tools/sfx-detective-search.mjs
//   ONLY=geiger,wings node tools/sfx-detective-search.mjs
import { searchSlots } from "./sfx-search.mjs";

const ROOT = new URL("../", import.meta.url).pathname;
const OUT = `${ROOT}tools/sfx-detective.json`;
const only = process.env.ONLY?.split(",");

// slot: [kind, [queries], [min s, max s], how many]
const SLOTS = {
  // the kit: the meter's tick, the recorder's tape, the brush on a print, the camera
  geiger: ["shot", ["geiger counter click", "geiger counter", "geiger"], [0.3, 20], 2],
  tape: ["loop", ["tape hiss", "cassette hiss", "cassette tape noise"], [4, 60], 2],
  // the approach: a radio between stations; a lamp popping; the lair's bed
  static: ["loop", ["radio static", "radio static noise", "am radio static"], [4, 60], 2],
  bulb: ["shot", ["light bulb pop", "light bulb break", "light bulb smash", "bulb breaking"], [0.2, 8], 2],
  drone: ["loop", ["dark drone", "ominous drone", "dark ambience drone", "cave drone"], [10, 120], 2],
  // the creatures: the moth's wings, pulled under, a whisper from where it isn't, dragged over the ground
  wings: ["shot", ["wings flutter", "bird wings flap", "wing flapping", "moth wings"], [0.3, 12], 2],
  under: ["shot", ["underwater bubbles struggle", "drowning", "underwater gurgle", "underwater bubbles"], [0.5, 15], 2],
  whisper: ["shot", ["creepy whisper", "whisper scary", "ghost whisper", "whispering"], [0.5, 12], 2],
  drag: ["shot", ["dragging body", "drag on ground", "dragging heavy sack", "body drag"], [0.5, 12], 2],
  // their own voices (plan 172, what was left): the Hollow's wood, the Moth's shriek, the Drowned's throat, the
  // Shadowed's breath
  groan: ["shot", ["tree creaking", "wood creak groan", "creaking wood", "tree creak"], [0.6, 12], 2],
  shriek: ["shot", ["creature screech", "monster screech", "insect screech", "bat screech"], [0.3, 8], 2],
  gurgle: ["shot", ["monster gurgle", "throat gurgle", "zombie gurgle", "gurgle"], [0.4, 8], 2],
  breath: ["shot", ["creepy breathing", "monster breathing", "raspy breath", "heavy breathing scary"], [0.6, 10], 2],
  // the agency: the theory stamped, the cage's door; the taken's ropes cut
  stamp: ["shot", ["rubber stamp", "stamp paper", "stamping document", "office stamp"], [0.2, 8], 2],
  gate: ["shot", ["metal gate close", "metal cage door", "jail door close", "metal locker door"], [0.4, 10], 2],
  rope: ["shot", ["rope cut", "cutting rope knife", "knife cut rope", "rope snap"], [0.2, 8], 2],
};

await searchSlots(
  SLOTS,
  OUT,
  "The detective's sound candidates (plan 172 phase 17): node tools/sfx-detective-search.mjs. All CC0 (Freesound).",
  only,
);
