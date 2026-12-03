import { type AvatarLayers, DEFAULT_AVATAR, OFFICER_UNIFORM, parseAvatar } from "./avatar.ts";

// (plan 152 F5a) The police uniform: worn by itself on duty — over a player's own look (their body, face, skin, hair,
// height kept), their own back when they go off duty (the world-server's law swaps them) — and by the NPC officers.
// A navy shirt, a dark vest, navy trousers, black boots, a navy cap, and the duty kit (the wardrobe's `extra-duty`,
// tools/art/life/extras.py `duty`: the belt with its holster — the taser's yellow back —, the cuffs' pouch and the
// radio; the gold badge and POLÍCIA on the vest, a patch on each sleeve). The kit isn't one of the wardrobe's own
// options (avatar.ts AVATAR_OPTIONS): nobody dresses as the police at their wardrobe.
//
// A look in uniform says only `"extra":"duty"` over the person's own body, face and hair: parseAvatar dresses any
// look with the kit in the whole uniform (avatar.ts OFFICER_UNIFORM). So it stays short, and a change to the uniform
// reaches every officer at once.

export { OFFICER_UNIFORM };

/** The longest a look's string should be (a state string of exactly 255 bytes goes out empty: colyseus-255). */
export const LOOK_MAX = 254;

const bytes = (s: string) => new TextEncoder().encode(s).length;
const UNIFORM_KEYS = new Set<string>(Object.keys(OFFICER_UNIFORM));
/** What may go, in this order, when a uniformed look is still too long (never the face, body or height). */
const SPARE: (keyof AvatarLayers)[] = ["eyewearColor", "eyewear", "stance", "gait", "beard"];

/** A uniformed look as the wire carries it: what isn't the default and isn't the uniform's, then the kit. */
function pack(a: AvatarLayers, drop: ReadonlySet<string>): string {
  const out: Record<string, string> = {};
  for (const k of Object.keys(DEFAULT_AVATAR) as (keyof AvatarLayers)[])
    if (!UNIFORM_KEYS.has(k) && !drop.has(k) && a[k] !== DEFAULT_AVATAR[k]) out[k] = a[k];
  out.extra = "duty";
  return JSON.stringify(out);
}

/** A person's look (JSON: whole or packed) in the uniform: their body, face, skin, hair, beard and height theirs, the
 *  uniform's clothes over them; packed, under 255 bytes where it can be (the spare fields dropped first) and never
 *  exactly 255. Not a look (not JSON of an object): back as it came. */
export function dutyLook(look: string): string {
  let o: unknown;
  try {
    o = JSON.parse(look);
  } catch {
    return look;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return look;
  const a = parseAvatar(o);
  const drop = new Set<string>();
  let s = pack(a, drop);
  for (const k of SPARE) {
    if (bytes(s) <= LOOK_MAX) break;
    drop.add(k);
    s = pack(a, drop);
  }
  // (still over — a long face code: never the one length that goes out empty)
  return bytes(s) === 255 ? `${s} ` : s;
}

/** Whether a look wears the uniform (its duty kit). */
export const inUniform = (look: string): boolean => /"extra"\s*:\s*"duty"/.test(look);

/** The NPC officers' look (a cast look's wire, as law.ts OFFICER_LOOK was): a man in the uniform, short dark hair. */
export const NPC_OFFICER_LOOK = dutyLook(
  JSON.stringify({ gender: "masculine", skin: "#a8693f", hair: "crew", hairColor: "#1c1410", gait: "calm" }),
);
