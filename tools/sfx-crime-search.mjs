// The criminal's sound candidates (docs/plan/170-criminal-in-depth.md phase 17): each slot's searches on Freesound
// (CC0, the most downloaded first — tools/sfx-search.mjs) → tools/sfx-crime.json, for tools/sfx-weather.mjs
// (LIST=tools/sfx-crime.json DIR=crime) to fetch and cut into public/sfx/crime. The game plays a slot's first
// candidate's takes (crime-sound.ts, its own makings kept for a slot with none); the json's `pick` chooses another.
//   node tools/sfx-crime-search.mjs
//   ONLY=pin,glass node tools/sfx-crime-search.mjs
import { searchSlots } from "./sfx-search.mjs";

const ROOT = new URL("../", import.meta.url).pathname;
const OUT = `${ROOT}tools/sfx-crime.json`;
const only = process.env.ONLY?.split(",");

// slot: [kind, [queries], [min s, max s], how many]
const SLOTS = {
  // the lock: a pin's click, the plug's turn, a pick bent past its give
  pin: ["shot", ["lock pick click", "lockpicking", "small metal click", "padlock click"], [0.1, 12], 2],
  plug: ["shot", ["lock open click", "door lock turn", "key turn lock", "door unlock"], [0.2, 8], 2],
  bend: ["shot", ["metal snap", "wire snap", "metal ping snap", "spring snap"], [0.1, 6], 2],
  // the car: its window broken with a butt, its alarm, the wires' spark, the starter's cough
  glass: ["shot", ["car window smash", "glass smash", "window break", "glass shatter"], [0.4, 10], 2],
  alarm: ["loop", ["car alarm siren", "car alarm going off", "car alarm sound", "alarm car"], [4, 40], 2],
  spark: ["shot", ["electric spark", "spark short circuit", "electric zap short"], [0.1, 6], 2],
  starter: ["shot", ["car starter fail", "car won't start", "engine crank fail", "car starter"], [0.5, 12], 2],
  // the till: its drawer, notes counted, coins, the sack's zip
  drawer: ["shot", ["cash register drawer", "cash register open", "cash drawer", "till drawer"], [0.3, 8], 2],
  notes: ["shot", ["money counting", "paper money", "cash bills flick", "banknotes"], [0.3, 12], 2],
  coins: ["shot", ["coins drop", "coins handful", "coins jingle", "coins bag"], [0.3, 8], 2],
  zip: ["shot", ["bag zip", "zipper bag", "zipper", "backpack zipper"], [0.3, 6], 2],
  // the safe and the shed: the drill, the roll-up door, the wrench on a wheel, a car's door dropped on concrete
  drill: ["loop", ["electric drill", "drilling", "cordless drill", "drill"], [2, 30], 2],
  rollup: ["shot", ["garage door roll up", "roller shutter", "rolling shutter door", "garage door open"], [1.5, 20], 2],
  wrench: ["shot", ["impact wrench", "pneumatic wrench", "air impact gun", "impact gun"], [0.4, 12], 2],
  doordrop: [
    "shot",
    ["metal sheet drop", "metal panel drop concrete", "car door drop", "heavy metal drop"],
    [0.4, 8],
    2,
  ],
  // a gun on me: a heart
  heart: ["shot", ["heartbeat single", "heartbeat", "heart beat"], [0.4, 12], 1],
};

await searchSlots(
  SLOTS,
  OUT,
  "The criminal's sound candidates (plan 170 phase 17): node tools/sfx-crime-search.mjs. All CC0 (Freesound).",
  only,
);
