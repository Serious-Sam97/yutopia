// Transport's sound candidates (docs/plan/168-transport-in-depth.md phase 17): each slot's searches on Freesound
// (CC0, the most downloaded first — tools/sfx-search.mjs) → tools/sfx-transport.json, for tools/sfx-weather.mjs
// (LIST=tools/sfx-transport.json DIR=transport) to fetch and cut into public/sfx/transport. The game plays a slot's
// first candidate's takes (transport-sound.ts); the json's `pick` chooses another.
//   node tools/sfx-transport-search.mjs
//   ONLY=strap,churn node tools/sfx-transport-search.mjs
import { searchSlots } from "./sfx-search.mjs";

const ROOT = new URL("../", import.meta.url).pathname;
const OUT = `${ROOT}tools/sfx-transport.json`;
const only = process.env.ONLY?.split(",");

// slot: [kind, [queries], [min s, max s], how many]
const SLOTS = {
  // a load set down, by what it's made of
  box: ["shot", ["cardboard box drop", "cardboard box impact", "box drop"], [0.2, 12], 2],
  crate: ["shot", ["wooden crate drop", "wood crate impact", "wooden box drop"], [0.2, 12], 2],
  churn: ["shot", ["milk churn", "metal milk can", "metal canister clank", "metal bucket clank"], [0.2, 15], 2],
  slosh: ["shot", ["water slosh container", "water jug slosh", "liquid slosh"], [0.3, 15], 2],
  glass: ["shot", ["glass pane clink", "glass sheet rattle", "window glass rattle"], [0.2, 12], 2],
  // (a pallet, the kingpin, a bus kneeling: nothing fitting found — the game makes them from the others, transport-sound.ts)
  // the back of a van, the strap over the load
  rollup: ["shot", ["roller shutter door", "roll up door", "garage shutter"], [1, 20], 2],
  strap: ["shot", ["ratchet strap", "ratchet tie down", "ratchet wrench"], [0.3, 15], 2],
  // the lorry: air let go, the legs wound, the kingpin home
  airbrake: ["shot", ["truck air brake release", "air brake hiss", "truck air brake"], [0.3, 12], 2],
  winch: ["shot", ["winch", "crank", "hand crank", "ratchet crank"], [0.5, 20], 2],
  // on foot: the trolley on paving, a knock, a door's bell, the pass's bell
  trolley: ["shot", ["pallet", "trolley", "hand truck", "cart rolling"], [1, 30], 2],
  knock: ["shot", ["door knock", "knocking on wooden door"], [0.3, 8], 2],
  doorbell: ["shot", ["doorbell ding dong", "door bell"], [0.4, 8], 2],
  "kitchen-bell": ["shot", ["service bell", "reception desk bell", "counter bell ding"], [0.2, 8], 2],
  // the taxi, the bus
  meter: ["shot", ["taxi meter", "mechanical counter click", "relay click"], [0.05, 8], 2],
  "bus-doors": ["shot", ["bus door open", "bus doors opening", "bus door close"], [0.8, 15], 2],
  "bus-bell": ["shot", ["bus bell", "bus stop button", "ding bell", "tram bell"], [0.2, 8], 2],
};

await searchSlots(
  SLOTS,
  OUT,
  "Transport's sound candidates (plan 168 phase 17): node tools/sfx-transport-search.mjs. All CC0 (Freesound).",
  only,
);
