import { ANIM, seatByte, spaceGroundOf } from "@yutopia/shared";
import { layoutOf } from "@yutopia/shared/building-styles";
import { DEPOT_DESK, type DepotKit, depotHeading, depotPoint, TOWN_DEPOT } from "@yutopia/shared/depots";
import { bayFor, yardOf } from "@yutopia/shared/dock-sites";
import { bayPoint, inBayFrame } from "@yutopia/shared/docks";
import { faceByte } from "@yutopia/shared/facing";
import { BUILDINGS, DEPOTS, STATION, STREET } from "@yutopia/shared/grounds";
import { CLINIC_KEY, isJob, type JobId } from "@yutopia/shared/jobs";
import { biOf } from "@yutopia/shared/npc";
import { DOCKS, dockHandIn } from "@yutopia/shared/transport";
import { wire } from "../cast.ts";
import { Npc, type Player } from "../schema.ts";
import { seatFacing, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// (docs/plan/150-jobs-core-quality.md, phase 6) People at the job places, the plan's own NPCs (like the law's officers
// and the crime's contact): the depot's dispatcher by its window, the station's desk sergeant behind its front
// counter, the clinic's receptionist at her desk and its nurse (a new role) between her desk and the bays, and the
// bank's teller in his window against the Town hall (F4a). Each greets whoever comes up (once a while each); asked
// for work at the desk (the client's job:desk prompt → jobs:hire), the dispatcher and the sergeant say so when you're
// hired (jobs.ts hooks.hired). Whoever wakes at the clinic (WorldRoom.clinicSpot: inside, by its door) is seen out by
// the receptionist. Kept off any cast: fixed in the world, as the places are.

interface Folk {
  npc: Npc;
  /** where they stand (null till their floor's known: a town storey, laid with the world) */
  spot: () => { x: number; y: number; level: number; a: number } | null;
  /** their greeting: by whether the one coming up works their job */
  hi: (hired: boolean) => readonly [string, string];
  job?: JobId;
  /** greeted lately, by uid */
  met: Map<number, number>;
  placed: boolean;
  /** (plan 168) works by the hour: away when their spot's null */
  shift?: boolean;
}

const GREET_R = 3.2;
const GREET_AGAIN_MS = 90_000;
/** How fast the nurse walks her rounds (m/s) and how long she stays at each end. */
const NURSE_V = 1.1;
const NURSE_STAY_MS = [40_000, 15_000] as const;

const LOOKS = {
  dispatcher: {
    gender: "feminine",
    skin: "#c99a74",
    hair: "bun",
    hairColor: "#3a2a20",
    top: "jacket",
    topColor: "#d8963a",
    bottom: "trousers",
    bottomColor: "#2e3138",
    shoes: "boots",
  },
  sergeant: {
    gender: "masculine",
    skin: "#9a6a4c",
    hair: "short",
    hairColor: "#1c1816",
    top: "shirt",
    topColor: "#2a3d63",
    bottom: "trousers",
    bottomColor: "#1a1f28",
    shoes: "boots",
    accessory: "cap",
    accessoryColor: "#1f2a3a",
  },
  receptionist: {
    gender: "feminine",
    skin: "#e2bf9c",
    hair: "long",
    hairColor: "#6b4a2e",
    top: "sweater",
    topColor: "#8fb8c8",
    bottom: "skirt",
    bottomColor: "#2e3138",
  },
  nurse: {
    gender: "feminine",
    skin: "#b98a68",
    hair: "bun",
    hairColor: "#1c1816",
    top: "tee",
    topColor: "#5fa59a",
    bottom: "trousers",
    bottomColor: "#5fa59a",
    shoes: "sneakers",
  },
  dockhand: {
    gender: "masculine",
    skin: "#b98a68",
    hair: "short",
    hairColor: "#2a211b",
    top: "sweater",
    topColor: "#4a5560",
    outer: "vest",
    outerColor: "#e58a1f",
    bottom: "trousers",
    bottomColor: "#2e3138",
    shoes: "boots",
    accessory: "beanie",
    accessoryColor: "#27323d",
  },
  teller: {
    gender: "masculine",
    skin: "#d9b08c",
    hair: "short",
    hairColor: "#8a8f94",
    top: "shirt",
    topColor: "#efe7d4",
    outer: "vest",
    outerColor: "#1f3a2c",
    bottom: "trousers",
    bottomColor: "#22262c",
  },
};

/** The clinic's frame (its layout's u/v: structure/furnish-layouts.ts CLINIC_LAYOUT — furnishings.ts frameOf, by
 *  where its door looks) to the world; `a` its "out" (toward its front). */
function clinicAt(u: number, v: number): { x: number; y: number; a: number } | null {
  const b = BUILDINGS.find((q) => q.key === CLINIC_KEY);
  const L = b ? layoutOf(b) : null;
  if (!b || !L) return null;
  const { ox, oz } = L.door;
  const n = Math.abs(oz) >= Math.abs(ox) ? (oz < 0 ? 0 : 2) : ox > 0 ? 1 : 3;
  const f = [
    { o: [b.x0, b.z0], U: [1, 0], V: [0, 1] },
    { o: [b.x1, b.z0], U: [0, 1], V: [-1, 0] },
    { o: [b.x1, b.z1], U: [-1, 0], V: [0, -1] },
    { o: [b.x0, b.z1], U: [0, -1], V: [1, 0] },
  ][n];
  const x = f.o[0] + f.U[0] * u + f.V[0] * v;
  const y = f.o[1] + f.U[1] * u + f.V[1] * v;
  return { x, y, a: Math.atan2(-f.V[1], -f.V[0]) };
}

registerFeature((room: WorldRoom) => {
  const folk: Folk[] = [];
  const make = (id: string, name: string, role: string, look: object, f: Omit<Folk, "npc" | "met" | "placed">) => {
    const npc = new Npc();
    npc.id = id;
    npc.kind = "folk";
    Object.assign(npc, { x: 0, y: 0, z: 0, level: -1, a: ANIM.idle });
    npc.name = name;
    npc.role = role;
    npc.look = JSON.stringify(look);
    npc.mood = "";
    const one: Folk = { npc, met: new Map(), placed: false, ...f };
    folk.push(one);
    return one;
  };
  const say = (n: Npc, line: readonly [string, string], now = Date.now()) => {
    n.say = wire(biOf({ en: line[0], pt: line[1] }));
    n.sayAt = now;
  };

  // the depot's dispatcher, inside her office's hatch (plan 157: the annex's; the hiring spot before it: shared jobs.ts
  // jobPlacesOf) — (plan 156) one at every depot's, God mode's too: made, moved and gone with them
  const dispatchSpot = (key: string) => {
    const k = DEPOTS.find((q) => q.key === key);
    if (!k) return null;
    const [x, y] = depotPoint(k, DEPOT_DESK.x, DEPOT_DESK.z);
    return { x, y, level: 0, a: depotHeading(k, Math.PI / 2) };
  };
  const dispatchHi = (hired: boolean): readonly [string, string] =>
    hired
      ? ["Loads are on the board. Drive safe.", "As cargas estão no quadro. Dirija com cuidado."]
      : ["Drivers wanted! Ask me for work.", "Precisa-se de motoristas! Peça trabalho aqui."];
  const dispatcher = make("folk:dispatcher", "Marta", "Dispatcher\x1fDespachante", LOOKS.dispatcher, {
    job: "transport",
    spot: () => dispatchSpot(TOWN_DEPOT.key),
    hi: dispatchHi,
  });
  const DISPATCH_NAMES = ["Rita", "Paula", "Teresa", "Joana", "Sónia", "Vera", "Lúcia", "Cida"];
  /** God mode's depots' dispatchers, by their depot's key. */
  const dispatchers = new Map<string, Folk>([[TOWN_DEPOT.key, dispatcher]]);
  const syncDispatchers = () => {
    const keys = new Set(DEPOTS.map((k: DepotKit) => k.key));
    for (const [key, f] of dispatchers) {
      if (keys.has(key)) continue;
      dispatchers.delete(key);
      folk.splice(folk.indexOf(f), 1);
      if (f.placed) room.state.npcs.delete(f.npc.id);
    }
    for (const k of DEPOTS) {
      if (dispatchers.has(k.key)) continue;
      const name = DISPATCH_NAMES[dispatchers.size % DISPATCH_NAMES.length];
      const f = make(`folk:dispatcher:${k.key}`, name, "Dispatcher\x1fDespachante", LOOKS.dispatcher, {
        job: "transport",
        spot: () => dispatchSpot(k.key),
        hi: dispatchHi,
      });
      dispatchers.set(k.key, f);
    }
  };
  // the station's desk sergeant, behind the front counter's east half (the hiring spot its lobby side: STATION.desk)
  const sergeant = make("folk:sergeant", "Sgt. Duarte", "Desk sergeant\x1fSargento de plantão", LOOKS.sergeant, {
    job: "police",
    spot: () => {
      const g = spaceGroundOf(STATION.key);
      return g ? { x: STATION.desk.x, y: STATION.desk.z - 1.6, level: g.index, a: Math.PI / 2 } : null;
    },
    hi: (hired) =>
      hired
        ? ["Stay safe out there, officer.", "Cuidado lá fora, policial."]
        : ["Want the badge? Ask here at the desk.", "Quer o distintivo? Peça aqui no balcão."],
  });
  // the clinic's receptionist, at her desk by the door (its chair: sat if it's a seat)
  const receptionist = make("folk:receptionist", "Leonor", "Receptionist\x1fRecepcionista", LOOKS.receptionist, {
    spot: () => {
      const g = spaceGroundOf(CLINIC_KEY);
      const at = clinicAt(15, 4.5);
      return g && at ? { ...at, level: g.index } : null;
    },
    hi: () => ["Welcome to the clinic. Take a seat.", "Bem-vinda à clínica. Sente-se, por favor."],
  });
  // the nurse: her desk mid-room, then a bay at the back (beside its bed), and back
  const nurse = make("folk:nurse", "Clara", "Nurse\x1fEnfermeira", LOOKS.nurse, {
    spot: () => {
      const g = spaceGroundOf(CLINIC_KEY);
      const at = clinicAt(15, 10.5);
      return g && at ? { ...at, level: g.index } : null;
    },
    hi: () => ["Easy now. You're in good hands.", "Calma. Está em boas mãos."],
  });
  const BAYS = [1.6, 8.3, 15.15];
  const rounds = { leg: [] as { x: number; y: number }[], bay: -1, until: 0 };
  // the bank's teller, in his window (F4a: shared grounds.ts STREET "teller") — wherever God mode put it
  make("folk:teller", "Sr. Abreu", "Bank teller\x1fCaixa do banco", LOOKS.teller, {
    spot: () => {
      const t = STREET.find((s) => s.kind === "teller");
      if (!t) return null;
      // (a step in from the counter: the window's middle, facing out over it)
      const c = Math.cos(t.ry);
      const s = Math.sin(t.ry);
      const lz = -0.15;
      return { x: t.x + s * lz, y: t.z + c * lz, level: 0, a: Math.atan2(c, s) };
    },
    hi: () => ["Next, please! Deposits and withdrawals here.", "Próximo! Depósitos e saques aqui."],
  });

  // (plan 168 phase 3, F1a) a dock hand at every dock with a bay, by its pallets, by day (shared DOCK_HAND_HOURS):
  // his arms up while he's at work on a truck in his bay (transport.ts handAt)
  const HAND_NAMES = [
    "Zé",
    "Tonho",
    "Beto",
    "Chico",
    "Nando",
    "Duda",
    "Juca",
    "Tião",
    "Leco",
    "Miro",
    "Guto",
    "Dinho",
    "Caco",
  ];
  const hands = new Map<string, Folk>();
  DOCKS.forEach((d, i) => {
    const f = make(
      `folk:dockhand:${d.building}`,
      HAND_NAMES[i % HAND_NAMES.length],
      "Dock hand\x1fAjudante de doca",
      LOOKS.dockhand,
      {
        job: "transport",
        spot: () => {
          if (!dockHandIn(room.state.hour)) return null;
          const b = BUILDINGS.find((q) => q.key === d.building);
          const bay = b ? bayFor(b) : null;
          if (!b || !bay) return null;
          // (between the bay and his pallets, a step nearer the wall, facing the bay's mouth)
          const st = yardOf(b, bay).stack;
          const f = inBayFrame(bay, st.x, st.z);
          const at = bayPoint(bay, Math.max(1.4, f.along - 1.6), f.across * 0.62);
          return { x: at.x, y: at.z, level: 0, a: bay.a };
        },
        hi: (hired) =>
          hired
            ? [
                "Back it in straight and I'll load you. Or take the forklift.",
                "Encoste reto que eu carrego. Ou pegue a empilhadeira.",
              ]
            : ["Mind the bay: trucks back in here.", "Cuidado com a vaga: caminhão entra de ré aqui."],
      },
    );
    f.shift = true;
    hands.set(d.building, f);
  });
  const handsTick = () => {
    const at = new Set(room.transport?.handAt() ?? []);
    for (const [key, f] of hands) {
      if (!f.placed) continue;
      const on = at.has(key);
      if (on === (f.npc.act === "wave")) continue;
      f.npc.act = on ? "wave" : "";
      f.npc.actAt = on ? Date.now() : 0;
    }
  };

  /** One at their spot: stood facing as it says, or sat in the chair under it (the receptionist's, the nurse's). */
  const pose = (f: Folk, at: { x: number; y: number; level: number; a: number }) => {
    const n = f.npc;
    n.level = at.level;
    n.x = at.x;
    n.y = at.y;
    n.a = ANIM.idle;
    n.yaw = faceByte(Math.cos(at.a), Math.sin(at.a));
    const g = room.gridFor(0, at.level);
    const seat = f === receptionist || f === nurse ? g.seatAt(at.x, at.y) : null;
    if (!seat) return;
    const s = g.seatSpot(at.x, at.y);
    n.x = s.x;
    n.y = s.y;
    n.a = ANIM.sit;
    n.yaw = seat.front ? seatByte(seat) : seatFacing(seat.rot);
  };
  /** Each where they belong once their floor's known (a town storey's index comes with the world) — again if it moved
   *  (the nurse on her rounds left be). */
  const place = () => {
    syncDispatchers();
    for (const f of folk) {
      const at = f.spot();
      // (plan 168: off shift — a dock hand at night — gone home)
      if (!at && f.shift && f.placed) {
        room.state.npcs.delete(f.npc.id);
        f.placed = false;
        f.npc.act = "";
      }
      // (plan 156: moved with their place — a depot God mode moved)
      const there = f.npc.level === at?.level && Math.hypot(f.npc.x - at.x, f.npc.y - at.y) < 1.5;
      if (!at || (f.placed && (f === nurse || there))) continue;
      pose(f, at);
      if (!f.placed) room.state.npcs.set(f.npc.id, f.npc);
      f.placed = true;
    }
  };

  /** The nurse's rounds: sat at her desk a while, up to a bay (round the screens: by the room's middle), back. */
  const nurseTick = (dt: number, now: number) => {
    if (!nurse.placed) return;
    const n = nurse.npc;
    if (rounds.leg.length) {
      const t = rounds.leg[0];
      const d = Math.hypot(t.x - n.x, t.y - n.y);
      const step = NURSE_V * dt;
      n.a = ANIM.walk;
      if (d <= step) {
        n.x = t.x;
        n.y = t.y;
        rounds.leg.shift();
        if (!rounds.leg.length) {
          rounds.until = now + NURSE_STAY_MS[rounds.bay < 0 ? 0 : 1];
          const desk = rounds.bay < 0 ? nurse.spot() : null;
          if (desk) pose(nurse, desk);
          else if (rounds.bay >= 0) {
            n.a = ANIM.idle;
            // (at the bay: facing its bed, in)
            const at = clinicAt(BAYS[rounds.bay], 16.3);
            if (at) n.yaw = faceByte(-Math.cos(at.a), -Math.sin(at.a));
          }
        }
        return;
      }
      n.x += ((t.x - n.x) / d) * step;
      n.y += ((t.y - n.y) / d) * step;
      n.yaw = faceByte((t.x - n.x) / d, (t.y - n.y) / d, n.yaw);
      return;
    }
    if (!rounds.until) rounds.until = now + NURSE_STAY_MS[0];
    if (now < rounds.until) return;
    const desk = clinicAt(15, 10.5);
    if (!desk) return;
    // (before the bays first — the screens between them stand out from the back wall — then in to the bed)
    if (rounds.bay < 0) {
      rounds.bay = Math.floor(Math.random() * BAYS.length);
      const before = clinicAt(BAYS[rounds.bay], 13.6);
      const bay = clinicAt(BAYS[rounds.bay], 16.3);
      if (!bay || !before) return;
      rounds.leg = [before, bay];
    } else {
      const before = clinicAt(BAYS[rounds.bay], 13.6);
      rounds.bay = -1;
      rounds.leg = [...(before ? [before] : []), { x: desk.x, y: desk.y }];
    }
  };

  const hiredIn = (p: Player, job: JobId) => !!room.jobs?.of(p.uid).some((j) => j.job === job && j.hired);
  const greet = (now: number) => {
    for (const f of folk) {
      if (!f.placed) continue;
      const n = f.npc;
      for (const p of room.state.players.values()) {
        if (p.level !== n.level || Math.hypot(p.x - n.x, p.y - n.y) > GREET_R) continue;
        if (now - (f.met.get(p.uid) ?? 0) < GREET_AGAIN_MS) continue;
        f.met.set(p.uid, now);
        if (now - n.sayAt < 4000) continue;
        say(n, f.hi(!!f.job && hiredIn(p, f.job)), now);
      }
    }
  };

  // hired at the desk: its person says so (the builder's foreman, the crime's contact and the HQ say their own)
  const hiredLines: Partial<Record<JobId, readonly [string, string]>> = {
    transport: ["Welcome aboard! Your first load's on the board.", "Bem-vindo! Sua primeira carga está no quadro."],
    police: ["Here's your badge. Don't lose it.", "Aqui está seu distintivo. Não perca."],
  };
  if (room.jobs)
    room.jobs.hired = (who, job) => {
      // (plan 156: the dispatcher at the depot they were hired at — the nearest)
      const near = [...dispatchers.values()]
        .filter((q) => q.placed && q.npc.level === who.level)
        .sort((a, b) => Math.hypot(a.npc.x - who.x, a.npc.y - who.y) - Math.hypot(b.npc.x - who.x, b.npc.y - who.y))[0];
      const f = job === "transport" ? (near ?? dispatcher) : job === "police" ? sergeant : null;
      const line = hiredLines[job];
      if (f?.placed && line && isJob(job)) say(f.npc, line);
    };

  let placeAt = 0;
  let greetAt = 0;
  return {
    ready() {
      place();
    },
    tick(dt, now) {
      nurseTick(dt, now);
      if (now - placeAt > 2000) {
        placeAt = now;
        place();
      }
      if (now - greetAt > 700) {
        greetAt = now;
        greet(now);
        handsTick();
      }
    },
    // (woken at the clinic — inside its door: WorldRoom.clinicSpot — the receptionist sees them out)
    levelChange(_client, p, _from, to) {
      const g = spaceGroundOf(CLINIC_KEY);
      if (!g || to !== g.index || !receptionist.placed || Date.now() - (room.wokeAt.get(p.uid) ?? 0) > 3000) return;
      receptionist.met.set(p.uid, Date.now());
      say(receptionist.npc, [
        "You're awake! The door's right behind you. Mind the step.",
        "Acordou! A porta está logo atrás de você. Cuidado com o degrau.",
      ]);
    },
    leave(_client, p) {
      for (const f of folk) f.met.delete(p.uid);
      room.wokeAt.delete(p.uid);
    },
    dispose() {
      for (const f of folk) if (f.placed) room.state.npcs.delete(f.npc.id);
    },
  };
});
