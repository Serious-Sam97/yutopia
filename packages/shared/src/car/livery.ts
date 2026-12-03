// Liveries (docs/plan/160-liveries.md): a vehicle's wrap — its stripes, its swoosh, its emblem and its name — as a
// design, plain data. Each model has its zones made in Blender (tools/art/cars/zones.py: a car's sides, its stripe,
// its bonnet, roof and back; a van's cargo side; a box's sides, its door, its cab's doors), each zone's size in
// metres in the manifest. A design is laid out on each zone it uses in metres, never stretched (a 0.9 m emblem is
// 0.9 m on a 5 m box), and the client paints each zone's picture once per design, zone and language
// (apps/client/src/world/tp/car/livery-paint.ts).
//
// Who wears what: the fleets by their role (the depot's, the police's, the taxi's — `fleetLivery`); a car someone
// bought, the one chosen at the dealer (`CarLook.livery`, checked by `validLivery`): a ready one in its colours, or
// one made by its owner (F2c: their own words, colours and an emblem from the set). The same design can be painted
// on other things (the depot's signs: F6b).

/** A zone's size and which end of its picture is the vehicle's nose (a side's: "l" on its left, "r" on its right;
 *  "" on top and at the back) — the manifest's `zones`. */
export interface ZoneInfo {
  w: number;
  h: number;
  nose: string;
}

/** The styles a player may wear: the dealer's ready ones and the maker's. */
export const LIVERY_STYLES = ["stripes", "racing", "rally", "band", "swoosh", "company"] as const;
export type LiveryStyle = (typeof LIVERY_STYLES)[number];
/** The fleets' own, by their role. */
export const FLEET_STYLES = ["depot", "police", "taxi"] as const;
export type FleetStyle = (typeof FLEET_STYLES)[number];

/** The emblems (drawn by the painter: ours, no one's mark). */
export const EMBLEMS = [
  "parcel",
  "star",
  "shield",
  "bolt",
  "leaf",
  "wave",
  "peak",
  "fish",
  "deer",
  "wrench",
  "cup",
  "flake",
  "sun",
  "crown",
  "heart",
  "letter",
] as const;
export type Emblem = (typeof EMBLEMS)[number];

export interface Livery {
  style: LiveryStyle | FleetStyle;
  /** its main colour (the band, the stripes, the swoosh) */
  c1: number;
  /** its second (a pinstripe, the emblem's ground) */
  c2: number;
  /** its lettering's */
  ink: number;
  emblem?: Emblem;
  /** its name (a made one's: its owner's words; a rally car's: its number) */
  text?: string;
  /** a line under the name */
  sub?: string;
}

/** The colours the dealer's picker offers for a livery (any colour is valid on the wire). */
export const LIVERY_COLOURS: number[] = [
  0xf2f2ee, // white
  0x1b1d22, // black
  0xc9ccc8, // silver
  0xb3261e, // red
  0xe26a1b, // orange
  0xf7c615, // yellow
  0xe8be32, // gold
  0x2f5d3a, // green
  0x1d6e6a, // teal
  0x1f3f8f, // blue
  0x1f2f4f, // navy
  0x7a2f4e, // burgundy
];

/** What wearing one costs at the dealer: a ready one, one made. */
export const LIVERY_PRICE = { ready: 350, made: 900 } as const;
/** How long its words may be. */
export const LIVERY_TEXT_MAX = 18;
export const LIVERY_SUB_MAX = 28;

/** The dealer's ready liveries (F2b): a style in a pair of colours (the panel lets the colours change). */
export const READY_LIVERIES: { id: string; livery: Livery }[] = [
  { id: "stripes-white", livery: { style: "stripes", c1: 0xf2f2ee, c2: 0x1b1d22, ink: 0xf2f2ee } },
  { id: "stripes-red", livery: { style: "stripes", c1: 0xb3261e, c2: 0xe8be32, ink: 0xf2f2ee } },
  { id: "racing-white", livery: { style: "racing", c1: 0xf2f2ee, c2: 0x1b1d22, ink: 0x1b1d22 } },
  { id: "racing-blue", livery: { style: "racing", c1: 0x1f3f8f, c2: 0xf2f2ee, ink: 0xf2f2ee } },
  { id: "rally-7", livery: { style: "rally", c1: 0x1f3f8f, c2: 0xe8be32, ink: 0x1b1d22, text: "7" } },
  { id: "rally-21", livery: { style: "rally", c1: 0xb3261e, c2: 0xf2f2ee, ink: 0x1b1d22, text: "21" } },
  { id: "band-teal", livery: { style: "band", c1: 0x1d6e6a, c2: 0xf2f2ee, ink: 0xf2f2ee, emblem: "wave" } },
  { id: "swoosh-green", livery: { style: "swoosh", c1: 0x2f5d3a, c2: 0xe8be32, ink: 0x2f5d3a, emblem: "leaf" } },
];

