// Things people carry: a mug from the coffee machine (later a cup of water, a
// soda, a snack). Held in the right hand and used little by little — sips on
// a schedule that follows from when it was taken (`heldAt`), so everyone sees
// the same sip at the same moment and the same coffee level.

export interface HeldDef {
  label: string;
  uses: number; // sips (or bites)
  first: number; // ms before the first one
  every: number; // ms between them
  linger: number; // ms it's kept once finished, before it's put away
  from: string[]; // the interactions that hand one out
  toy?: boolean; // a pet's toy (pets.ts): kept until it's thrown, dropped or put down
  /** (plan 145) a load carried before the chest in both hands: a walk only, no gun drawn, no door handled */
  carry?: boolean;
  /** (plan 148) a builder's tool from a quick slot (the pack's item of the same name): swung, kept till put away */
  tool?: boolean;
}

export const HELD = {
  mug: { label: "Coffee", uses: 8, first: 2500, every: 7000, linger: 6000, from: ["coffee"] },
  cup: { label: "Water", uses: 5, first: 2000, every: 6000, linger: 4000, from: ["water"] },
  soda: { label: "Soda", uses: 6, first: 2200, every: 6500, linger: 5000, from: ["vending"] },
  // (plan 68: from the hot cocoa station; warm in the hand, out in the cold too)
  cocoa: { label: "Hot cocoa", uses: 8, first: 2500, every: 7000, linger: 6000, from: ["cocoa"] },
  // (plan 68 phase 19: a tea from the kettle, an ice-cream tub from the freezer)
  tea: { label: "Tea", uses: 8, first: 2500, every: 7000, linger: 6000, from: ["tea"] },
  icecream: { label: "Ice cream", uses: 6, first: 2000, every: 6000, linger: 4000, from: ["icecream"] },
  // a pet's toys, from the toy box (or the Pets panel): thrown, tugged, waved, pointed
  ball: { label: "Ball", uses: 1, first: 0, every: 0, linger: 0, from: ["toybox"], toy: true },
  frisbee: { label: "Frisbee", uses: 1, first: 0, every: 0, linger: 0, from: ["toybox"], toy: true },
  rope: { label: "Rope", uses: 1, first: 0, every: 0, linger: 0, from: ["toybox"], toy: true },
  feather: { label: "Feather", uses: 1, first: 0, every: 0, linger: 0, from: ["toybox"], toy: true },
  laser: { label: "Laser pointer", uses: 1, first: 0, every: 0, linger: 0, from: ["toybox"], toy: true },
  // (plan 115 phase 24, F5) the Strike Park's combat knife: slot 3 in its match, held till a gun's drawn
  knife: { label: "Combat knife", uses: 1, first: 0, every: 0, linger: 0, from: ["strike"], toy: true },
  // (plan 119) the Raiders' charge drawn (slot 5): in both hands, planted with the left button held
  charge: { label: "The charge", uses: 1, first: 0, every: 0, linger: 0, from: ["strike"], toy: true },
  // (plan 146 F6a) the police taser: from the station's locker, on duty; aimed and pulled as a gun is
  taser: { label: "Taser", uses: 1, first: 0, every: 0, linger: 0, from: ["police"], toy: true },
  // (plan 145) Transport's loads (shared transport.ts CARGO), each its held kind: the food bag in the right hand, the
  // rest before the chest in both; the hand trolley a stack of the load wheeled ahead
  load_bag: { label: "Food bag", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true },
  load_pizza: {
    label: "Pizza boxes",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["transport"],
    toy: true,
    // (plan 151) flat on one hand, a run allowed — food's clock assumes one
  },
  load_parcel: { label: "Parcel", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true, carry: true },
  load_crate: { label: "Crate", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true, carry: true },
  load_milk: {
    label: "Milk churn",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["transport"],
    toy: true,
    carry: true,
  },
  load_hay: { label: "Hay bale", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true, carry: true },
  load_timber: { label: "Timber", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true, carry: true },
  // (plan 168 phase 16) a frame of glass panes: the Senior driver's
  load_glass: {
    label: "Glass panes",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["transport"],
    toy: true,
    carry: true,
  },
  load_tools: {
    label: "Tool chest",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["transport"],
    toy: true,
    carry: true,
  },
  trolley: {
    label: "Hand trolley",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["transport"],
    toy: true,
    carry: true,
  },
  // (plan 148) a log on the shoulder (a loose load: features/transport.ts), the builder's tools in the hand
  load_log: { label: "Log", uses: 1, first: 0, every: 0, linger: 0, from: ["transport"], toy: true, carry: true },
  axe: { label: "Axe", uses: 1, first: 0, every: 0, linger: 0, from: ["builder"], toy: true, tool: true },
  hammer: { label: "Hammer", uses: 1, first: 0, every: 0, linger: 0, from: ["builder"], toy: true, tool: true },
  sledge: { label: "Sledgehammer", uses: 1, first: 0, every: 0, linger: 0, from: ["builder"], toy: true, tool: true },
  // (plan 149 F4a) the detective's kit in the hand
  magnifier: { label: "Magnifier", uses: 1, first: 0, every: 0, linger: 0, from: ["detective"], toy: true, tool: true },
  printkit: {
    label: "Fingerprint kit",
    uses: 1,
    first: 0,
    every: 0,
    linger: 0,
    from: ["detective"],
    toy: true,
    tool: true,
  },
  // (plan 172 phase 15) a Senior detective's: the meter and the recorder
  meter: { label: "Cold meter", uses: 1, first: 0, every: 0, linger: 0, from: ["detective"], toy: true, tool: true },
  recorder: { label: "Recorder", uses: 1, first: 0, every: 0, linger: 0, from: ["detective"], toy: true, tool: true },
  // (plan 153 F1a) the criminal's loot sack, in the left hand while there's hot cash (its § in Player.heldAt): the
  // server's (features/crime.ts) to give and take — a toy kind, so held.ts's sweep never puts it away
  sack: { label: "Loot sack", uses: 1, first: 0, every: 0, linger: 0, from: ["crime"], toy: true },
} as const satisfies Record<string, HeldDef>;
/** (plans 148–149) a job's tool in the hand (an item in the pack too: features/admin.ts gives it as one) */
export const isToolHeld = (k: unknown): boolean => isHeld(k) && !!(HELD[k] as HeldDef).tool;
/** (plan 145) carried in both hands: walk only, no gun, no door */
export const isCarryHeld = (k: unknown): boolean => isHeld(k) && !!(HELD[k] as HeldDef).carry;
/** (plan 145) a Transport load (or its trolley) — the job's, never a pet's toy */
export const isLoadHeld = (k: unknown): boolean =>
  isHeld(k) && (HELD[k].from as readonly string[]).includes("transport");
