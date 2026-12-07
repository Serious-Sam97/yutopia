"use client";

import { DEFAULT_PHONE, type GpsFriend, type PhoneSettings } from "@yutopia/shared/phone";
import type { Route, RouteMode } from "@yutopia/shared/route";
import { useRef, useSyncExternalStore } from "react";

// The phone's own state (Vortex Mobile, docs/plan/21-cellphone.md): its
// screens, the team, threads and texts, the call, the camera, the gallery.
// The phone chunk writes, its screens read with usePhone(selector). The HUD
// only sees the summary in hud.phone (store.ts).

export type AppId =
  | "home"
  | "phone"
  | "messages"
  | "camera"
  | "gallery"
  | "contacts"
  | "settings"
  | "store"
  | "maps"
  // (plan 144) the money and the jobs
  | "bank"
  | "jobs"
  // (plan 173) the Store's
  | "weather"
  | "car"
  // (plan 173 phase 8) a job's own, while I have it
  | "dispatch"
  | "mdt"
  | "burner"
  | "works"
  | "cases";

// a screen on the stack: an app and where in it (a thread, a contact, a photo…)
export interface Screen {
  app: AppId | "lock" | "boot" | "call";
  view?: string;
  arg?: string;
}

export interface Contact {
  uid: number; // 0: Vortex
  name: string;
  avatar: string; // the avatar seed (Face)
  online: boolean; // in Yutopia right now
  area: string | null; // the room they're in
  here: boolean; // in the world with me (everyone online is)
  status: string; // online · away · dnd
}

export interface PhotoRef {
  id: number;
  kind: "photo" | "video";
  secs: number; // a video's length
  owner: number; // whose it is (a photo sent to me is someone else's)
  url: string;
  w: number;
  h: number;
  filter: string;
  where: string; // "Open office · Yutopia Demo"
  at: number; // ms
  selfie: boolean;
  sent?: boolean;
}

/** (plan 173) a place sent in a text: the Grounds' coords and its area's name */
export interface MsgPin {
  x: number;
  z: number;
  name: string;
}
export interface Msg {
  id: number; // negative while it's on its way
  thread: number;
  from: number | null; // user id; null: Vortex
  kind: "text" | "photo" | "call" | "system";
  body: string;
  photo: PhotoRef | null;
  call: { end: string; secs: number; video: boolean; from: number } | null;
  /** (plan 173) a place on the map: Enter on it sets the route */
  pin?: MsgPin | null;
  reactions: Record<string, number[]>; // emote → who
  replyTo: number | null;
  at: number; // ms
  pending?: boolean;
  failed?: boolean;
}

export interface Thread {
  id: number;
  kind: "direct" | "group" | "everyone" | "npc";
  name: string; // groups and everyone's; a direct one is named after the other person
  members: number[]; // user ids (not me)
  unread: number;
  last: Msg | null;
  muted: boolean;
  readAt: Record<string, number>; // uid → the last message id they've read
  who: Record<string, { name: string; avatar: string }>; // its members (people not in my contacts too)
  /** (plan 173) a job's person's thread: who (shared JOB_PEOPLE) — read-only, their face the job's mark */
  npc?: string;
}

export interface CallView {
  id: string; // the world-server's call id ("" until it answers; "tape" for a keypad secret number's line)
  phase: "dialing" | "incoming" | "ringing" | "live" | "ended";
  outgoing: boolean;
  video: boolean;
  from: number;
  peers: { uid: number; name: string; avatar: string; space: string; state: "ringing" | "in" | "left" }[];
  startedAt: number; // client ms (live)
  end?: string; // why it ended (shared CallEnd), shown for a moment
  muted: boolean;
  speaker: boolean;
  camOn: boolean;
  level: number; // the far voice's level (the waveform), 0..1
  talk?: number[]; // who's speaking right now (a call of three or more lights them up)
  tape?: { line: string }; // a keypad secret number's old line (world/phone/tapes.ts): what it's saying
  /** (plan 173) answered from the card with the phone away: at the ear, no screen */
  ear?: boolean;
}

export interface CameraState {
  mode: "photo" | "selfie";
  video: boolean; // recording video instead of taking photos
  rec: number; // recording since (ms), 0: not
  filter: string; // none · film · vhs · bw · polaroid
  pose: string; // "" · smile · peace · wink · point · thumbs · or an emote
  flash: boolean;
  timer: number; // s (0, 3, 10)
  count: number; // the self-timer counting down (0: not)
  zoom: number; // 1..3
  last: PhotoRef | null; // the last one taken (the thumbnail)
  busy: boolean; // taking / saving one
}

export interface Recent {
  id: number; // the message
  at: number;
  peers: number[]; // who was on it (not me)
  call: { end: string; secs: number; video: boolean; from: number };
}

