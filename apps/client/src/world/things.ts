// Plan 140 (docs/plan/140-the-second-wheel.md): the second wheel's doings — loaded the first time R turns the wheel to
// it (the page's code stays as it was). Your outfits fetched (the wardrobe's own), each pictured on you a frame at a
// time; an entry done when Tab's let go: an outfit put on (the spin, for everyone), a hat, glasses or a coat off or
// back on, something eaten, a first aid, the umbrella or a board to the left hand.
import {
  type AvatarLayers,
  type OUTFIT_KEYS,
  type Outfit,
  parseAvatar,
  parseOutfits,
  wearOutfit,
} from "@yutopia/shared";
import { rankOf } from "@yutopia/shared/jobs";
import { yutopia } from "@/lib/api";
import { addStrings, trMaybe } from "@/lib/i18n";
import { entryAt, type ThingEntry, thingSectors, WEAR_SLOTS, type WearSlot } from "@/lib/things";
import { loadChars } from "./art/chars-load";
import { mixer } from "./audio";
import type { WorldController } from "./controller";

/** what the second wheel needs of the world */
export type ThingsHost = Pick<
  WorldController,
  "room" | "cars" | "skateRide" | "walker" | "send" | "usingWhat" | "usingUntil"
>;

import { hud, lampFeed } from "./store";
import { strikeKeys } from "./strike/flag";

addStrings(
  {
    wheel_outfitName: ["Everyday", "Dia a dia"],
    wheel_noCar: ["Not in a car — on foot", "Não no carro — a pé"],
    wheel_noBoard: ["Not on a board — on foot", "Não no skate — a pé"],
    wheel_noWater: ["Not in the water", "Não na água"],
    wheel_noDown: ["Not while you're down", "Não enquanto está caído"],
    wheel_noStrike: ["Not in a match — its kit is the team's", "Não na partida — a roupa é do time"],
    wheel_noBusy: ["Not while you're busy", "Não enquanto está ocupado"],
    wheel_notSaved: ["Your clothes weren't changed — try again", "A roupa não mudou — tente de novo"],
  },
  "wheel",
);
const t = (k: string) => trMaybe(k) ?? k;

interface Mine {
  outfits: Outfit[] | null;
  outfit: number;
  /** each outfit's picture of me in it (a data URL), by the outfit's index */
  pics: (string | null)[];
}
let mine: Mine = { outfits: null, outfit: 0, pics: [] };
const subs = new Set<() => void>();
const set = (m: Partial<Mine>) => {
  mine = { ...mine, ...m };
  for (const f of subs) f();
};
/** For the wheel's component: its outfits and pictures (useSyncExternalStore). */
export const thingsStore = {
  get: () => mine,
  subscribe: (f: () => void) => {
    subs.add(f);
    return () => subs.delete(f);
  },
};

/** My look as the world has it now. */
function wornLook(c: ThingsHost): AvatarLayers {
  const me = c.room?.state.players.get(c.room.sessionId);
  return parseAvatar(me?.avatar);
}

/** The wheel's input from what's carried, worn and made. */
export function thingsInput(c: ThingsHost) {
  const lamp = hud.get().lamp;
  const worn = wornLook(c);
  const of = mine.outfits?.[mine.outfit];
  const pick = (s: WearSlot) => ({ [s]: worn[s] }) as Record<WearSlot, string>;
  return {
    counts: lamp.counts,
    hand: lamp.hand.id,
    outfits: mine.outfits,
    outfit: mine.outfit,
    worn: Object.assign({}, ...WEAR_SLOTS.map(pick)) as Record<WearSlot, string>,
    has: Object.assign(
      {},
      ...WEAR_SLOTS.map((s) => ({ [s]: (of?.look[s] as string | undefined) ?? worn[s] ?? "none" })),
    ) as Record<WearSlot, string>,
    // (plan 170 phase 12)
    crime: {
      rank: hud.get().jobs.some((j) => j.job === "criminal" && j.hired)
        ? rankOf(hud.get().jobs.find((j) => j.job === "criminal")?.xp ?? 0)
        : 0,
      mask: hud.get().crime?.mask ?? "",
    },
  };
}