export const isToyHeld = (k: unknown): boolean =>
  isHeld(k) && !!(HELD[k] as HeldDef).toy && !(HELD[k].from as readonly string[]).includes("transport");
/** (plan 68) What a present put out (not wrapped by someone) has in it. */
export const GIFTS = ["cocoa", "ball", "frisbee", "rope", "feather"] as const satisfies readonly HeldKind[];
export const THROWN = ["ball", "frisbee"] as const; // what flies when you throw it

export type HeldKind = keyof typeof HELD;
/** The drinks (and the tub), and the thing each is drawn as in the hand: a mug, a paper cup, a can. */
const DRINK_AS: Record<string, "mug" | "cup" | "soda"> = {
  mug: "mug",
  cup: "cup",
  soda: "soda",
  cocoa: "mug",
  tea: "mug",
  icecream: "cup",
};
export const isDrink = (k: unknown): boolean => typeof k === "string" && Object.hasOwn(DRINK_AS, k);
export const drinkAs = (k: string): "mug" | "cup" | "soda" => DRINK_AS[k] ?? "mug";
export const isHeld = (k: unknown): k is HeldKind => typeof k === "string" && Object.hasOwn(HELD, k);

export const SIP_MS = 1500; // a sip: up to the mouth, a drink, back down

export interface HeldState {
  used: number; // sips taken (started)
  level: number; // 1 full … 0 empty (drops when a sip ends)
  sip: number; // progress through the current sip 0..1, or −1 between sips
  done: boolean; // finished and lingered: put away
}

// Where someone is with what they hold, `now − heldAt` ms after taking it.
export function heldState(kind: HeldKind, since: number): HeldState {
  const d: HeldDef = HELD[kind];
  if (d.toy) return { used: 0, level: 1, sip: -1, done: false };
  const t = since - d.first;
  const started = t < 0 ? 0 : Math.min(d.uses, Math.floor(t / d.every) + 1);
  const into = t < 0 ? -1 : t - (started - 1) * d.every; // ms into the latest sip
  const sip = started > 0 && into < SIP_MS ? into / SIP_MS : -1;
  // a sip counts once it's been drunk (past its middle)
  const drunk = started - (sip >= 0 && sip < 0.55 ? 1 : 0);
  const end = d.first + (d.uses - 1) * d.every + SIP_MS;
  return { used: started, level: 1 - drunk / d.uses, sip, done: since > end + d.linger };
}
