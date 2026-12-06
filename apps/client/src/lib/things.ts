// Plan 140 (docs/plan/140-the-second-wheel.md): RDR2's second wheel — Tab held, R turns the weapon wheel to it. Eight
// sectors, Q/E (or the mouse wheel) through a sector's entries. This is its model, pure: what each sector holds from
// what's carried, what's worn and the outfits made; the HUD draws it (components/hud/lamp/ThingsWheel.tsx), the world
// does it (world/things.ts).
import { EATEN } from "@yutopia/shared/inventory";
import { BOARD_ITEMS } from "@yutopia/shared/skate/spec";

/** the toggles' slots: the worn look's hat, glasses, coat */
export const WEAR_SLOTS = ["accessory", "eyewear", "outer"] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

export type SectorKey = "clothes" | "wear" | "eat" | "heal" | "gear" | "ride" | "outdoors" | "memories";

export interface ThingEntry {
  /** what it is: "outfit:2", "wear:accessory", "eat:milk", "aid", "umbrella", "board:board_vert_fish", "soon:sled" */
  key: string;
  en: string;
  pt: string;
  /** an item's picture (public/life/items) */
  item?: string;
  /** how many carried */
  n?: number;
  /** worn now / on: the outfit worn, a toggle on, the umbrella in hand */
  on?: boolean;
  /** to come (its own plan): shown, not done */
  soon?: boolean;
  /** a word under it (raw meat: it makes you sick; a toggle the outfit hasn't) */
  note?: [string, string];
  /** nothing to do with it now (a toggle with no piece to put on) */
  off?: boolean;
}

export interface ThingSector {
  key: SectorKey;
  en: string;
  pt: string;
  entries: ThingEntry[];
}

export interface ThingsInput {
  /** what's carried, by item (pockets, quick slots, the left hand) */
  counts: Record<string, number>;
  /** what's in the left hand */
  hand: string | null;
  /** the outfits made (their names), null while they're being fetched */
  outfits: { name: string }[] | null;
  /** the outfit worn (its index) */
  outfit: number;
  /** the worn look's toggled slots ("none": off) and the worn outfit's own ("none": it hasn't one) */
  worn: Record<WearSlot, string>;
  has: Record<WearSlot, string>;
  /** (plan 170 phase 12) the criminal's masks: my rank on the job (0: not hired), the one on ("": bare) */
  crime?: { rank: number; mask: string };
}

const SOON: [string, string] = ["coming soon", "em breve"];
const soon = (key: string, en: string, pt: string, item?: string): ThingEntry => ({
  key: `soon:${key}`,
  en,
  pt,
  soon: true,
  note: SOON,
  ...(item ? { item } : {}),
});
const WEAR_NAMES: Record<WearSlot, [string, string]> = {
  accessory: ["Hat", "Chapéu"],
  eyewear: ["Glasses", "Óculos"],
  outer: ["Coat", "Casaco"],
};
const FOOD_NAMES: Record<string, [string, string]> = {
  meat_cooked: ["Cooked meat", "Carne assada"],
  pizza: ["Pizza slice", "Fatia de pizza"],
  bread: ["Bread", "Pão"],
  milk: ["Milk", "Leite"],
  egg: ["Egg", "Ovo"],
  meat: ["Raw meat", "Carne crua"],
  fish_raw: ["Raw fish", "Peixe cru"],
};
/** eaten first the good: cooked, then milk, an egg, the raw last (they make you sick) */
const FOOD_ORDER = ["meat_cooked", "pizza", "bread", "milk", "egg", "meat", "fish_raw"];

