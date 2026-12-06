// The police's sound candidates (docs/plan/169-police-in-depth.md phase 14): each slot's searches on Freesound (CC0,
// the most downloaded first — tools/sfx-search.mjs) → tools/sfx-police.json, for tools/sfx-weather.mjs
// (LIST=tools/sfx-police.json DIR=police) to fetch and cut into public/sfx/police. The game plays a slot's first
// candidate's takes (law-sound.ts); the json's `pick` chooses another.
//   node tools/sfx-police-search.mjs
//   ONLY=ratchet,gate node tools/sfx-police-search.mjs
import { searchSlots } from "./sfx-search.mjs";

const ROOT = new URL("../", import.meta.url).pathname;
const OUT = `${ROOT}tools/sfx-police.json`;
const only = process.env.ONLY?.split(",");

// slot: [kind, [queries], [min s, max s], how many]
const SLOTS = {
  // the arrest: the cuffs' ratchet, the taser's crackle
  ratchet: ["shot", ["handcuffs", "handcuff ratchet", "handcuffs click"], [0.2, 12], 2],
  taser: ["shot", ["taser", "stun gun", "electric zap crackle"], [0.2, 10], 2],
  // the station: the cell's gate and its lock, the camera's flash, boots on its floor
  gate: ["shot", ["jail cell door", "prison door slam", "metal gate slam", "cell door close"], [0.4, 15], 2],
  lock: ["shot", ["heavy lock key turn", "prison lock", "deadbolt lock", "metal lock click"], [0.2, 10], 2],
  flash: ["shot", ["camera flash", "camera shutter flash", "camera shutter"], [0.1, 8], 2],
  boots: ["shot", ["boots footsteps tile", "boots walking hall", "footsteps boots concrete"], [1, 30], 2],
  // the radio: the squelch, the static under it
  squelch: ["shot", ["radio squelch", "walkie talkie beep", "police radio beep", "two way radio"], [0.1, 8], 2],
  static: ["shot", ["radio static", "walkie talkie static", "white noise radio"], [0.5, 20], 1],
  // the car: a clean yelp, the strip thrown and a tyre over it
  yelp: ["shot", ["police siren yelp", "siren yelp", "police siren short"], [0.5, 20], 2],
  strip: ["shot", ["chain drop", "metal chain throw", "spikes metal rattle", "chain rattle drop"], [0.3, 12], 2],
  tyre: ["shot", ["tire puncture", "tire blowout", "tire deflate", "air hiss tire"], [0.3, 15], 2],
  // the stop: the ticket torn off its pad
  pad: ["shot", ["paper tear", "tear paper", "notepad tear"], [0.2, 8], 2],
};

await searchSlots(
  SLOTS,
  OUT,
  "The police's sound candidates (plan 169 phase 14): node tools/sfx-police-search.mjs. All CC0 (Freesound).",
  only,
);
