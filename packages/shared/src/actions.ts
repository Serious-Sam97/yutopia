import { entry, type WorldObjectDef } from "./catalog.ts";
import { isHeld } from "./held.ts";

// The action menu, Sims-style: click a thing or a person and pick what to do.
// Picks queue up and play out in order (walk there, do it, the next one). The
// first action of a thing is what X does next to it. Labels are i18n keys on
// the client (`act_<id>`).

export type ObjectAction =
  | "sit"
  | "brew"
  | "pour"
  | "buy"
  | "play"
  | "tune"
  | "race"
  | "watch"
  | "open"
  | "lightOn"
  | "lightOff"
  | "roomLightsOn"
  | "roomLightsOff"
  | "musicOn"
  | "musicOff"
  | "doorOpen"
  | "doorClose"
  | "doorLock"
  | "doorUnlock"
  | "work"
  | "focus"
  | "unfocus"
  | "fillFood"
  | "fillWater"
  | "takeBall"
  | "takeFrisbee"
  | "takeRope"
  | "takeFeather"
  | "takeLaser"
  | "useComputer"
  | "callLift"
  // (plan 68) a hot cocoa, a present opened, what I'm holding wrapped
  | "pourCocoa"
  | "makeTea"
  | "scoopIceCream"
  | "openPresent"
  | "wrapGift"
  // (plan 138: at a wardrobe — the look changed, an outfit put on)
  | "changeLook"
  | "wearOutfit";

export interface ActionContext {
  uid: number;
  focus: boolean; // I'm focusing (at my desk, headphones on)
  mayLock: (o: WorldObjectDef) => boolean; // the room's owner or an admin
  radioOn: boolean;
}

// Things that hand out a drink, and things you sit on.
const SEATS = new Set(["chair", "armchair", "beanbag", "bench", "sofa"]);

export function objectActions(o: WorldObjectDef, ctx: ActionContext): ObjectAction[] {
  const e = entry(o.kind);
  const props = o.props ?? {};
  const out: ObjectAction[] = [];
  if (SEATS.has(o.kind)) out.push("sit");
  if (o.kind === "desk" && props.ownerId === ctx.uid) {
    // my desk: sit down to work, with focus on or off
    out.push(ctx.focus ? "unfocus" : "focus", "work");
  }
  switch (e.interact) {
    case "coffee":
      out.push("brew");
      break;
    case "water":
      out.push("pour");
      break;
    case "vending":
      out.push("buy");
      break;
    case "piano":
      out.push("play", "tune");
      break;
    case "slotcar":
      out.push("race");
      break;
    case "pool":
    case "pong":
      out.push("play");
      break;
    case "console":
      out.push("play");
      break;
    case "computer":
      out.push("useComputer");
      break;
    case "tv":
      out.push("watch");
      break;
    case "lamp":
      out.push(props.on === false ? "lightOn" : "lightOff");
      break;
    case "switch":
      out.push(props.on === false ? "roomLightsOn" : "roomLightsOff");
      break;
    case "radio":
      out.push(ctx.radioOn ? "musicOff" : "musicOn", "open");
      break;
    case "petbowl":
      out.push("fillFood");
      break;
    case "waterbowl":
      out.push("fillWater");
      break;
    case "toybox":
      out.push("takeBall", "takeFrisbee", "takeRope", "takeFeather", "takeLaser");
      break;
    case "lift":
      out.push("callLift");
      break;
    case "cocoa":
      out.push("pourCocoa");
      break;
    case "tea":
      out.push("makeTea");
      break;
    case "icecream":
      out.push("scoopIceCream");
      break;
    case "present":
      out.push("openPresent");
      break;
    case "wrap":
      out.push("wrapGift");
      break;
    case "wardrobe":
      return ["changeLook", "wearOutfit"];
    case "door": {
      const st = String(props.state ?? "open");
      if (st === "locked") {
        if (ctx.mayLock(o)) out.push("doorUnlock");
      } else {
        out.push(st === "closed" ? "doorOpen" : "doorClose");
        if (ctx.mayLock(o)) out.push("doorLock");
      }
      break;
    }
    case undefined:
      break;
    default:
      out.push("open");
  }
  // a desk lamp on a desk (a tabletop piece): switched like a lamp
  if (o.kind === "tabletop" && props.d === "desklamp") out.push(props.on === false ? "lightOn" : "lightOff");
  return out;
}

