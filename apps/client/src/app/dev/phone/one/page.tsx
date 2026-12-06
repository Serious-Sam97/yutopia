"use client";

import { DEFAULT_PHONE } from "@yutopia/shared/phone";
import { notFound } from "next/navigation";
import { Component, type ComponentType, type ReactNode, useEffect, useState } from "react";
import { WorldCtx } from "@/components/hud/ctx";
import type { WorldController } from "@/world/controller";
import { hud } from "@/world/store";
import { CONTACTS, ME, MSGS, NOW, PHOTOS, RECENTS, SHOTS, THREADS } from "../fixtures";

// One screen of the phone's dev sheet (docs/plan/173-the-phone.md phase 0), no world joined:
//   /dev/phone/one?s=thread&theme=light&text=large
// The real phone (world/phone) runs over a stand-in for the world controller and the API
// (../fixtures.ts), so its screens, keys and back work as in the game. The sheet (/dev/phone)
// frames many of these; this page tells it where the phone is (postMessage).

type Any = Record<string, unknown>;

// anything the screens ask of the world that isn't set below: a harmless stand-in
function stand(): unknown {
  const f = () => stand();
  return new Proxy(f, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "then" ? undefined : stand()),
    apply: () => stand(),
  });
}

function fakeWorld(): Any {
  const base: Any = {
    session: { user: { id: ME.uid, name: ME.name }, avatar: {}, world: { name: "Yutopia Demo" } },
    me: { x: 0, y: 0 },
    level: "0",
    room: null,
    map: null,
    tp: { mouseLook: { setLook() {}, resumeLook() {} }, pan: () => 0 },
    phone: null,
    onFrame: () => () => {},
    send: (type: string, msg: unknown) => console.info("[dev/phone] send", type, msg),
    personByUid: () => null,
    gpsWhere: () => ({ x: 0, z: 0, h: 0, level: "0" }),
    walker: null, // (no walk keys here: every letter types)
    viewCanvas: () => null,
    photoZoom() {},
    photoTurn() {},
    photoTilt() {},
    flashPerson() {},
    togglePhone() {},
    worldHour: () => 13 + 52 / 60, // (the town's 13:52, as the mocks)
  };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : stand()) });
}

class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: "" };
  static getDerivedStateFromError(e: unknown) {
    return { err: String(e) };
  }
  render() {
    return this.state.err ? <pre style={{ color: "#f88", padding: 12 }}>{this.state.err}</pre> : this.props.children;
  }
}