let fetching = false;
/** R turned the wheel to it: my outfits fetched afresh (made or changed at a wardrobe since), their pictures after. */
export function open(c: ThingsHost): void {
  if (fetching) return;
  fetching = true;
  // (Clothes' place as it was: a Q/E while they're fetched is kept)
  const was = hud.get().lamp.thingIx[0];
  void (async () => {
    try {
      const r = await yutopia.avatar();
      const look = parseAvatar(r.avatar);
      const outfits = parseOutfits(r.avatar.outfits, look, t("wheel_outfitName"));
      const outfit = Math.max(0, Math.min(outfits.length - 1, Number(r.avatar.outfit) || 0));
      // (the pictures kept where an outfit's still the same)
      const keep = (o: Outfit, k: number) =>
        mine.outfits?.[k] && JSON.stringify(mine.outfits[k].look) === JSON.stringify(o.look) ? mine.pics[k] : null;
      set({ outfits, outfit, pics: outfits.map(keep) });
      // (Clothes' Q/E starts on what's worn)
      hud.set((s) => {
        if (s.lamp.thingIx[0] !== was) return {};
        const ix = [...s.lamp.thingIx];
        ix[0] = outfit;
        return { lamp: { ...s.lamp, thingIx: ix } };
      });
      void picture(c);
    } catch {
      if (!mine.outfits) set({ outfits: [], outfit: 0, pics: [] });
    } finally {
      fetching = false;
    }
  })();
}

// (the pictures kept in the browser by the whole look they're of — a reload draws none again: the first drawing makes
// the pictures' renderer and loads the people's code, a freeze of half a second)
const PIC_KEY = "yutopia:outfitPics";
const PIC_MAX = 12;
function picsKept(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(PIC_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}
function keepPic(key: string, url: string) {
  try {
    const all = picsKept();
    delete all[key];
    all[key] = url;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - PIC_MAX))) delete all[k];
    localStorage.setItem(PIC_KEY, JSON.stringify(all));
  } catch {
    // (no room or no storage: drawn again next time)
  }
}

/** A few seconds into the game: the outfits fetched and pictured before the wheel's first asked for (or found kept). */
export function warm(c: ThingsHost): void {
  if (!mine.outfits && c.room) open(c);
}

/** Each outfit pictured on me, one a frame (a picture read back from the GPU stalls a frame — not all at once). */
async function picture(c: ThingsHost) {
  const outfits = mine.outfits;
  if (!outfits?.length) return;
  const worn = wornLook(c);
  const looks = outfits.map((o) => wearOutfit(worn, o));
  // (kept ones first: no drawing at all when they all are)
  const kept = picsKept();
  const had = looks.map((l, k) => mine.pics[k] ?? kept[JSON.stringify(l)] ?? null);
  if (had.some((u, k) => u && !mine.pics[k])) set({ pics: had });
  if (had.every(Boolean)) return;
  const C = await loadChars();
  const pics = C.pictures();
  await pics.ready();
  for (let k = 0; k < outfits.length; k++) {
    if (mine.outfits !== outfits || mine.pics[k]) continue;
    const look = looks[k];
    await pics.whenReady(look);
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const url = pics.thumb(look, "outfit", 112, 0.3);
    if (!url || mine.outfits !== outfits) continue;
    const next = [...mine.pics];
    next[k] = url;
    set({ pics: next });
    keepPic(JSON.stringify(look), url);
  }
}

/** Why I can't change clothes here, or null: on foot only — not in a car, on a board or bike, swimming, down, in a
 *  Strike Park match (its kit is the team's), nor at something already (F3a). */