/** The fleets' liveries by role (none for any other). */
export function fleetLivery(role: string): Livery | null {
  if (role === "depot") return { style: "depot", c1: 0x1f2f4f, c2: 0xe8be32, ink: 0x1f2f4f, emblem: "parcel" };
  if (role === "police") return { style: "police", c1: 0x0f1a3a, c2: 0xbf9e26, ink: 0x0f1a3a, emblem: "shield" };
  if (role === "taxi") return { style: "taxi", c1: 0x111111, c2: 0xf2f2ee, ink: 0x111111 };
  return null;
}

// ── checked: what a player may wear (the server keeps only this) ──────────────────────────────────────────

// (words not painted on a car: a short list, both languages, matched whole or inside a word)
const BANNED = [
  "fuck",
  "shit",
  "cunt",
  "bitch",
  "nazi",
  "porra",
  "caralho",
  "merda",
  "puta",
  "foda",
  "buceta",
  "cacete",
  "viado",
  "piroca",
];

/** A livery's words as they may be painted: letters (accented too), digits, a few marks; spaces run together; at
 *  most `max` long. Empty if it holds a word not allowed. */
export function liveryWords(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  const t = s
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N} .,&'!?\-·/+#]/gu, "")
    .trim()
    .slice(0, max)
    .trim();
  const plain = t
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]/g, "");
  if (BANNED.some((w) => plain.includes(w))) return "";
  return t;
}

const isColour = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) <= 0xffffff;

/** A livery someone chose (the dealer's, made), checked: a player's style, real colours, an emblem of the set,
 *  words allowed; null if it isn't one. A fleet's style isn't anyone's to wear. */
export function validLivery(x: unknown): Livery | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!(LIVERY_STYLES as readonly unknown[]).includes(o.style)) return null;
  if (!isColour(o.c1) || !isColour(o.c2) || !isColour(o.ink)) return null;
  const l: Livery = { style: o.style as LiveryStyle, c1: o.c1, c2: o.c2, ink: o.ink };
  if (o.emblem !== undefined && o.emblem !== null) {
    if (!(EMBLEMS as readonly unknown[]).includes(o.emblem)) return null;
    l.emblem = o.emblem as Emblem;
  }
  for (const [k, max] of [
    ["text", LIVERY_TEXT_MAX],
    ["sub", LIVERY_SUB_MAX],
  ] as const) {
    const v = o[k];
    if (v === undefined || v === null || v === "") continue;
    const w = liveryWords(v, max);
    // (words that aren't allowed, or that came out other than sent: refused, not quietly changed)
    if (!w || w !== String(v).replace(/\s+/g, " ").trim()) return null;
    l[k] = w;
  }
  // (a rally car's number: digits, at most three)
  if (l.style === "rally" && l.text !== undefined && !/^\d{1,3}$/.test(l.text)) return null;
  return l;
}

/** Whether a livery is one of the dealer's ready ones (its price): no words of its own but a rally number. */
export function isReadyLivery(l: Livery): boolean {
  return READY_LIVERIES.some((r) => r.livery.style === l.style) && !l.sub && (l.style === "rally" || !l.text);
}

// ── laid out: what's drawn on each zone, in metres ─────────────────────────────────────────────────────────

/** A thing drawn on a zone: in metres from its picture's bottom-left (x across, y up), as seen from outside. */
export type LiveryItem =
  | { k: "rect"; x: number; y: number; w: number; h: number; c: number }
  /** a swoosh: filled under a curve from (x0, y0) rising to (x1, y1), and a line `gap` over it */
  | {
      k: "swoosh";
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      c: number;
      line?: { c: number; w: number; gap: number };
    }
  | { k: "checker"; x: number; y: number; w: number; h: number; rows: number; c1: number; c2: number }
  | {
      k: "text";
      s: string;
      x: number;
      y: number;
      size: number;
      c: number;
      align: "l" | "c" | "r";
      weight: number;
      maxW: number;
    }
  | { k: "emblem"; e: Emblem; x: number; y: number; r: number; c1: number; c2: number; letter?: string }
  | { k: "roundel"; x: number; y: number; r: number; c: number; ring: number };