export interface Peek {
  key: number;
  kind: "text" | "missed" | "info";
  title: string;
  body: string;
  avatar: string; // a face (seed)
  thread?: number;
  at: number;
}

export interface PhoneState {
  open: boolean;
  booted: boolean; // the boot ran this session
  stack: Screen[];
  sel: number; // the highlighted thing on screen (keyboard)
  settings: PhoneSettings;
  settingsLoaded: boolean;
  me: { uid: number; name: string; avatar: string };
  contacts: Contact[];
  contactsAt: number;
  threads: Thread[];
  threadsLoaded: boolean;
  msgs: Record<number, Msg[]>; // per thread, oldest first
  more: Record<number, boolean>; // older messages to load
  typing: Record<number, { uid: number; until: number }>;
  photos: PhotoRef[];
  photosLoaded: boolean;
  viewing: PhotoRef | null; // a photo / video opened from a thread (maybe someone else's)
  recents: Recent[];
  call: CallView | null;
  peek: Peek | null;
  /** (plan 173) a notice while it's out: a banner slides down inside its screen */
  banner: (Omit<Peek, "kind"> & { kind: string }) | null;
  camera: CameraState | null;
  note: string; // a short line at the bottom of the phone ("Saved", "Couldn't send"…)
  gps: GpsView;
  /** (plan 173) the soft keys' line: what Enter and the option do on what's pointed at ("" — nothing) */
  soft: { enter: string; opt: string };
  /** (plan 173) the first open's portal, played over the screen (never in the way of a key): when it began, 0 */
  bootAt: number;
}

// The GPS (docs/plan/37-the-gps.md, world/phone/gps.ts): where I'm going, the
// route there and how far along it I am, the contacts sharing where they are.
export interface GpsTarget {
  key: string; // a place's key (shared route.ts gpsPlaces), or "f:<uid>" for a friend
  name: string;
  p: [number, number]; // the Grounds' coords
  friend?: number;
}
export interface GpsView {
  target: GpsTarget | null;
  mode: RouteMode;
  route: Route | null;
  at: number; // m along the route I've come
  next: number; // the next step (route.steps index)
  rerouting: boolean;
  noRoute: boolean;
  arrived: number; // when I got there (ms; "You've arrived" for a moment), 0
  friends: GpsFriend[];
  northUp: boolean;
}

const initial: PhoneState = {
  open: false,
  booted: false,
  stack: [{ app: "home" }],
  sel: 0,
  settings: DEFAULT_PHONE,
  settingsLoaded: false,
  me: { uid: 0, name: "", avatar: "{}" },
  contacts: [],
  contactsAt: 0,
  threads: [],
  threadsLoaded: false,
  msgs: {},
  more: {},
  typing: {},
  photos: [],
  photosLoaded: false,
  viewing: null,
  recents: [],
  call: null,
  peek: null,
  banner: null,
  camera: null,
  note: "",
  soft: { enter: "", opt: "" },
  bootAt: 0,
  gps: {
    target: null,
    mode: "foot",
    route: null,
    at: 0,
    next: 1,
    rerouting: false,
    noRoute: false,
    arrived: 0,
    friends: [],
    northUp: false,
  },
};

// (one store for the page's life: a hot reload of this file in dev re-ran it and made a second — the Phone made
// before kept writing the old one, the screens read the new, and Enter on Home opened nothing, 2026-12-07)
const g = globalThis as { __phoneStore?: { state: PhoneState; subs: Set<() => void> } };
if (!g.__phoneStore) g.__phoneStore = { state: initial, subs: new Set() };
const box = g.__phoneStore;
const subs = box.subs;

export const phone = {
  get: () => box.state,
  set(patch: Partial<PhoneState> | ((s: PhoneState) => Partial<PhoneState>)) {
    const p = typeof patch === "function" ? patch(box.state) : patch;
    box.state = { ...box.state, ...p };
    for (const s of subs) s();
  },
  subscribe(cb: () => void) {
    subs.add(cb);
    return () => {
      subs.delete(cb);
    };
  },
  reset() {
    box.state = initial;
    for (const s of subs) s();
  },
};

export function usePhone<T>(sel: (s: PhoneState) => T): T {
  const cache = useRef<{ s: PhoneState | null; v: T }>({ s: null, v: undefined as T });
  const get = () => {
    const c = cache.current;
    if (c.s !== box.state) {
      c.s = box.state;
      c.v = sel(box.state);
    }
    return c.v;
  };
  return useSyncExternalStore(phone.subscribe, get, get);
}

export const top = (s: PhoneState): Screen => s.stack[s.stack.length - 1] ?? { app: "home" };
