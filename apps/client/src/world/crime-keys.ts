import type { ClientMessages, ServerMessages } from "@yutopia/shared";
import { wireNeeded } from "./crime-math";
import { hud } from "./store";

// (plan 170 phase 8, F4a) The hot-wire: at the wheel of a car I got into (picked, or its window gone — CrimeSelf.picked),
// not started yet (not in CrimeSelf.wired): no key, so no engine and no throttle till it's wired. Under the dash, the
// column's cover off, four wires (keys 1–4): two touched together — the server knows the ignition's pair: a spark
// (wrong), or the dash lamp (right). Then the starter's wire tapped (F) as the engine coughs: twice an old car, three
// times a new one — after its immobiliser's blink has been waited out. A tap off the cough floods it (4 s). The pair
// and the timing are the server's (crime:wiretry, crime:wiretap → crime:wirefeel); this only asks, plays what it's
// told and draws the card (hud.crimeWire → LampCrime). car/cars.ts asks each frame I'm at the wheel; world/crime.ts
// lets the card go once nobody's asked a moment.

export interface WireCard {
  /** find: the pair's being looked for; blink: the immobiliser; start: tap on the coughs; flood; done */
  stage: "find" | "blink" | "start" | "flood" | "done";
  /** the wires held (0–3) */
  sel: number[];
  /** a spark just now, a cough just now (performance.now; 0 none) */
  sparkAt: number;
  coughAt: number;
  taps: number;
  need: number;
  /** the blink's or the flood's end (performance.now) */
  until: number;
}
type Send = <K extends "crime:wiretry" | "crime:wiretap">(type: K, m: ClientMessages[K]) => void;

/** when car/cars.ts last asked (performance.now) */
export const wireSeen = { at: 0 };
let car = "";
let card: WireCard | null = null;
let send: Send | null = null;
/** the coughs to play (performance.now each), those played */
let coughs: number[] = [];
let played = 0;
let asked = 0;
let listening = false;

let sounds: typeof import("./crime-sound") | null = null;
const loadSounds = () => {
  if (sounds) return;
  void import("./crime-sound").then((m) => {
    sounds = m;
  });
};
const fresh = (): WireCard => ({ stage: "find", sel: [], sparkAt: 0, coughAt: 0, taps: 0, need: 2, until: 0 });
const show = () => hud.set({ crimeWire: card ? { ...card, sel: [...card.sel] } : null });
const active = () => !!card && performance.now() - wireSeen.at < 300;

function onKey(e: KeyboardEvent) {
  if (!active() || !card || !send || e.repeat) return;
  const n = /^Digit([1-4])$/.exec(e.code);
  if (!n && e.code !== "KeyF") return;
  // (mine while I'm under the dash: no quick slot, no pump)
  e.preventDefault();
  e.stopImmediatePropagation();
  const now = performance.now();
  if (n && card.stage === "find" && now - asked > 350) {
    const w = Number(n[1]) - 1;
    card.sel = card.sel.includes(w) ? card.sel.filter((x) => x !== w) : [...card.sel, w];
    if (card.sel.length === 2) {
      asked = now;
      send("crime:wiretry", { id: car, a: card.sel[0], b: card.sel[1] });
    }
    show();
  } else if (e.code === "KeyF" && (card.stage === "start" || card.stage === "blink")) {
    send("crime:wiretap", { id: car });
  }
}

/** A frame at the wheel of `obj` (its object id). True while it still needs wiring (no start, no throttle). */
export function hotwire(obj: string, tell: Send): boolean {
  if (!wireNeeded(hud.get().crime, obj)) {
    if (car === obj && card) {
      card = null;
      car = "";
      show();
    }
    return false;
  }
  const now = performance.now();
  wireSeen.at = now;
  send = tell;
  loadSounds();
  if (!listening && typeof window !== "undefined") {
    listening = true;
    window.addEventListener("keydown", onKey, true);
  }
  if (car !== obj || !card) {
    car = obj;
    card = fresh();
    coughs = [];
    played = 0;
    show();
  }
  // the blink waited out, the flood cleared, the coughs as they come
  if ((card.stage === "blink" || card.stage === "flood") && now >= card.until) {
    card.stage = "start";
    show();
  }
  while (played < coughs.length && now >= coughs[played]) {
    played++;
    card.coughAt = now;
    sounds?.wireBeatSound(played >= coughs.length ? "cough2" : "cough1");
    show();
  }
  // (the coughs gone by untapped: they come round again — the server floods a late tap, so wait for its word)
  return true;
}

/** The server's word on the wires (crime:wirefeel). */
export function wireFelt(m: ServerMessages["crime:wirefeel"]) {
  if (!card || m.id !== car) return;
  const now = performance.now();
  if (m.spark) {
    card.sel = [];
    card.sparkAt = now;
    sounds?.spark();
  } else if (m.done) {
    card.stage = "done";
    card.taps = m.taps ?? card.need;
    sounds?.wireBeatSound("catch");
  } else if (m.coughs && m.start !== undefined) {
    // (the pair's found — or it flooded and comes round again)
    card.need = m.coughs.length;
    card.taps = 0;
    card.until = now + m.start;
    card.stage = m.flood ? "flood" : m.blink ? "blink" : "start";
    coughs = m.coughs.map((c) => now + (m.start ?? 0) + c);
    played = 0;
    if (m.flood) sounds?.spark();
    else sounds?.wireBeatSound("strip");
  } else if (m.taps !== undefined) card.taps = m.taps;
  show();
}

/** The server's word on what's wired: nothing to keep here now — the card goes with `wireNeeded`. */
export function wiredNow(_wired: readonly string[], _picked: readonly string[]) {}