/** A zone name's family: "side_l" → "side", "box_r" → "box". */
export const zoneBase = (name: string): string => name.replace(/_[lr]$/, "");

/** The zones a livery is painted on, of those a model has: its main side (a box's, a van's cargo side, a car's
 *  between its arches), its stripe, its top, its back, its cab's doors. */
export function liveryZones(l: Livery, have: readonly string[]): string[] {
  const has = (b: string) => have.some((z) => zoneBase(z) === b);
  const main = has("box") ? "box" : has("panel") ? "panel" : "side";
  const want = new Set<string>();
  switch (l.style) {
    case "depot":
    case "swoosh":
    case "company":
      want.add(main).add("cab").add("back");
      break;
    case "police":
      want.add(main === "box" ? "box" : main);
      break;
    case "taxi":
      want.add("flank");
      break;
    case "stripes":
      want.add("flank");
      break;
    case "racing":
      want.add("bonnet").add("roof").add("boot").add("back");
      break;
    case "rally":
      want.add("side").add("flank").add("bonnet");
      break;
    case "band":
      want.add(has("flank") ? "flank" : main).add("cab");
      break;
  }
  return have.filter((z) => want.has(zoneBase(z)));
}

/** What's drawn on one of a model's zones (`name`, its size and nose), in metres; `pt`: the fleets' words in
 *  Portuguese. Laid out with the nose on the picture's left, then turned round for a zone whose nose is on its
 *  right (the swoosh still rising to the back, the words still read left to right). */
export function liveryItems(l: Livery, name: string, z: ZoneInfo, pt: boolean, kind = ""): LiveryItem[] {
  const items = layOut(l, zoneBase(name), z, pt, kind);
  return z.nose === "r" ? items.map((it) => mirror(it, z.w)) : items;
}