export function cantDress(c: ThingsHost): string | null {
  const me = c.room?.state.players.get(c.room.sessionId);
  if (!me) return "";
  if (c.cars?.inCar() || me.busy?.startsWith("drive:") || me.busy?.startsWith("ride:")) return t("wheel_noCar");
  if (c.skateRide?.riding() || me.sk) return t("wheel_noBoard");
  if ((c.walker?.stepBody as { swim?: unknown } | null)?.swim) return t("wheel_noWater");
  if (me.downAt) return t("wheel_noDown");
  if (strikeKeys.playing) return t("wheel_noStrike");
  if (me.busy && me.busy !== "dress") return t("wheel_noBusy");
  return null;
}

let saving = false;
/** My look saved (and the outfit worn, when it changed) and shown to everyone — the wardrobe's own way. */
async function wear(c: ThingsHost, look: AvatarLayers, outfit: number) {
  if (saving || !mine.outfits) return;
  saving = true;
  try {
    const r = await yutopia.saveAvatar(look, mine.outfits.length ? { outfits: mine.outfits, outfit } : undefined);
    c.send("avatar", { avatar: parseAvatar(r.avatar), from: "wheel" });
    set({ outfit });
  } catch {
    lampFeed(t("wheel_notSaved"), "warn");
  } finally {
    saving = false;
  }
}

/** Tab let go on the second wheel: what it points at, done. */
export function take(c: ThingsHost): void {
  const lamp = hud.get().lamp;
  const s = thingSectors(thingsInput(c))[lamp.thingSel];
  const e = s && entryAt(s, lamp.thingIx[lamp.thingSel] ?? 0);
  if (!e || e.soon || e.off) return;
  doEntry(c, e);
}

function doEntry(c: ThingsHost, e: ThingEntry): void {
  const [kind, id = ""] = e.key.split(":");
  // (plan 170 phase 12) a mask on, or the one on off: the server's act (1 s — seen, it hides nothing)
  if (kind === "mask") {
    c.send("crime:mask", e.on ? {} : { kind: id });
    return;
  }
  if (kind === "outfit" || kind === "wear") {
    const why = cantDress(c);
    if (why !== null) {
      if (why) lampFeed(why, "warn");
      return;
    }
    const worn = wornLook(c);
    if (kind === "outfit") {
      const k = Number(id);
      const o = mine.outfits?.[k];
      // (the one worn: put back whole — a hat or a coat taken off — else nothing to do)
      const look = o && wearOutfit(worn, o);
      if (!o || !look || (k === mine.outfit && JSON.stringify(look) === JSON.stringify(worn))) return;
      // (the spin, for everyone: busy "dress" a moment — person3d and steps.ts spin and shimmer the new look in)
      c.usingWhat = "dress";
      c.usingUntil = performance.now() + 1600;
      mixer.blip("join");
      void wear(c, look, k);
      return;
    }
    // (a toggle: the worn look only — the outfit keeps its piece, put back from it — F6a)
    const slot = id as WearSlot;
    const of = mine.outfits?.[mine.outfit]?.look ?? {};
    const colour = `${slot}Color` as (typeof OUTFIT_KEYS)[number];
    const next: AvatarLayers = { ...worn };
    if (worn[slot] !== "none") next[slot] = "none";
    else {
      const piece = of[slot] as string | undefined;
      if (!piece || piece === "none") return;
      next[slot] = piece;
      const col = of[colour] as string | undefined;
      if (col) (next as unknown as Record<string, string>)[colour] = col;
    }
    mixer.blip("click");
    void wear(c, parseAvatar(next), mine.outfit);
    return;
  }
  const walker = c.walker;
  if (!walker) return;
  // (the pack's things on foot — in a car: said, not silently nothing)
  if (!walker.stepping) {
    if (c.cars?.inCar()) lampFeed(t("wheel_noCar"), "warn");
    return;
  }
  if (kind === "eat") walker.wheelUse("eat", id);
  else if (kind === "aid") walker.wheelUse("aid");
  else if (kind === "umbrella") walker.wheelUse("umbrella");
  else if (kind === "board") walker.wheelUse("board", id);
}