export default function PhoneOne() {
  if (process.env.NODE_ENV === "production") notFound();
  const [view, setView] = useState<{ Layer: ComponentType; world: Any } | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const shot = SHOTS.find((x) => x.id === (q.get("s") ?? "home")) ?? SHOTS[1];
    let off: (() => void) | null = null;
    (async () => {
      const [{ Phone, phone }, { PhoneLayer }, { phoneApi }, { navItems, navRects }, { navPlace }] = await Promise.all([
        import("@/world/phone"),
        import("@/components/hud/phone/PhoneLayer"),
        import("@/world/phone/data"),
        import("@/components/hud/phone/ui"),
        import("@/world/phone/nav"),
      ]);
      // (plan 173 phase 2) the reach check: from where the focus starts, every control by the arrows alone — the
      // ones never reached, named (e2e/phone-reach.spec.ts)
      (window as unknown as Any).__reach = () => {
        const root = document.querySelector<HTMLElement>("[data-screen]");
        if (!root) return { items: 0, missed: [] };
        const items = navItems(root);
        const rects = navRects(items);
        const seen = new Set<number>([Math.min(phone.get().sel, items.length - 1)]);
        const todo = [...seen];
        while (todo.length) {
          const at = todo.pop() as number;
          for (const d of ["up", "down", "left", "right"] as const) {
            const to = navPlace(rects, at, d);
            if (!seen.has(to)) {
              seen.add(to);
              todo.push(to);
            }
          }
        }
        const missed = items
          .filter((_, i) => !seen.has(i))
          .map(
            (x) =>
              `${x.tagName.toLowerCase()} ${x.getAttribute("aria-label") ?? x.textContent?.trim().slice(0, 30) ?? ""}`,
          );
        return { items: items.length, missed };
      };
      // the API, answered from the fixtures
      const api = phoneApi as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      const settings = {
        ...DEFAULT_PHONE,
        theme: q.get("theme") === "light" ? "light" : "dark",
        textSize: q.get("text") ?? "normal",
        favourites: [2, 3],
        // (plan 173) a kept notice: Reminders shows it with the threads
        notices: [
          {
            k: "car",
            t: "YT-4417",
            b: "Your car YT-4417: its alarm — someone tried a door",
            at: NOW - 6 * 60_000,
            seen: false,
          },
        ],
      };
      const answers: Record<string, (...a: unknown[]) => unknown> = {
        me: () => ({ settings }),
        contacts: () => CONTACTS,
        threads: () => THREADS,
        messages: (t) => ({ messages: MSGS[Number(t)] ?? [], more: Number(t) === 101 }),
        photos: () => PHOTOS,
        calls: () =>
          RECENTS.map((r) => ({
            message: { ...(MSGS[101]?.[5] ?? {}), id: r.id, at: r.at, call: r.call, kind: "call" },
            peers: r.peers,
          })),
        lookup: () => ({ person: CONTACTS[1], added: true }),
      };
      for (const k of Object.keys(api)) api[k] = async (...a) => (answers[k] ? answers[k](...a) : {});

      hud.set({
        me: {
          sid: "me",
          uid: ME.uid,
          name: ME.name,
          avatar: ME.avatar,
          area: "lobby",
          areaName: "Lobby",
          status: "online",
          mic: false,
          cam: false,
          screen: false,
          speaking: false,
          bot: false,
          muted: false,
          hearing: false,
          x: 0,
          y: 0,
        },
        worldName: "Yutopia Demo",
        heardBy: [2],
        money: { cash: 120, bank: 2450, seq: 1 } as never,
        jobs: [{ job: "transport", xp: 340, hired: true, onDuty: true }] as never,
      });

      // (plan 173 phase 8) ?jobs=all: hired at all five (the job apps on Home), each board with a little on it
      if (q.get("jobs") === "all") {
        const stop = (name: string, x: number) => ({ name, x, z: 40 });
        hud.set({
          jobs: [
            { job: "transport", xp: 2600, hired: true, onDuty: true },
            { job: "police", xp: 900, hired: true, onDuty: true },
            { job: "criminal", xp: 700, hired: true, onDuty: false },
            { job: "builder", xp: 300, hired: true, onDuty: true },
            { job: "detective", xp: 120, hired: true, onDuty: true },
          ] as never,
          transport: {
            duty: true,
            rank: 4,
            kinds: ["food", "parcels", "cargo"],
            run: null,
            board: [
              {
                id: "l1",
                kind: "parcels",
                from: stop("Post office", 0),
                to: [stop("Lakeside 4", 80)],
                cargo: null,
                n: 3,
                pay: 64,
                xp: 30,
                time: 9 * 60_000,
                dist: 820,
                who: "",
                player: false,
                needs: null,
                left: 4 * 60_000,
                fits: null,
                mine: false,
              },
              {
                id: "l2",
                kind: "cargo",
                from: stop("Depot", 0),
                to: [stop("Builders' Row", 90)],
                cargo: null,
                n: 1,
                pay: 210,
                xp: 80,
                time: 14 * 60_000,
                dist: 2400,
                who: "Bia Demo",
                player: true,
                needs: null,
                left: 9 * 60_000,
                fits: null,
                mine: false,
              },
            ],
          } as never,
          lawBoard: {
            officers: 2,
            npcOfficers: 1,
            calls: [
              {
                id: "c1",
                kind: "theft",
                uid: 9,
                name: "Rui",
                stars: 2,
                x: 10,
                y: 10,
                level: 0,
                where: "by the Café\x1fperto do Café",
                at: NOW - 90_000,
                by: "Ana\x1fAna",
                priority: 2,
                state: "open",
              },
            ],
            wanted: [{ uid: 9, name: "Rui", stars: 2, x: 10, y: 10, r: 60, seen: false, cuffed: false }],
            plates: [{ id: "p1", plate: "YT-2210", kind: "hatch", x: 0, y: 0, at: NOW - 600_000, seen: 0 }],
            records: [],
            evidence: [],
          } as never,
          crime: { hot: 340, order: null } as never,
          crimeBoard: {
            ordersAt: 2,
            orders: [
              {
                id: "o1",
                obj: "car1",
                kind: "hatch",
                colour: 2,
                where: "",
                x: 0,
                y: 0,
                pay: 900,
                mine: false,
                until: 0,
              },
            ],
            tips: { till: "Café" },
          } as never,
          crimeTexts: [],
          builderBoard: {
            rank: 1,
            contracts: [
              {
                id: "b1",
                kind: "build",
                title: ["A town house", "Uma casa"],
                lotName: "Builders' Row 3",
                pay: 1200,
                done: 14,
                of: 60,
                x: 0,
                y: 0,
                need: 40,
                pile: 12,
              },
            ],
          } as never,
        });
      }
      const world = fakeWorld();
      // (plan 173) ?atm=1: stood at a cash machine (the Bank's moves are the ATM's)
      if (q.get("atm")) Object.assign(world, { G: { STREET: [{ key: "atm", kind: "atm", x: 0, z: 0 }] }, level: 0 });
      const ph = new Phone(world as unknown as WorldController);
      world.phone = ph;
      // (plan 173) the phone's keys and moves, for a check to drive (no world here to hand them on)
      (window as unknown as Any).__ph = ph;
      (window as unknown as Any).__hud = hud;
      (window as unknown as Any).__phone = phone;
      await new Promise((r) => setTimeout(r, 0)); // its own loads (answered above) first
      phone.set({
        me: ME,
        settings: settings as never,
        settingsLoaded: true,
        contacts: CONTACTS,
        contactsAt: Date.now() + 1e9,
        threads: THREADS,
        threadsLoaded: true,
        msgs: MSGS,
        photos: PHOTOS,
        photosLoaded: true,
        recents: RECENTS,
        booted: true,
        open: !shot.closed,
        stack: shot.stack ?? [{ app: "home" }],
        sel: 0,
        call: shot.call ?? null,
        viewing: null,
        peek:
          shot.closed === "peek"
            ? {
                key: 1,
                kind: "text",
                title: "Bia Demo",
                body: "Liga-me quando puderes",
                avatar: "{}",
                thread: 101,
                at: NOW,
              }
            : null,
      });
      if (shot.camera) ph.camera.open(shot.camera);
      setView({ Layer: PhoneLayer, world });

      // tell the sheet where the phone is, once it's drawn and has settled
      const tell = () => {
        const el =
          document.querySelector("[data-phone-open]") ??
          document.querySelector("[data-phone-peek]") ??
          document.querySelector("[data-call-pill]");
        const r = shot.camera || !el ? null : el.getBoundingClientRect();
        parent.postMessage(
          { devPhone: shot.id, rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null, theme: q.get("theme") },
          "*",
        );
      };
      // (again a little later: a frame among many loads slowly)
      const ts = [400, 1200, 3000].map((ms) => setTimeout(tell, ms));
      off = () => {
        for (const t of ts) clearTimeout(t);
        ph.destroy();
      };
    })().catch((e) => setErr(String(e?.stack ?? e)));
    return () => off?.();
  }, []);

  if (err) return <pre style={{ color: "#f88", padding: 12 }}>{err}</pre>;
  if (!view) return null;
  const { Layer, world } = view;
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        background: "radial-gradient(120% 90% at 30% 20%, #4a5a6e, #1d232c 70%)",
        overflow: "hidden",
      }}
      data-dev-phone
    >
      {/* (still: nothing moves, so the sheet's shots match — ?anim=1 lets it move) */}
      {!/[?&]anim=1/.test(location.search) && (
        <style>
          {
            "[data-dev-phone] *, [data-dev-phone] *::before, [data-dev-phone] *::after { animation: none !important; transition: none !important; }"
          }
        </style>
      )}
      <Guard>
        <WorldCtx.Provider value={world as unknown as WorldController}>
          <Layer />
        </WorldCtx.Provider>
      </Guard>
    </main>
  );
}