function mirror(it: LiveryItem, w: number): LiveryItem {
  switch (it.k) {
    case "rect":
    case "checker":
      return { ...it, x: w - it.x - it.w };
    case "swoosh":
      return { ...it, x0: w - it.x0, x1: w - it.x1 };
    case "text":
      return { ...it, x: w - it.x, align: it.align === "l" ? "r" : it.align === "r" ? "l" : "c" };
    default:
      return { ...it, x: w - it.x };
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function layOut(l: Livery, base: string, z: ZoneInfo, pt: boolean, kind: string): LiveryItem[] {
  const { w, h } = z;
  const out: LiveryItem[] = [];
  // (the depot's mark: its parcel in cream on navy, as on its signs)
  const glyph = l.style === "depot" ? 0xf4f1e6 : l.c2;
  const emblem = (x: number, y: number, r: number) => {
    if (l.emblem)
      out.push({ k: "emblem", e: l.emblem, x, y, r, c1: l.c1, c2: glyph, letter: (l.text ?? "?").slice(0, 1) });
  };
  const words = (
    name: string,
    sub: string | undefined,
    x: number,
    y: number,
    size: number,
    maxW: number,
    align: "l" | "c" | "r" = "l",
  ) => {
    if (name) out.push({ k: "text", s: name, x, y, size, c: l.ink, align, weight: 900, maxW });
    if (sub)
      out.push({ k: "text", s: sub, x, y: y - size * 0.95, size: size * 0.42, c: l.ink, align, weight: 700, maxW });
  };
  // (the fleets' and a made one's words)
  const name =
    l.style === "depot"
      ? pt
        ? "DEPÓSITO"
        : "DEPOT"
      : l.style === "police"
        ? pt
          ? "POLÍCIA"
          : "POLICE"
        : (l.text ?? "");
  const sub =
    l.style === "depot"
      ? pt
        ? "Cargas · Encomendas · Comida"
        : "Cargo · Parcels · Food"
      : l.style === "police"
        ? pt
          ? "MUNICIPAL · YUTOPIA"
          : "TOWN OF YUTOPIA"
        : l.sub;
  const fleetWord = kind === "van" ? (pt ? "ENTREGAS" : "DELIVERIES") : pt ? "FROTA DO DEPÓSITO" : "DEPOT FLEET";

  switch (l.style) {
    case "depot":
    case "swoosh":
    case "company": {
      if (base === "cab") {
        // (F3a: small on the cab's doors — the mark and the fleet's word, or the made one's name)
        const r = clamp(h * 0.28, 0.08, 0.16);
        emblem(r * 1.3, h * 0.55, r);
        const tx = l.emblem ? r * 2.8 : 0.06;
        const s = clamp(h * 0.16, 0.05, 0.11);
        if (l.style === "depot") words(pt ? "DEPÓSITO" : "DEPOT", fleetWord, tx, h * 0.6, s, w - tx - 0.04);
        else words(name, undefined, tx, h * 0.55, s, w - tx - 0.04);
        break;
      }
      if (base === "back") {
        const r = clamp(h * 0.18, 0.1, 0.32);
        const s = clamp(h * 0.14, 0.07, 0.28);
        emblem(w / 2, h * 0.68, r);
        words(name, undefined, w / 2, l.emblem ? h * 0.68 - r * 1.25 - s * 0.6 : h * 0.55, s, w * 0.9, "c");
        if (l.style !== "company") out.unshift({ k: "rect", x: 0, y: 0, w, h: clamp(h * 0.1, 0.03, 0.12), c: l.c1 });
        break;
      }
      // the main side: the swoosh along its foot rising to the back, the emblem and the name by the nose — in
      // metres: a box's big, a car's door small, neither stretched
      if (l.style !== "company") {
        const lo = clamp(h * 0.16, 0.05, 0.42);
        const rise = clamp(h * 0.32, 0.1, 0.75);
        out.push({
          k: "swoosh",
          x0: 0,
          y0: lo,
          x1: w,
          y1: lo + rise,
          c: l.c1,
          line: { c: l.c2, w: clamp(h * 0.035, 0.012, 0.06), gap: clamp(h * 0.07, 0.025, 0.14) },
        });
      }
      const r = clamp(h * 0.2, 0.08, 0.45);
      const top = h * (l.style === "company" ? 0.6 : 0.66);
      const ex = l.style === "company" ? w * 0.5 - Math.min(w * 0.3, r * 4) : Math.min(w * 0.06, 0.3) + r;
      emblem(ex, top, r);
      const s = clamp(h * 0.24, 0.06, 0.42);
      const tx = l.emblem ? ex + r * 1.35 : ex - r;
      words(name, sub, tx, top + s * 0.1, s, Math.min(w * 0.62, w - tx - 0.05));
      // (the fleet's word at the back end, on the swoosh)
      if (l.style === "depot" && w > 2)
        out.push({
          k: "text",
          s: fleetWord,
          x: w - 0.08,
          y: clamp(h * 0.07, 0.03, 0.2),
          size: clamp(h * 0.08, 0.03, 0.16),
          c: 0xfbf6e8,
          align: "r",
          weight: 800,
          maxW: w * 0.4,
        });
      break;
    }
    case "police": {
      // (the white doors are its paint's, by its role: the stripe, the gold line, the crest and the word here)
      const sh = clamp(h * 0.12, 0.04, 0.12);
      out.push({ k: "rect", x: 0, y: h * 0.18, w, h: sh, c: l.c1 });
      out.push({ k: "rect", x: 0, y: h * 0.18 + sh + 0.012, w, h: clamp(h * 0.03, 0.01, 0.025), c: l.c2 });
      const r = clamp(h * 0.18, 0.06, 0.2);
      emblem(w * 0.2, h * 0.64, r);
      const s = clamp(h * 0.2, 0.06, 0.2);
      words(name, sub, w * 0.2 + r * 1.5, h * 0.66, s, w * 0.7);
      break;
    }
    case "taxi": {
      // (two rows of chequers along its foot, TAXI on a yellow block over them)
      const sq = clamp(h * 0.24, 0.03, 0.06);
      out.push({ k: "checker", x: 0, y: 0, w, h: sq * 2, rows: 2, c1: l.c1, c2: l.c2 });
      const s = clamp(h * 0.38, 0.05, 0.09);
      const bw = s * 4.4;
      out.push({ k: "rect", x: w * 0.42 - bw / 2, y: sq * 2 + 0.006, w: bw, h: s * 1.35, c: 0xf7c615 });
      out.push({
        k: "text",
        s: pt ? "TÁXI" : "TAXI",
        x: w * 0.42,
        y: sq * 2 + 0.006 + s * 0.68,
        size: s,
        c: l.ink,
        align: "c",
        weight: 900,
        maxW: bw * 0.92,
      });
      break;
    }
    case "stripes": {
      // (two stripes its whole length: a broad one, a fine one over it)
      const b = clamp(h * 0.3, 0.04, 0.08);
      out.push({ k: "rect", x: 0, y: h * 0.2, w, h: b, c: l.c1 });
      out.push({ k: "rect", x: 0, y: h * 0.2 + b + 0.018, w, h: clamp(b * 0.3, 0.012, 0.022), c: l.c2 });
      break;
    }
    case "racing": {
      // (twin stripes nose to tail over its top and down its back, a pinstripe at each edge)
      const sw = clamp(w * 0.17, 0.16, 0.26);
      const gap = clamp(w * 0.05, 0.05, 0.09);
      const pin = 0.014;
      for (const sgn of [-1, 1]) {
        const x = w / 2 + (sgn < 0 ? -gap / 2 - sw : gap / 2);
        out.push({ k: "rect", x: x - pin - 0.008, y: 0, w: sw + 2 * (pin + 0.008), h, c: l.c2 });
        out.push({ k: "rect", x, y: 0, w: sw, h, c: l.c1 });
      }
      break;
    }
    case "rally": {
      if (base === "side") {
        // (its number in a white roundel on the front door; its sponsor's words by the back)
        const r = clamp(h * 0.3, 0.12, 0.2);
        out.push({ k: "roundel", x: Math.min(w * 0.28, 0.6), y: h * 0.55, r, c: 0xf2f2ee, ring: l.c1 });
        out.push({
          k: "text",
          s: l.text || "7",
          x: Math.min(w * 0.28, 0.6),
          y: h * 0.55,
          size: r * 1.05,
          c: l.ink,
          align: "c",
          weight: 900,
          maxW: r * 1.6,
        });
        if (l.sub)
          out.push({
            k: "text",
            s: l.sub,
            x: w * 0.72,
            y: h * 0.4,
            size: clamp(h * 0.12, 0.04, 0.08),
            c: l.c1,
            align: "c",
            weight: 800,
            maxW: w * 0.4,
          });
      } else if (base === "flank") {
        out.push({ k: "rect", x: 0, y: 0, w, h: clamp(h * 0.35, 0.04, 0.09), c: l.c1 });
        out.push({ k: "rect", x: 0, y: clamp(h * 0.35, 0.04, 0.09) + 0.01, w, h: 0.016, c: l.c2 });
      } else if (base === "bonnet") {
        out.push({ k: "rect", x: w * 0.12, y: 0, w: clamp(w * 0.12, 0.12, 0.2), h, c: l.c1 });
      }
      break;
    }
    case "band": {
      if (base === "cab") {
        const r = clamp(h * 0.28, 0.08, 0.16);
        emblem(r * 1.3, h * 0.55, r);
        words(name, undefined, l.emblem ? r * 2.8 : 0.06, h * 0.55, clamp(h * 0.16, 0.05, 0.11), w * 0.7);
        break;
      }
      // (a band its whole length, the emblem and the name on it by the nose)
      const bh = clamp(h * 0.7, 0.1, 0.9);
      const y0 = (h - bh) / 2;
      out.push({ k: "rect", x: 0, y: y0, w, h: bh, c: l.c1 });
      out.push({ k: "rect", x: 0, y: y0 + bh + 0.006, w, h: clamp(bh * 0.08, 0.008, 0.03), c: l.c2 });
      const r = bh * 0.38;
      emblem(Math.min(w * 0.08, 0.4) + r, y0 + bh / 2, r);
      if (name) {
        const tx = l.emblem ? Math.min(w * 0.08, 0.4) + r * 2.4 : 0.1;
        out.push({
          k: "text",
          s: name,
          x: tx,
          y: y0 + bh / 2,
          size: bh * 0.42,
          c: l.ink,
          align: "l",
          weight: 900,
          maxW: w * 0.6,
        });
      }
      break;
    }
  }
  return out;
}
