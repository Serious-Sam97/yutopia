import type { CallView, Contact, Msg, PhotoRef, Recent, Screen, Thread } from "@/world/phone/store";

// The phone's dev sheet (docs/plan/173-the-phone.md phase 0): one made-up phone, the same every
// time — Ana's, with three people, four threads, a few photos — so every screen has something to show.

const NOW = new Date(2026, 11, 6, 16, 47).getTime();
const MIN = 60_000;

export const ME = { uid: 1, name: "Ana Demo", avatar: "{}" };

export const CONTACTS: Contact[] = [
  { uid: 2, name: "Bia Demo", avatar: "{}", online: true, area: "Lobby", here: true, status: "online" },
  { uid: 3, name: "Caio Lima", avatar: "{}", online: true, area: "Open office", here: true, status: "dnd" },
  { uid: 4, name: "Duda Rocha", avatar: "{}", online: false, area: null, here: false, status: "online" },
];

// a picture for a photo: a gradient, a horizon and a sun, drawn as an SVG
function pic(a: string, b: string, sun: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="640" height="480" fill="url(#g)"/><circle cx="420" cy="250" r="70" fill="${sun}"/><rect y="300" width="640" height="180" fill="#1b1424" opacity="0.8"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const PHOTOS: PhotoRef[] = [
  {
    id: 11,
    kind: "photo",
    secs: 0,
    owner: 1,
    url: pic("#ffb35c", "#7a3bdc", "#ffe7a8"),
    w: 640,
    h: 480,
    filter: "none",
    where: "Silver Lake · Yutopia",
    at: NOW - 40 * MIN,
    selfie: false,
  },
  {
    id: 12,
    kind: "photo",
    secs: 0,
    owner: 1,
    url: pic("#9fd8ff", "#e8f3ff", "#fff"),
    w: 640,
    h: 480,
    filter: "film",
    where: "The campus · Yutopia",
    at: NOW - 3 * 60 * MIN,
    selfie: true,
  },
  {
    id: 13,
    kind: "video",
    secs: 14,
    owner: 1,
    url: pic("#2a1a4a", "#ff2d95", "#00e5d0"),
    w: 640,
    h: 480,
    filter: "vhs",
    where: "Long Pine Road",
    at: NOW - 26 * 60 * MIN,
    selfie: false,
    sent: true,
  },
  {
    id: 14,
    kind: "photo",
    secs: 0,
    owner: 1,
    url: pic("#556b2f", "#c9d6a3", "#fff4cc"),
    w: 640,
    h: 480,
    filter: "bw",
    where: "Hawk Pass",
    at: NOW - 30 * 60 * MIN,
    selfie: false,
  },
];

const msg = (m: Partial<Msg> & Pick<Msg, "id" | "thread" | "from" | "body">): Msg => ({
  kind: "text",
  photo: null,
  call: null,
  reactions: {},
  replyTo: null,
  at: NOW,
  ...m,
});

export const MSGS: Record<number, Msg[]> = {
  101: [
    msg({ id: 1, thread: 101, from: 2, body: "Já estás no lago?", at: NOW - 52 * MIN }),
    msg({ id: 2, thread: 101, from: 1, body: "Quase. A estrada está cheia de neve", at: NOW - 50 * MIN }),
    msg({
      id: 3,
      thread: 101,
      from: 2,
      body: "Traz o carro para a porta do café",
      at: NOW - 49 * MIN,
      reactions: { heart: [1] },
    }),
    msg({ id: 4, thread: 101, from: 1, body: "", kind: "photo", photo: PHOTOS[0] ?? null, at: NOW - 40 * MIN }),
    msg({ id: 5, thread: 101, from: 2, body: "Que pôr do sol 😍", at: NOW - 39 * MIN, replyTo: 4 }),
    msg({
      id: 6,
      thread: 101,
      from: 2,
      body: "",
      kind: "call",
      call: { end: "missed", secs: 0, video: false, from: 2 },
      at: NOW - 12 * MIN,
    }),
    msg({ id: 7, thread: 101, from: 2, body: "Liga-me quando puderes", at: NOW - 11 * MIN }),
  ],
  102: [
    msg({ id: 21, thread: 102, from: 3, body: "Alguém para o turno da noite?", at: NOW - 3 * 60 * MIN }),
    msg({ id: 22, thread: 102, from: 4, body: "Eu fico até às dez", at: NOW - 2.8 * 60 * MIN }),
    msg({ id: 23, thread: 102, from: 1, body: "Eu levo o camião", at: NOW - 2.5 * 60 * MIN }),
    // (plan 173 phase 6.2) a place, a link, a captioned photo
    msg({
      id: 24,
      thread: 102,
      from: 3,
      body: "aqui, atrás da bomba",
      pin: { x: 120.5, z: -42, name: "Posto Norte" },
      at: NOW - 2.4 * 60 * MIN,
    }),
    msg({
      id: 25,
      thread: 102,
      from: 4,
      body: "o mapa: https://yutopia.test/map?at=norte ok?",
      at: NOW - 2.3 * 60 * MIN,
    }),
    msg({
      id: 26,
      thread: 102,
      from: 1,
      body: "o camião, carregado",
      kind: "photo",
      photo: PHOTOS[1] ?? null,
      at: NOW - 2.2 * 60 * MIN,
      reactions: { clap: [3, 4] },
    }),
  ],
  103: [
    msg({ id: 31, thread: 103, from: null, body: "you walk like a cursor that learned to feel", at: NOW - 30 * MIN }),
    msg({
      id: 32,
      thread: 103,
      from: null,
      body: "call me. or don't. I'm in the walls either way",
      at: NOW - 29 * MIN,
    }),
  ],
  104: [msg({ id: 41, thread: 104, from: 4, body: "Bom dia, cidade ☕", at: NOW - 5 * 60 * MIN })],
  // (plan 173) a job's person: Nico's offers, read-only
  105: [
    msg({ id: 51, thread: 105, from: null, body: "Red Ken by the diner, §900, 20 min.", at: NOW - 9 * MIN }),
    msg({ id: 52, thread: 105, from: null, body: "Hot one: the owner's about. It's tracked.", at: NOW - 3 * MIN }),
  ],
};

const last = (id: number) => MSGS[id]?.[MSGS[id].length - 1] ?? null;
const WHO = Object.fromEntries(CONTACTS.map((c) => [String(c.uid), { name: c.name, avatar: c.avatar }]));

export const THREADS: Thread[] = [
  {
    id: 101,
    kind: "direct",
    name: "",
    members: [2],
    unread: 2,
    last: last(101),
    muted: false,
    readAt: { "2": 5 },
    who: WHO,
  },
  {
    id: 103,
    kind: "vortex",
    name: "Vortex",
    members: [],
    unread: 2,
    last: last(103),
    muted: false,
    readAt: {},
    who: {},
  },
  {
    id: 105,
    kind: "npc",
    name: "Nico",
    members: [],
    unread: 1,
    last: last(105),
    muted: false,
    readAt: {},
    who: {},
    npc: "nico",
  },
  {
    id: 102,
    kind: "group",
    name: "Turno da noite",
    members: [3, 4],
    unread: 0,
    last: last(102),
    muted: false,
    readAt: {},
    who: WHO,
  },
  {
    id: 104,
    kind: "everyone",
    name: "Yutopia Demo",
    members: [2, 3, 4],
    unread: 0,
    last: last(104),
    muted: true,
    readAt: {},
    who: WHO,
  },
];

export const RECENTS: Recent[] = [
  { id: 6, at: NOW - 12 * MIN, peers: [2], call: { end: "missed", secs: 0, video: false, from: 2 } },
  { id: 90, at: NOW - 2 * 60 * MIN, peers: [3], call: { end: "hangup", secs: 194, video: false, from: 1 } },
  { id: 91, at: NOW - 26 * 60 * MIN, peers: [2, 4], call: { end: "hangup", secs: 61, video: true, from: 4 } },
];

const peer = (uid: number, state: "ringing" | "in" | "left" = "in") => {
  const c = CONTACTS.find((x) => x.uid === uid);
  return { uid, name: c?.name ?? "", avatar: c?.avatar ?? "{}", space: "Yutopia Demo", state };
};
const call = (c: Partial<CallView>): CallView => ({
  id: "c1",
  phase: "live",
  outgoing: false,
  video: false,
  from: 2,
  peers: [peer(2)],
  startedAt: NOW - 192_000,
  muted: false,
  speaker: false,
  camOn: false,
  level: 0.4,
  ...c,
});

/** One screen of the sheet: what's on the stack, and what else the phone is doing. */
export interface Shot {
  id: string;
  label: string;
  stack?: Screen[];
  call?: CallView;
  camera?: "photo" | "selfie";
  closed?: "peek" | "pill"; // the phone put away, showing this
  world?: boolean; // needs the world (draws what it can here)
}

const H: Screen = { app: "home" };
export const SHOTS: Shot[] = [
  { id: "boot", label: "Boot", stack: [{ app: "boot" }] },
  { id: "home", label: "Home", stack: [H] },
  { id: "messages", label: "Messages", stack: [H, { app: "messages" }] },
  {
    id: "thread",
    label: "Messages · Bia",
    stack: [H, { app: "messages" }, { app: "messages", view: "thread", arg: "101" }],
  },
  {
    id: "group",
    label: "Messages · group",
    stack: [H, { app: "messages" }, { app: "messages", view: "thread", arg: "102" }],
  },
  {
    id: "group-info",
    label: "Messages · group's page",
    stack: [
      H,
      { app: "messages" },
      { app: "messages", view: "thread", arg: "102" },
      { app: "messages", view: "group", arg: "102" },
    ],
  },
  {
    id: "vortex-thread",
    label: "Messages · Vortex",
    stack: [H, { app: "messages" }, { app: "messages", view: "thread", arg: "103" }],
  },
  {
    id: "npc-thread",
    label: "Messages · Nico (a job's person)",
    stack: [H, { app: "messages" }, { app: "messages", view: "thread", arg: "105" }],
  },
  { id: "new", label: "New message", stack: [H, { app: "messages" }, { app: "messages", view: "new" }] },
  {
    id: "new-group",
    label: "New group",
    stack: [H, { app: "messages" }, { app: "messages", view: "new", arg: "group" }],
  },
  { id: "contacts", label: "Phone · contacts", stack: [H, { app: "phone" }] },
  { id: "card", label: "Contact · Bia", stack: [H, { app: "phone" }, { app: "contacts", view: "card", arg: "2" }] },
  { id: "add", label: "Add contact", stack: [H, { app: "phone" }, { app: "contacts", view: "add" }] },
  { id: "recents", label: "Phone · recents", stack: [H, { app: "phone", arg: "recents" }] },
  { id: "keypad", label: "Phone · keypad", stack: [H, { app: "phone", arg: "keypad" }] },
  {
    id: "incoming",
    label: "Call · incoming",
    stack: [H, { app: "call" }],
    call: call({ phase: "incoming", startedAt: 0 }),
  },
  {
    id: "dialing",
    label: "Call · ringing",
    stack: [H, { app: "call" }],
    call: call({ phase: "ringing", outgoing: true, from: 1, peers: [peer(3, "ringing")], startedAt: 0 }),
  },
  { id: "live", label: "Call · live", stack: [H, { app: "call" }], call: call({}) },
  {
    id: "group-call",
    label: "Call · three",
    stack: [H, { app: "call" }],
    call: call({ peers: [peer(2), peer(4)], talk: [4] }),
  },
  { id: "video", label: "Call · video", stack: [H, { app: "call" }], call: call({ video: true, camOn: true }) },
  {
    id: "group-video",
    label: "Call · group video",
    stack: [H, { app: "call" }],
    call: call({ video: true, camOn: true, peers: [peer(2), peer(3), peer(4)], talk: [3] }),
  },
  { id: "gallery", label: "Gallery", stack: [H, { app: "gallery" }] },
  {
    id: "photo",
    label: "Gallery · photo",
    stack: [H, { app: "gallery" }, { app: "gallery", view: "photo", arg: "11" }],
  },
  { id: "send", label: "Gallery · send", stack: [H, { app: "gallery" }, { app: "gallery", view: "send", arg: "11" }] },
  { id: "camera", label: "Camera", stack: [H], camera: "photo" },
  { id: "selfie", label: "Camera · selfie", stack: [H], camera: "selfie" },
  { id: "settings", label: "Settings", stack: [H, { app: "settings" }] },
  {
    id: "wallpaper",
    label: "Settings · wallpaper",
    stack: [H, { app: "settings" }, { app: "settings", view: "wallpaper" }],
  },
  { id: "sounds", label: "Settings · sounds", stack: [H, { app: "settings" }, { app: "settings", view: "sounds" }] },
  { id: "case", label: "Settings · case", stack: [H, { app: "settings" }, { app: "settings", view: "case" }] },
  { id: "about", label: "Settings · about", stack: [H, { app: "settings" }, { app: "settings", view: "about" }] },
  {
    id: "home-order",
    label: "Settings · Home screen",
    stack: [H, { app: "settings" }, { app: "settings", view: "order" }],
  },
  { id: "store", label: "Vortex Store", stack: [H, { app: "store" }] },
  { id: "vortex", label: "Vortex", stack: [H, { app: "vortex" }] },
  { id: "maps", label: "Maps", stack: [H, { app: "maps" }], world: true },
  { id: "bank", label: "Bank", stack: [H, { app: "bank" }], world: true },
  { id: "jobs", label: "Jobs", stack: [H, { app: "jobs" }], world: true },
  { id: "peek", label: "Away · a text peeks", closed: "peek" },
  { id: "pill", label: "Away · on a call", closed: "pill", call: call({}) },
];

export { NOW };
