import type { PhoneSettings } from "@yutopia/shared/phone";
import type { Key } from "@/lib/i18n";
import type { AppId } from "@/world/phone/store";
import type { IconName } from "./ui";

// (plan 173 phase 7) The apps, as manifests: what each is, where it shows. Home, the route and the Store read this
// one list — base apps always on the phone; optional ones the Store installs and removes (kept in the account,
// `settings.installed`); a job's own app while I have that job (phase 8). `settings.order` lays Home out.

export type AppKind = "base" | "optional" | "job";
export interface AppDef {
  id: AppId | SoonId;
  /** its name (the i18n key: app_<id>) */
  name: Key;
  icon: IconName | "vortex";
  kind: AppKind;
  /** the tile's paint where it has no class of its own (`t_<id>` in the sheet) */
  tint?: string;
  /** what Home's badge counts on it */
  badge?: "unread" | "missed" | "vortex";
  /** the Store's: a shelf, a line saying what it does, and not there yet (listed, not installable) */
  cat?: "tools" | "games" | "music" | "weird";
  desc?: Key;
  soon?: boolean;
}
/** apps the Store shows before they're made */
export type SoonId = "tape" | "snake" | "horoscope";

export const APPS: readonly AppDef[] = [
  { id: "phone", name: "app_phone", icon: "phone", kind: "base", badge: "missed" },
  { id: "messages", name: "app_messages", icon: "messages", kind: "base", badge: "unread" },
  { id: "camera", name: "app_camera", icon: "camera", kind: "base" },
  { id: "gallery", name: "app_gallery", icon: "gallery", kind: "base" },
  { id: "vortex", name: "app_vortex", icon: "vortex", kind: "base", badge: "vortex" },
  { id: "store", name: "app_store", icon: "store", kind: "base" },
  { id: "maps", name: "app_maps", icon: "maps", kind: "base" },
  { id: "bank", name: "app_bank", icon: "bank", kind: "base" },
  { id: "jobs", name: "app_jobs", icon: "briefcase", kind: "base" },
  { id: "settings", name: "app_settings", icon: "settings", kind: "base" },
  // the Store's
  {
    id: "weather",
    name: "app_weather",
    icon: "cloud",
    kind: "optional",
    cat: "tools",
    desc: "store_weather_d",
    tint: "linear-gradient(150deg,#8fd3ff,#3b8ee0 55%,#1d4f9a)",
    soon: true,
  },
  {
    id: "car",
    name: "app_car",
    icon: "car",
    kind: "optional",
    cat: "tools",
    desc: "store_car_d",
    tint: "linear-gradient(150deg,#ff9a6b,#d4452f 55%,#7a1d14)",
    soon: true,
  },
  {
    id: "tape",
    name: "store_tape",
    icon: "music",
    kind: "optional",
    cat: "music",
    desc: "store_tape_d",
    tint: "linear-gradient(150deg,#ffb35c,#b5562f)",
    soon: true,
  },
  {
    id: "snake",
    name: "store_snake",
    icon: "play",
    kind: "optional",
    cat: "games",
    desc: "store_snake_d",
    tint: "linear-gradient(150deg,#8aa04a,#3d5a1a)",
    soon: true,
  },
  {
    id: "horoscope",
    name: "store_horoscope",
    icon: "star",
    kind: "optional",
    cat: "weird",
    desc: "store_horoscope_d",
    tint: "linear-gradient(150deg,#a98bff,#4b1aa0)",
    soon: true,
  },
];

export const appDef = (id: string): AppDef | undefined => APPS.find((a) => a.id === id);

/** On my phone now: the base apps, the optional ones I installed (and are made). */
export function onPhone(a: AppDef, st: Pick<PhoneSettings, "installed">): boolean {
  if (a.soon) return false;
  if (a.kind === "base") return true;
  if (a.kind === "optional") return st.installed.includes(a.id);
  return false;
}

/** Home's apps: the ones on the phone, in my order (Settings → Home screen) — the placed first, the rest as listed. */
export function homeApps(st: Pick<PhoneSettings, "installed" | "order">): AppDef[] {
  const list = APPS.filter((a) => onPhone(a, st));
  const at = (id: string) => {
    const i = st.order.indexOf(id);
    return i < 0 ? st.order.length + list.findIndex((a) => a.id === id) : i;
  };
  return list.sort((a, b) => at(a.id) - at(b.id));
}

/** Can the route show it (an optional app not installed, or not made yet: Home instead). */
export function canOpen(id: string, st: Pick<PhoneSettings, "installed">): boolean {
  const a = appDef(id);
  return !a || onPhone(a, st);
}