// Whether clicking it outside build mode does anything (cheap: checked as the
// pointer moves) — things you use, seats, assigned desks, desk lamps.
export function hasActions(o: WorldObjectDef): boolean {
  if (entry(o.kind).interact || SEATS.has(o.kind)) return true;
  if (o.kind === "desk") return !!o.props?.ownerId;
  return o.kind === "tabletop" && o.props?.d === "desklamp";
}

// ── between people ──────────────────────────────────────────────────────────
// (plan 123: a handshake and a hug — anyone's; a kiss on the cheek — an NPC's, who can say no: never offered between
// players, unasked)
export const SOCIAL = ["wave", "highfive", "fistbump", "cheers", "give", "handshake", "hug", "kiss"] as const;
export type Social = (typeof SOCIAL)[number];
export const isSocial = (s: unknown): s is Social => typeof s === "string" && (SOCIAL as readonly string[]).includes(s);

// How long each one takes (ms), and when the hands meet (0..1 of it).
export const SOCIAL_MS: Record<Social, number> = {
  wave: 2200,
  highfive: 1500,
  fistbump: 1400,
  cheers: 1700,
  give: 1500,
  handshake: 1800,
  hug: 2600,
  kiss: 1600,
};
/** (plan 168 phase 18) the jobs' own acts, one body's: a strap thrown over and ratcheted, a tailgate or a van's doors
 *  swung, the trailer's legs wound, the backpack swung round for what's in it; a receiver's look at a dented box, their
 *  refusal of a ruined one — how long each (ms) */
export const JOB_ACT_MS: Record<string, number> = {
  strap: 1900,
  tailgate: 900,
  crank: 1900,
  pack: 1200,
  look: 1500,
  refuse: 1700,
  // (the criminal's: each 600 ms longer than its work — features/crime.ts ends the act itself when the work's done,
  // and at the same length features/social.ts ended it first: live, the mask never came on)
  // (plan 172 phase 18) the detective's: bent to a clue, the brush on a print, the verse read out, the ropes cut
  "case-look": 1600,
  "case-dust": 2800,
  "case-rhyme": 4200,
  "case-free": 6200,
  // (plan 170 phase 4) kneeling by someone down, going through their pockets
  "crime-search": 3600,
  // (plan 170 phase 5) the drill on a safe under the counter
  "crime-drill": 25_600,
  // (plan 170 phase 8) the snips under a bonnet
  "crime-snip": 3600,
  // (plan 170 phase 10) cold plates fitted, front and back
  "crime-plates": 4600,
  // (plan 170 phase 12) a mask pulled on, or off
  "crime-mask": 1600,
  // (plan 170 phase 18) the muzzle thrust at them with the shout; a gun's butt through a car's window
  "crime-shout": 600,
  "crime-butt": 700,
};
export const CONTACT = 0.45;
// how close you have to be (tiles between the two); a wave carries across a room
export const SOCIAL_REACH: Record<Social, number> = {
  wave: 7,
  highfive: 1.7,
  fistbump: 1.7,
  cheers: 1.7,
  give: 1.7,
  handshake: 1.7,
  hug: 1.5,
  kiss: 1.4,
};
// the other one's side of it (a give is a take)
export const answerOf = (s: Social): string => (s === "give" ? "take" : s);

export interface SocialSide {
  held: string;
  status: string;
}

// What I can do with someone right now (the menu greys out the rest).
export function socialFor(me: SocialSide, them: SocialSide): Social[] {
  const out: Social[] = ["wave"];
  // nobody gets bumped while they've asked not to be disturbed
  if (them.status === "dnd") return out;
  out.push("highfive", "fistbump", "handshake", "hug");
  if (isHeld(me.held) && isHeld(them.held)) out.push("cheers");
  if (isHeld(me.held) && !them.held) out.push("give");
  return out;
}