/** The eight sectors, clockwise from the top, and what each holds now. */
export function thingSectors(i: ThingsInput): ThingSector[] {
  const has = (id: string) => (i.counts[id] ?? 0) > 0;
  const clothes: ThingEntry[] =
    i.outfits === null
      ? [{ key: "loading", en: "…", pt: "…", off: true }]
      : i.outfits.map((o, k) => ({ key: `outfit:${k}`, en: o.name, pt: o.name, on: k === i.outfit }));
  const wear: ThingEntry[] = WEAR_SLOTS.map((s) => {
    const on = i.worn[s] !== "none";
    const can = on || i.has[s] !== "none";
    return {
      key: `wear:${s}`,
      en: WEAR_NAMES[s][0],
      pt: WEAR_NAMES[s][1],
      on,
      ...(can ? {} : { off: true, note: ["not in this outfit", "não está nesta roupa"] as [string, string] }),
    };
  });
  // (plan 170 phase 12) Nico's people's: a face covered — the bandana, a Wheelman's balaclava
  if (i.crime && i.crime.rank > 0)
    for (const [k, en, pt, rank] of [
      ["bandana", "Bandana over the face", "Bandana no rosto", 1],
      ["balaclava", "Balaclava", "Balaclava", 3],
    ] as const)
      wear.push({
        key: `mask:${k}`,
        en,
        pt,
        on: i.crime.mask === k,
        ...(i.crime.rank >= rank ? {} : { off: true, note: ["a Wheelman's", "de Piloto de fuga"] as [string, string] }),
      });
  const eat: ThingEntry[] = FOOD_ORDER.filter((id) => id in EATEN && has(id)).map((id) => ({
    key: `eat:${id}`,
    en: FOOD_NAMES[id]?.[0] ?? id,
    pt: FOOD_NAMES[id]?.[1] ?? id,
    item: id,
    n: i.counts[id],
    ...((EATEN[id as keyof typeof EATEN]?.hp ?? 0) < 0
      ? { note: ["it makes you sick", "faz mal"] as [string, string] }
      : {}),
  }));
  const heal: ThingEntry[] = has("aid")
    ? [{ key: "aid", en: "First aid", pt: "Primeiros socorros", item: "aid", n: i.counts.aid }]
    : [];
  const gear: ThingEntry[] = [
    ...(has("umbrella")
      ? [{ key: "umbrella", en: "Umbrella", pt: "Guarda-chuva", item: "umbrella", on: i.hand === "umbrella" }]
      : []),
    soon("lantern", "Lantern", "Lampião"),
    soon("binoculars", "Binoculars", "Binóculo"),
  ];
  const ride: ThingEntry[] = [
    ...BOARD_ITEMS.filter(has).map((id) => ({
      key: `board:${id}`,
      en: "Skateboard",
      pt: "Skate",
      item: id,
      on: i.hand === id,
    })),
    soon("sled", "Sled", "Trenó"),
  ];
  return [
    { key: "clothes", en: "Clothes", pt: "Roupas", entries: clothes },
    { key: "wear", en: "Wear", pt: "Acessórios", entries: wear },
    { key: "eat", en: "Eat & drink", pt: "Comer e beber", entries: eat },
    { key: "heal", en: "Heal", pt: "Curar", entries: heal },
    { key: "gear", en: "Gear", pt: "Equipamento", entries: gear },
    { key: "ride", en: "Ride", pt: "Andar", entries: ride },
    {
      key: "outdoors",
      en: "Outdoors",
      pt: "Ao ar livre",
      entries: [
        soon("campfire", "Campfire", "Fogueira"),
        soon("snowballs", "Snowballs", "Bolas de neve"),
        soon("rest", "Sit & rest", "Sentar e descansar"),
      ],
    },
    {
      key: "memories",
      en: "Memories",
      pt: "Memórias",
      entries: [soon("photo", "Photo mode", "Modo foto"), soon("journal", "Journal", "Diário")],
    },
  ];
}

/** A sector's entry at `ix` (Q/E's place, kept in range); null when it has none. */
export function entryAt(s: ThingSector, ix: number): ThingEntry | null {
  if (!s.entries.length) return null;
  const n = s.entries.length;
  return s.entries[((ix % n) + n) % n];
}

/** Where a sector's Q/E starts: on what's worn or in hand (the outfit you have on), else the first. */
export function startIx(s: ThingSector): number {
  const k = s.key === "clothes" ? s.entries.findIndex((e) => e.on) : -1;
  return Math.max(0, k);
}

/** Whether a sector has anything to do now (else it's dimmed, as the weapon wheel's empty kinds). */
export const sectorLive = (s: ThingSector): boolean => s.entries.some((e) => !e.soon && !e.off);
