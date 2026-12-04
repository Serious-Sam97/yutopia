"use client";

import { DEFAULT_AVATAR, drinkAs, isDrink } from "@yutopia/shared";
import { notFound } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BENCH_SEAT, type Ctx, clipList, type Frame, limp, POP_RATE, pops, RATE, tabulate } from "./clips";

// Dev-only: the animation bench (docs/plan/58-the-animation.md, phase 2). Any animation by name,
// scrubbed, slowed, looped and onion-skinned; before and after side by side; on a ground grid,
// with each foot's time on the ground and its slide there shown, and pops flagged.
//   /dev/anim?clip=jog&live=1&compare=1&onion=3&speed=0.25&view=side&t=0.4&tension=0&play=0
// Keys: Space play · ← → a frame · [ ] slower / faster · O onion · C compare · L live / raw ·
// 1–5 the view (side, front, back, ¾, above) · S the sway
// (&sway=1, docs/plan/61: a satchel and a ponytail — or what the query wears — swung on Jolt on the
// left, today's springs on the right)

const LOOK = {
  ...DEFAULT_AVATAR,
  skin: "#c68a5e",
  hair: "bob",
  hairColor: "#3b2a20",
  top: "tee",
  topColor: "#e8703a",
  bottom: "jeans",
  bottomColor: "#2f3f6a",
  shoesColor: "#2fb3a0",
  gender: "masculine" as const,
};
/** the sway's (docs/plan/61): what swings on Jolt, worn */
const SWAY_LOOK = { extra: "satchel", extraColor: "#7a4a2a", hair: "ponytail" };
const VIEWS = ["side", "front", "back", "three-quarter", "above"] as const;
type View = (typeof VIEWS)[number];
const SPEEDS = [0.05, 0.1, 0.25, 0.5, 1];
/** a foot on the ground sliding faster than this (m/s) is flagged */
const SLIDE_LIMIT = 0.1;
const GHOST_GAP = 1 / 20;

interface Feet {
  /** per frame, per foot (L, R): on the ground, and its slide there (m/s) */
  down: [boolean, boolean][];
  slide: [number, number][];
  /** where each foot was while down, for its trail on the ground */
  trail: number[];
  /** the deepest a foot went into the floor (m) */
  sunk: number;
}

export default function AnimPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => setQ(new URLSearchParams(window.location.search)), []);
  return q ? <Bench q={q} /> : null;
}

// (the look from the query: &top=tank&bottom=skirt&hair=long…)
const lookOf = (q: URLSearchParams) => {
  const a: Record<string, string> = { ...LOOK, ...(q.get("sway") === "1" ? SWAY_LOOK : {}) };
  for (const k of Object.keys(DEFAULT_AVATAR)) {
    const v = q.get(k);
    if (v) a[k] = v.startsWith("%23") || /^[0-9a-f]{6}$/i.test(v) ? `#${v.replace("%23", "")}` : v;
  }
  return a as unknown as typeof LOOK;
};

function Bench({ q }: { q: URLSearchParams }) {
  const clips = useMemo(clipList, []);
  const look = useMemo(() => lookOf(q), [q]);
  const [clipName, setClipName] = useState(q.get("clip") ?? "jog");
  const clip = clips.find((c) => c.name === clipName) ?? clips[0];
  const [live, setLive] = useState(q.get("live") === "1" || (!clip.raw && !!clip.live));
  const [compare, setCompare] = useState(q.get("compare") !== "0");
  const [onion, setOnion] = useState(Number(q.get("onion") ?? 0));
  const [speed, setSpeed] = useState(Number(q.get("speed") ?? 1));
  const [playing, setPlaying] = useState(q.get("play") !== "0" && q.get("t") === null);
  const [view, setView] = useState<View>((q.get("view") as View) ?? "side");
  const [tension, setTension] = useState(Number(q.get("tension") ?? 0));
  const [trail, setTrail] = useState(q.get("trail") !== "0");
  const [t, setT] = useState(Number(q.get("t") ?? 0));
  const [report, setReport] = useState<{ pops: { t: number; what: string }[]; feet: Feet | null; len: number }>({
    pops: [],
    feet: null,
    len: clip.len,
  });
  const live_ = live && !!clip.live ? true : !clip.raw;
  // (61: the sway on — made with the page)
  const swayOn = q.get("sway") === "1";
  // (plan 135 phase 0: the tee's cloth live on Jolt — &cloth=1)
  const clothOn = q.get("cloth") === "1";

  const host = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLCanvasElement>(null);
  // what the render loop reads (set from the state, never through React in the loop)
  const st = useRef({ t, playing, speed, onion, compare, view, trail, clip, live: live_, tension });
  st.current = { ...st.current, playing, speed, onion, compare, view, trail, clip, live: live_, tension };
  const seek = useRef<number | null>(null);
  const bench = useRef<{
    x: Ctx | null;
    after: Frame[] | null;
    before: Frame[] | null;
    feet: Feet | null;
    key: string;
    redo: () => void;
  }>({ x: null, after: null, before: null, feet: null, key: "", redo: () => {} });

  // ── the scene: once
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let stop = false;
    let cleanup = () => {};
    (async () => {
      const T = await import("three");
      const C = await import("@/world/chars");
      const H = await C.loadHero();
      // (plan 137: the captured clips' pack)
      const MC = await import("./mocap");
      await MC.readyMocap();
      if (stop) return;
      const W = el.clientWidth;
      const Hh = el.clientHeight;
      // (plan 132 F5: `aa=0` draws as the game's frame does — no multisampling; `a2c=1` cuts hair by multisampled
      // coverage instead of the soft-edge pass — hair-only MSAA's look)
      const qs = new URLSearchParams(window.location.search);
      const renderer = new T.WebGLRenderer({ antialias: qs.get("aa") !== "0", preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(W, Hh);
      renderer.setClearColor("#e9e2d2");
      renderer.shadowMap.enabled = true;
      el.appendChild(renderer.domElement);
      C.inkResolution(W, Hh);
      const scene = new T.Scene();
      const sun = new T.DirectionalLight("#ffffff", 2);
      sun.position.set(-3, 6, 4);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
      scene.add(sun, sun.target);
      const floor = new T.Mesh(
        new T.PlaneGeometry(400, 400),
        new T.ShadowMaterial({ color: "#3a4a78", opacity: 0.22 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);
      // the ground grid: every half metre, every metre darker
      const grid = new T.GridHelper(200, 400, "#9c917c", "#cfc5b0");
      grid.position.y = 0.001;
      scene.add(grid);
      const cam = new T.PerspectiveCamera(24, W / Hh, 0.05, 300);
      // (plan 66: a clip's water, its surface see-through so the waterline on the body reads)
      const water = new T.Mesh(
        new T.PlaneGeometry(60, 60),
        new T.MeshLambertMaterial({
          color: "#3d86ad",
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      water.rotation.x = -Math.PI / 2;
      water.renderOrder = 2;
      water.visible = false;
      scene.add(water);

      // (&look=life, plan 73 4.6: the life look's people — their legs fitted to the rig's — under a sky's
      // light as well as the sun, so their lit sides read)
      if (q.get("look") === "life") {
        const { yuLit } = await import("@/world/look/yulit");
        const { setLifeTone } = await import("@/world/look/life-tone");
        C.setLifeHost({ renderer, lit: (m, base) => yuLit(m, { base }) });
        setLifeTone(renderer);
        scene.add(new T.HemisphereLight("#dfe8f5", "#8a7563", 1.4));
      }
      const f = new C.CharFactory();
      const after = new C.PersonModel(f, look, 0);
      // (61: the sway's own world — the land, the clip's things — and the driver on her)
      let sway: InstanceType<typeof import("@/world/sway/sway").Sway> | null = null;
      let swayWorld: import("@yutopia/shared/physics").PhysicsWorld | null = null;
      // (the sway's world as the clip's: its ground — a ledge, a drop — its things and solids)
      const swayGround = (clip: (typeof clips)[number]) => {
        const w = swayWorld;
        if (!w) return;
        const n = 161;
        const h = new Float32Array(n * n);
        const G = clip.ground;
        if (G) for (let i = 0; i < n * n; i++) h[i] = G(-40 + (i % n) * 0.5, -40 + Math.floor(i / n) * 0.5);
        w.setLand("land", { x0: -40, z0: -40, n, step: 0.5, h });
        w.remove("props");
        const solids = [...(clip.props ?? []), ...(clip.rag?.solids ?? [])];
        if (solids.length) w.setStatic("props", solids);
        w.settle();
      };
      if (swayOn)
        void (async () => {
          const [P, S] = await Promise.all([import("@yutopia/shared/physics"), import("@/world/sway/sway")]);
          const w = await P.PhysicsWorld.create(P.loadJolt, P.sizesFor({ statics: 8, things: 64 }));
          if (stop) return w.destroy();
          swayWorld = w;
          swayGround(st.current.clip);
          sway = new S.Sway(w, after);
        })();
      let lastT = -1;
      let cloth: import("@/world/look/cloth-live").LiveCloth | null = null;
      // (the test: the clip played from its start to `to` at `rate`, the cloth stepping all the way — as in the game,
      // not jumped to a frame)
      let clothDrive: { to: number; rate: number; done: boolean } | null = null;
      let clothStarting = false;
      const startCloth = () => {
        if (!clothOn || cloth || clothStarting) return;
        let src: import("three").SkinnedMesh | null = null;
        after.root.traverse((o) => {
          // (&cpart=bottom: the skirt's — plan 135, every garment that hangs)
          if (q.get("cpart") === "bottom") {
            if ((o as import("three").SkinnedMesh).isSkinnedMesh && /wear-bottom-[a-z]+$/.test(o.name))
              src = o as import("three").SkinnedMesh;
            return;
          }
          // (the outermost: a coat over a top)
          if (
            (o as import("three").SkinnedMesh).isSkinnedMesh &&
            /wear-(top|outer)-[a-z]+$/.test(o.name) &&
            !(src && /wear-outer-/.test((src as { name: string }).name))
          )
            src = o as import("three").SkinnedMesh;
        });
        if (!src) return;
        clothStarting = true;
        const who = String(look.gender) === "feminine" ? "woman" : "man";
        void (async () => {
          const [P, L] = await Promise.all([import("@yutopia/shared/physics"), import("@/world/look/cloth-live")]);
          const J = await P.loadJolt();
          // (the test's knobs from the address: &cswing= &cfloor= &citer= &cedge= &cback=)
          for (const k of [
            "swing",
            "floor",
            "iter",
            "edge",
            "back",
            "sleeve",
            "sfloor",
            "limb",
            "proxy",
            "filed",
            "flip",
            "pad",
            "caps",
            "shear",
            "bend",
            "dihedral",
            "damp",
            "mass",
            "dsm",
            "nsm",
            "dlo",
            "dhi",
            "disp",
            "dnorm",
            "shared",
            "smode",
          ] as const) {
            const v = q.get(`c${k}`);
            if (v !== null) {
              L.LiveCloth.tune[k] = Number(v);
              L.LiveCloth.set.add(k);
            }
          }
          let bodyMesh: import("three").SkinnedMesh | null = null;
          after.root.traverse((o) => {
            if ((o as import("three").SkinnedMesh).isSkinnedMesh && /-body$/.test(o.name))
              bodyMesh = o as import("three").SkinnedMesh;
          });
          cloth = await L.LiveCloth.make(
            J,
            src as unknown as import("three").SkinnedMesh,
            `/life/wear-${who}-bs/${(src as unknown as { name: string }).name.replace(/^.*wear-/, "")}.cloth.json`,
            bodyMesh,
            L.LiveCloth.tune.shared >= 0 ? { jolt: L.LiveCloth.system(J, 256), at: L.LiveCloth.tune.shared } : null,
          );
        })();
      };
      const before = new C.PersonModel(f, { ...look, topColor: "#8a8f9c" }, 0);
      scene.add(after.root, before.root);
      // the onion: ghosts of the moments before, fading
      const ghostMats: InstanceType<typeof T.MeshBasicMaterial>[] = [];
      const hidden = new T.MeshBasicMaterial({ visible: false });
      const ghosts = Array.from({ length: 6 }, (_, i) => {
        const g = new C.PersonModel(f, look, 1);
        const m = new T.MeshBasicMaterial({
          color: "#4a5bd6",
          transparent: true,
          opacity: 0.26 * (1 - i / 7),
          depthWrite: false,
        });
        ghostMats.push(m);
        g.setMaterials(m, hidden);
        scene.add(g.root);
        return g;
      });
      // the feet's trail on the ground: where each foot was while down
      const trailGeo = new T.BufferGeometry();
      const trailPts = new T.Points(trailGeo, new T.PointsMaterial({ color: "#2b7a4b", size: 0.025 }));
      scene.add(trailPts);
      const v = new T.Vector3();

      const place = (m: InstanceType<typeof C.PersonModel>, fr: Frame, dx: number, dz = 0) => {
        m.root.position.set(fr.root.x + dx, fr.root.y, fr.root.z + dz);
        m.root.rotation.y = fr.root.yaw;
        // (plan 137: a captured clip's legs solved to its feet on this body)
        const pose = fr.feet ? (MC?.fitOn(m, fr.pose, fr.lift, fr.feet, fr.down, fr.tilt) ?? fr.pose) : fr.pose;
        m.setPose(pose, fr.lift, fr.reach);
        m.handsTo(fr.hands ?? null);
        // (plan 137 phase 13: a face's every shape, where the frame has one)
        if (fr.face) m.setExpression(fr.face);
        else m.setFace(fr.blink, 0);
        m.setEyes(fr.eyes[0], fr.eyes[1]);
      };
      // the feet: posed frame by frame, each ankle read where it is
      // (4f: a clip's own ground — a ramp, stairs — drawn as a heightfield over the floor)
      let land: InstanceType<typeof T.Mesh> | null = null;
      const showGround = (G?: (x: number, z: number) => number) => {
        if (land) {
          scene.remove(land);
          land.geometry.dispose();
          land = null;
        }
        if (!G) return;
        const geo = new T.PlaneGeometry(6, 16, 60, 800);
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, 0, 6);
        const at = geo.getAttribute("position");
        for (let i = 0; i < at.count; i++) at.setY(i, G(at.getX(i), at.getZ(i)) + 0.002);
        geo.computeVertexNormals();
        land = new T.Mesh(geo, new T.MeshLambertMaterial({ color: "#d8cdb6" }));
        land.receiveShadow = true;
        scene.add(land);
      };
      // (plan 78 phase 5) what the clip's hands hold, drawn as the game draws it (chars/props.ts, person3d's
      // props/toolFrame/torchFrame): a drink or the phone in the right hand, the torch in the left, a pad
      // between the two — so a grip's judged against its thing, not by the hand alone
      let heldNow: { key: string; root: InstanceType<typeof T.Object3D>; drink: string; dispose: () => void } | null =
        null;
      const heldOf = (clip: (typeof clips)[number], t: number) => {
        const mi = clip.motion?.(t);
        if (mi?.held && isDrink(mi.held.kind)) return drinkAs(mi.held.kind);
        // (texting: in both hands — plan 78 phase 5)
        if (mi?.phone) return mi.phone.state === "text" ? "phone2" : mi.phone.state === "photo" ? "photo2" : "phone";
        if (mi?.busy === "gamepad" || mi?.busy === "slotcar") return "pad";
        if (clip.live?.(t).torch) return "torch";
        return "";
      };
      // (&oldgrip=1: as before plan 78 phase 5 — the mitten's places, the hands not closed on it: to compare)
      const oldGrip = q.get("oldgrip") === "1";
      const handOf = (S: "L" | "R") => (oldGrip ? null : after.handFrame(S));
      const heldMat = (c: string) => new T.MeshLambertMaterial({ color: c });
      const showHeld = (clip: (typeof clips)[number], t: number, fr: Frame) => {
        const key = heldOf(clip, t);
        if ((heldNow?.key ?? "") !== key) {
          heldNow?.root.removeFromParent();
          heldNow?.dispose();
          heldNow = null;
          after.hold("L", null);
          after.hold("R", null);
          after.holdTwo(null);
          const hand = after.bone(key === "torch" ? "wristL" : "wristR");
          if (key === "pad") {
            // (plan 78 phase 5: a pad as one's held — its handles in the fists; &oldgrip=1 the box before)
            const pad = oldGrip
              ? (() => {
                  const m = new T.Mesh(new T.BoxGeometry(0.15, 0.03, 0.07), heldMat("#2b2a28"));
                  return { root: m, dispose: () => m.geometry.dispose() };
                })()
              : C.buildPad(heldMat);
            after.root.add(pad.root);
            heldNow = { key, root: pad.root, drink: "", dispose: pad.dispose };
            if (!oldGrip) after.holdTwo("pad");
          } else if ((key === "phone2" || key === "photo2") && !oldGrip) {
            // (in both hands: where the model's two-handed hold puts it, in her root's space)
            const b = C.buildProp("phone", "#5a4632", heldMat);
            after.root.add(b.root);
            heldNow = { key, root: b.root, drink: "", dispose: () => b.dispose() };
            after.holdTwo(key === "photo2" ? "photo" : "phone");
          } else if (key && hand) {
            const kind = (key === "phone2" || key === "photo2" ? "phone" : key) as
              | "mug"
              | "cup"
              | "soda"
              | "phone"
              | "torch";
            const b = C.buildProp(
              kind,
              kind === "phone" ? "#5a4632" : kind === "torch" ? "#2b2e33" : "#c4402b",
              heldMat,
            );
            C.inHand(b.root, kind, handOf(key === "torch" ? "L" : "R"));
            hand.add(b.root);
            heldNow = {
              key,
              root: b.root,
              drink: kind === "phone" || kind === "torch" ? "" : kind,
              dispose: () => b.dispose(),
            };
          }
        }
        if (!heldNow) return;
        if (heldNow.drink)
          C.keepUpright(
            heldNow.root,
            heldNow.drink as "mug",
            after.root,
            (fr.reach?.R?.at === "mouth" ? fr.reach.R.w : 0) * 1.05,
            handOf("R"),
          );
        else if (heldNow.key === "phone") C.inHand(heldNow.root as never, "phone", handOf("R"));
        else if (
          (heldNow.key === "phone2" || heldNow.key === "photo2" || heldNow.key === "pad") &&
          after.twoPlace.on &&
          !oldGrip
        ) {
          // (the thumbs tapping by turns: the next pose's; a photo's still)
          after.holdTwo(
            heldNow.key === "pad" ? "pad" : heldNow.key === "photo2" ? "photo" : "phone",
            heldNow.key === "photo2" ? 0 : Math.sin(t * (heldNow.key === "pad" ? 7 : 11)),
          );
          heldNow.root.position.copy(after.twoPlace.pos);
          heldNow.root.quaternion.copy(after.twoPlace.quat);
          return;
        } else if (heldNow.key === "torch") {
          // (the game's torch: ahead along her facing, tipped a little at the ground)
          const ahead = new T.Vector3(0, -0.25, 1).normalize().applyQuaternion(after.root.quaternion);
          // (plan 78 phase 5: the hand turned at the wrist to aim it — the torch across the palm, its
          // barrel in the fist — and only what the wrist can't, turned in the hand)
          const fr2 = handOf("L");
          if (fr2) after.aimHand("L", C.gripLine("torch", fr2, new T.Vector3()), ahead);
          C.pointAlong(heldNow.root, ahead, fr2, "torch");
        }
        if (heldNow.key === "pad" && oldGrip) {
          // (as the game: between the wrists, a little ahead)
          after.root.updateMatrixWorld(true);
          const l = after.bone("wristL")?.getWorldPosition(new T.Vector3());
          const r = after.bone("wristR")?.getWorldPosition(new T.Vector3());
          if (l && r) {
            const m = after.root.worldToLocal(l.add(r).multiplyScalar(0.5));
            heldNow.root.position.set(m.x, m.y - 0.01, m.z + 0.05);
          }
        }
        // (the hands closed on it, as it sits now: the next pose's)
        if (heldNow.key === "phone2" || heldNow.key === "photo2") return;
        const shape = C.HELD_SHAPE[heldNow.key as keyof typeof C.HELD_SHAPE];
        const where = { shape, pos: heldNow.root.position, quat: heldNow.root.quaternion, kind: heldNow.key };
        if (oldGrip) return;
        if (heldNow.key === "pad") {
          after.hold("L", { ...where, root: true });
          after.hold("R", { ...where, root: true });
        } else after.hold(heldNow.key === "torch" ? "L" : "R", where);
      };
      const propMeshes: InstanceType<typeof T.Mesh>[] = [];
      const propMat = new T.MeshLambertMaterial({ color: "#a39a88" });
      // (5c: a clip's pole, swung round)
      const pole = new T.Mesh(
        new T.CylinderGeometry(0.06, 0.06, 3, 12),
        new T.MeshLambertMaterial({ color: "#7a7f86" }),
      );
      pole.visible = false;
      scene.add(pole);
      const feetOf = (frames: Frame[], G?: (x: number, z: number) => number): Feet => {
        // each foot's two contacts, frame by frame: the ankle (its heel down) and the ball (the toe's
        // joint: up on its toes — a sprinter's ankle never comes down), over the ground
        const pts: number[][] = [];
        // (the life look's people: their soles' contacts — their joints sit well over the sole, the toe's
        // 4.5 cm: rolled onto the ball, the joint swung on while the sole stayed — plan 73 4.6)
        const sole = after.lifeSole();
        const fq = new T.Quaternion();
        const at = (an: InstanceType<typeof T.Bone>, toe: InstanceType<typeof T.Bone>, heel: boolean) => {
          if (!sole) return (heel ? an : toe).getWorldPosition(v);
          an.getWorldQuaternion(fq);
          return an
            .getWorldPosition(v)
            .add(new T.Vector3(0, -sole.ankleY, heel ? sole.heel : sole.ball).applyQuaternion(fq));
        };
        for (const fr of frames) {
          place(after, fr, 0);
          after.root.updateMatrixWorld(true);
          for (const S of ["L", "R"] as const) {
            const an = after.bone(`ankle${S}`);
            const toe = after.bone(`toe${S}`);
            if (!an || !toe) return { down: [], slide: [], trail: [], sunk: 0 };
            // (over the ground under each: the clip's own, else the body's)
            at(an, toe, true);
            const ax = v.x;
            const ay = v.y - (G ? G(v.x, v.z) : fr.root.y);
            const az = v.z;
            at(an, toe, false);
            pts.push([ax, ay, az, v.x, v.y - (G ? G(v.x, v.z) : fr.root.y), v.z]);
          }
        }
        // (down: within 5 mm of where each is standing at rest, or under it — a foot pushed into the
        // floor counts, and how far it went is kept)
        const rest = { pose: { ...C.REST }, lift: [0, 0, 0] as [number, number, number] };
        place(
          after,
          { pose: rest.pose, lift: rest.lift, root: { x: 0, y: 0, z: 0, yaw: 0 }, eyes: [0, 0], blink: 0 },
          0,
        );
        after.root.updateMatrixWorld(true);
        const anL = after.bone("ankleL");
        const toeL = after.bone("toeL");
        if (anL && toeL) at(anL, toeL, true);
        const lowAnkle = v.y;
        if (anL && toeL) at(anL, toeL, false);
        const lowBall = v.y;
        let sunk = 0;
        const down: [boolean, boolean][] = [];
        const slide: [number, number][] = [];
        const trail: number[] = [];
        // (which contact: the heel's when it's down, else the ball's)
        const contact = (q: number[]) => (q[1] < lowAnkle + 0.005 ? [q[0], q[2]] : [q[3], q[5]]);
        for (let i = 0; i < frames.length; i++) {
          const d: [boolean, boolean] = [false, false];
          const s: [number, number] = [0, 0];
          for (let k = 0; k < 2; k++) {
            const q = pts[i * 2 + k];
            const heel = q[1] < lowAnkle + 0.005;
            const ball = q[4] < lowBall + 0.005;
            d[k] = heel || ball;
            if (heel) sunk = Math.max(sunk, lowAnkle - q[1]);
            if (ball) sunk = Math.max(sunk, lowBall - q[4]);
            // (its slide once it's down: from its second frame there — touching down, a foot's still
            // braking from its swing)
            // (the same contact both frames: the heel's handing on to the ball isn't a slide)
            const was = pts[(i - 1 + (i > 0 ? 0 : 1)) * 2 + k];
            const same = i > 0 && was[1] < lowAnkle + 0.005 === heel;
            if (d[k] && same && i > 1 && down[i - 1][k] && down[i - 2][k]) {
              const [x0, z0] = contact(was);
              const [x1, z1] = contact(q);
              s[k] = Math.hypot(x1 - x0, z1 - z0) * RATE;
            }
            if (d[k]) {
              const [x1, z1] = contact(q);
              trail.push(x1, 0.004, z1);
            }
          }
          down.push(d);
          slide.push(s);
        }
        return { down, slide, trail, sunk };
      };

      // (&gait=bouncy: the walk's style, plan 58 4e)
      // (plan 77: sat on the bench's chair as the world sits a body: tp/person3d.ts seatOf)
      const x: Ctx = {
        C,
        H,
        T: 0,
        gait: q.get("gait") ?? undefined,
        sitFit: () => {
          const leg = after.leg();
          return { drop: after.sitDrop(BENCH_SEAT), stand: leg.hipY, thigh: leg.thigh, floor: 0, recline: 0 };
        },
      };
      bench.current.x = x;
      bench.current.redo = () => {
        const s = st.current;
        x.T = s.tension;
        // (plan 77: and the body's seat drop — the life body loads after the first frames, and a sit's
        // drop and legs are its own)
        const key = `${s.clip.name}|${s.live}|${s.tension}|${after.isLife}|${after.sitDrop(BENCH_SEAT).toFixed(3)}`;
        if (bench.current.key === key) return;
        bench.current.key = key;
        bench.current.after = tabulate(x, s.clip, "after", s.live);
        ragDone = false;
        // (61: the same moves on the right, the springs swinging what's worn)
        bench.current.before = swayOn ? bench.current.after : tabulate(x, s.clip, "before", s.live);
        bench.current.feet = null;
        showGround(s.clip.ground);
        water.visible = s.clip.water !== undefined;
        // (a shore's own land drawn under the water: the floor's grid would float in it)
        grid.visible = !(s.clip.water !== undefined && s.clip.ground);
        floor.visible = grid.visible;
        water.position.y = s.clip.water ?? 0;
        pole.visible = !!s.clip.pole;
        // (6: the clip's things — a seat, a desk)
        for (const b of propMeshes.splice(0)) {
          scene.remove(b);
          b.geometry.dispose();
        }
        for (const b of s.clip.props ?? []) {
          const mesh = new T.Mesh(new T.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), propMat);
          mesh.position.set(b.x, b.y, b.z);
          mesh.castShadow = mesh.receiveShadow = true;
          scene.add(mesh);
          propMeshes.push(mesh);
        }
        if (s.clip.pole) pole.position.set(s.clip.pole[0], 1.5, s.clip.pole[1]);
        swayGround(s.clip);
        sway?.reset();
        // (pops on their own fine table)
        setReport({ pops: pops(tabulate(x, s.clip, "after", s.live, POP_RATE) ?? []), feet: null, len: s.clip.len });
      };

      let ragDone = false;
      let puffs: InstanceType<NonNullable<ReturnType<typeof C.lifeNow>>["Puffs"]> | null = null;
      let ragWorld: import("@yutopia/shared/physics").PhysicsWorld | null = null;
      let raf = 0;
      let last = performance.now();
      const frame = (now: number) => {
        f.pump(1000);
        const ready = after.update() && before.update() && ghosts.every((g) => g.update());
        const s = st.current;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        bench.current.redo();
        const A = bench.current.after;
        // (5d: a limp clip's ragdoll worked out on Jolt with her own model, once it's built)
        if (ready && A && s.clip.rag && !ragDone) {
          ragDone = true;
          const clip = s.clip;
          void (async () => {
            const P = await import("@yutopia/shared/physics");
            ragWorld ??= await P.PhysicsWorld.create(P.loadJolt, P.sizesFor({ statics: 8, things: 32 }));
            const w = ragWorld;
            w.remove("ledge");
            if (clip.rag?.solids) w.setStatic("ledge", clip.rag.solids);
            if (!w.has("land"))
              w.setLand("land", { x0: -40, z0: -40, n: 161, step: 0.5, h: new Float32Array(161 * 161) });
            w.settle();
            const air = C.airNow();
            if (!air || st.current.clip !== clip || bench.current.after !== A) return;
            limp(A, clip, after, w, air);
            bench.current.feet = null;
          })();
        }
        if (ready && A) {
          // the feet, once the model's built (they're read off its bones)
          if (!bench.current.feet) {
            bench.current.feet = feetOf(A, st.current.clip.ground);
            const feet = bench.current.feet;
            setReport((r) => ({ ...r, feet }));
            trailGeo.setAttribute("position", new T.Float32BufferAttribute(feet.trail, 3));
          }
          if (seek.current !== null) {
            s.t = seek.current;
            seek.current = null;
          } else if (s.playing) s.t = (s.t + dt * s.speed) % s.clip.len;
          const i = Math.min(A.length - 1, Math.round(s.t * RATE));
          const B = bench.current.before;
          const gap = s.compare && B ? 0.62 : 0;
          // the camera on the body, from the view's side; before and after side by side across it
          const r = A[i].root;
          const cx = r.x;
          const cz = r.z;
          // (&zoom=3&at=1.0: closer, on that height — the hands, the feet)
          const zoom = Number(q.get("zoom") ?? 1);
          const lookY = Number(q.get("at") ?? s.clip.look?.(s.t) ?? 0.62);
          // (&ahead=0.4: aimed that far ahead of the body, along its facing)
          const fwd = Number(q.get("ahead") ?? 0);
          const d = (4.2 + gap * 2) / zoom;
          const [ox, oz] = {
            side: [d, 0],
            front: [0, d],
            back: [0, -d],
            "three-quarter": [d * 0.72, d * 0.72],
            above: [0, d],
          }[s.view];
          // (across the view: after on the left of the picture, before on the right)
          const ax = (-oz / d) * gap;
          const az = (ox / d) * gap;
          // (6d: a pair's other one where they stand, facing her — not beside her)
          const two = !!s.clip.pair;
          place(after, A[i], two ? 0 : ax, two ? 0 : az);
          showHeld(s.clip, s.t, A[i]);
          before.root.visible = !!((s.compare || two) && B);
          if (B && (s.compare || two)) place(before, B[Math.min(B.length - 1, i)], two ? 0 : -ax, two ? 0 : -az);
          // (the springs swing as it plays; scrubbed, they hold)
          const sdt = s.playing ? dt * s.speed : 0;
          // (9: the breath a puff in the cold air)
          const L9 = C.lifeNow();
          if (L9 && A[i].cold) {
            puffs ??= new L9.Puffs(scene);
            after.root.updateMatrixWorld(true);
            const head = after.bone("head");
            if (head) {
              const ahead9 = new T.Vector3(0, 0, 1).applyQuaternion(after.root.quaternion);
              const mouth = head
                .getWorldPosition(new T.Vector3())
                .addScaledVector(ahead9, 0.1)
                .add(new T.Vector3(0, 0.04, 0));
              puffs.update(sdt, mouth, ahead9, A[i].breath ?? 0, A[i].cold ?? 0);
            }
          }
          // (61: the sway on Jolt — back to hanging when the loop comes round or she's put elsewhere)
          if (sway && swayWorld) {
            if (s.t < lastT || sdt <= 0) sway.reset();
            if (sdt > 0) {
              sway.pre(sdt);
              swayWorld.step(sdt);
              sway.post();
            }
          }
          lastT = s.t;
          after.step(sdt, false, sway?.skip);
          if (ready) startCloth();
          if (cloth && sdt > 0) cloth.step(sdt);
          if (cloth && clothDrive && !clothDrive.done && sdt <= 0) {
            const d = Math.min(dt, 1 / 30);
            cloth.step(d);
            s.t = Math.min(clothDrive.to, s.t + d * clothDrive.rate);
            if (s.t >= clothDrive.to) clothDrive.done = true;
          }
          before.step(sdt);
          ghosts.forEach((g, k) => {
            g.root.visible = k < s.onion;
            if (k >= s.onion) return;
            const j = Math.round((s.t - (k + 1) * GHOST_GAP) * RATE);
            place(g, A[((j % A.length) + A.length) % A.length], ax, az);
          });
          trailPts.visible = s.trail;
          trailPts.position.set(ax, 0, az);
          if (s.view === "above") {
            cam.position.set(cx, 6.5, cz + 0.5);
            cam.lookAt(cx, 0, cz);
          } else {
            const fx = Math.sin(r.yaw) * fwd;
            const fz = Math.cos(r.yaw) * fwd;
            // (on a clip's own ground — stairs, a ramp — up and down with her; a jump's arc it doesn't)
            const ry = s.clip.ground ? r.y : 0;
            // (plan 66: a swim clip's camera from its own height, over the water)
            cam.position.set(cx + fx + ox, ry + lookY + (s.clip.rise ?? 0.38) / zoom, cz + fz + oz);
            cam.lookAt(cx + fx, ry + lookY, cz + fz);
            // (&head=1, plan 137 phase 13: a close-up held on the face — the camera before the head however it turns,
            // aimed between the eyes)
            if (q.get("head") === "1") {
              after.root.updateMatrixWorld(true);
              const h = after.root.localToWorld(after.jointPosition("head"));
              const d2 = 2.7 / zoom;
              const at2 = new T.Vector3(h.x, h.y + 0.09, h.z);
              const back = new T.Vector3(ox, 0, oz).normalize();
              cam.position.set(at2.x + back.x * d2, at2.y + 0.02, at2.z + back.z * d2);
              cam.lookAt(at2);
            }
          }
          sun.position.set(cx - 3, 6, cz + 4);
          sun.target.position.set(cx, 0, cz);
          setT(s.t);
          drawLane(lane.current, s.t, s.clip.len, bench.current.feet, report_.current);
        }
        renderer.render(scene, cam);
        (window as unknown as { __anim: unknown }).__anim = {
          ready: !!(ready && A && bench.current.feet),
          t: s.t,
          clips: clips.map((c) => c.name),
          report: () => ({
            pops: report_.current.length,
            popsAt: report_.current,
            feet: summary(bench.current.feet),
          }),
          bench: bench.current,
          // (61: the sway's driver and world, to look into)
          sway: () => ({ sway, world: swayWorld, after }),
          // (plan 77: a close still of a bone — a hand — through a camera of its own: from `from` (m, off
          // the bone, the scene's axes), as a PNG data URL)
          /** (plan 78 phase 5) what the hands hold now, drawn (e2e/hand-report.mts measures the hand on it) */
          held: () => {
            const h = heldNow;
            if (!h) return null;
            const shape =
              C.HELD_SHAPE[(h.key === "phone2" || h.key === "photo2" ? "phone" : h.key) as keyof typeof C.HELD_SHAPE];
            // (how far a point in the world is outside it: the shape the hands close on)
            const gap = (w: InstanceType<typeof T.Vector3>) => {
              h.root.updateWorldMatrix(true, false);
              return C.heldDistance(shape, h.root.worldToLocal(w.clone()));
            };
            return { key: h.key, root: h.root, gap };
          },
          // (plan 133: the bench's person, for probes of its meshes)
          root: after.root,
          // (plan 162 phase 5: the person itself — its detail by distance forced: setDetail, setLight, setFar)
          model: after,
          closeUp: (
            bone: string,
            from: [number, number, number],
            fov = 30,
            look?: "held",
            target?: { x: number; y: number; z: number },
          ) => {
            const b = after.bone(bone as never);
            if (!b) return null;
            if (qs.get("a2c") === "1")
              after.root.traverse((o) => {
                const m = o as import("three").Mesh;
                if (!m.isMesh || !/hair|beard/.test(m.name)) return;
                if (m.name.endsWith("-edge")) m.visible = false;
                else if (!/scalp|shell/.test(m.name)) {
                  const mt = m.material as import("three").Material;
                  if (!mt.alphaToCoverage) {
                    mt.alphaToCoverage = true;
                    mt.alphaTest = 0.02;
                    mt.needsUpdate = true;
                  }
                }
              });
            after.root.updateMatrixWorld(true);
            const at = b.getWorldPosition(new T.Vector3());
            const c = new T.PerspectiveCamera(fov, renderer.domElement.width / renderer.domElement.height, 0.01, 50);
            c.position.set(at.x + from[0], at.y + from[1], at.z + from[2]);
            // (from the bone toward the thing held: an eye's view of it)
            c.lookAt(
              target
                ? new T.Vector3(target.x, target.y, target.z)
                : look === "held" && heldNow?.root
                  ? heldNow.root.getWorldPosition(new T.Vector3())
                  : at,
            );
            renderer.render(scene, c);
            const url = renderer.domElement.toDataURL("image/png");
            renderer.render(scene, cam);
            return url;
          },
          // (plan 136: an item's picture — only the parts matching `re` drawn, on `bg`, framed to them as posed (one side
          // of them: `side` +1 the left, -1 the right, 0 all), seen from `dir`; e2e/zz-items.mts makes the inventory's)
          itemShot: (re: string, dir: [number, number, number], bg: number, side = 0, fov = 24) => {
            const want = new RegExp(re);
            const hidden: import("three").Object3D[] = [];
            scene.traverse((o) => {
              const m = o as import("three").Mesh;
              if (
                (m.isMesh || (o as { isLine?: boolean }).isLine || (o as { isPoints?: boolean }).isPoints) &&
                o.visible &&
                !want.test(o.name)
              ) {
                o.visible = false;
                hidden.push(o);
              }
            });
            after.root.updateMatrixWorld(true);
            const box = new T.Box3();
            const v = new T.Vector3();
            const mid = after.root.getWorldPosition(new T.Vector3());
            scene.traverse((o) => {
              const m = o as import("three").SkinnedMesh;
              if (!m.isMesh || !m.visible || !want.test(m.name)) return;
              const n = m.geometry.getAttribute("position").count;
              for (let i = 0; i < n; i++) {
                m.getVertexPosition(i, v);
                m.localToWorld(v);
                if (side && Math.sign(v.x - mid.x) !== side) continue;
                box.expandByPoint(v);
              }
            });
            const was = scene.background;
            scene.background = new T.Color(bg);
            const c = new T.PerspectiveCamera(fov, renderer.domElement.width / renderer.domElement.height, 0.01, 50);
            const at = box.getCenter(new T.Vector3());
            const r = box.getSize(new T.Vector3()).length() / 2;
            const d = new T.Vector3(...dir).normalize();
            c.position.copy(at).addScaledVector(d, (r / Math.sin(((fov / 2) * Math.PI) / 180)) * 1.08);
            c.lookAt(at);
            renderer.render(scene, c);
            const url = renderer.domElement.toDataURL("image/png");
            scene.background = was;
            for (const o of hidden) o.visible = true;
            renderer.render(scene, cam);
            return url;
          },
          // (a still at a moment: e2e/anim-strip.mts)
          seek: (to: number) => {
            st.current.t = to;
          },
          // (plan 135: the live cloth — up, settled on the pose as it is for `sec`, its last step's cost)
          clothReady: () => !!cloth,
          clothSettle: (sec: number, hard = true) => cloth?.settle(sec, hard),
          clothDrive: (to: number, rate = 1) => {
            st.current.t = 0;
            clothDrive = { to, rate, done: false };
          },
          clothDone: () => !!clothDrive?.done,
          clothRaise: (sec: number) => cloth?.raise(sec),
          clothMs: () => cloth?.ms ?? -1,
          clothParts: () => cloth?.parts ?? [],
          clothProbe: () => cloth?.probe(),
        };
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      cleanup = () => {
        cancelAnimationFrame(raf);
        sway?.dispose();
        swayWorld?.destroy();
        after.dispose();
        before.dispose();
        for (const g of ghosts) g.dispose();
        for (const m of ghostMats) m.dispose();
        hidden.dispose();
        trailGeo.dispose();
        f.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      stop = true;
      cleanup();
    };
  }, [clips, look, swayOn, clothOn, q]);

  const report_ = useRef(report.pops);
  report_.current = report.pops;

  // the keys
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "SELECT" || (e.target as HTMLElement).tagName === "INPUT") return;
      const s = st.current;
      if (e.code === "Space") setPlaying((p) => !p);
      else if (e.code === "ArrowRight" || e.code === "ArrowLeft") {
        setPlaying(false);
        seek.current = (s.t + (e.code === "ArrowRight" ? 1 : -1) / 60 + s.clip.len) % s.clip.len;
      } else if (e.code === "BracketLeft") setSpeed((v) => SPEEDS[Math.max(0, SPEEDS.indexOf(v) - 1)] ?? 0.25);
      else if (e.code === "BracketRight")
        setSpeed((v) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(v) + 1)] ?? 1);
      else if (e.code === "KeyO") setOnion((n) => (n === 0 ? 3 : n === 3 ? 6 : 0));
      else if (e.code === "KeyC") setCompare((c) => !c);
      else if (e.code === "KeyL") setLive((l) => !l);
      else if (/^Digit[1-5]$/.test(e.code)) setView(VIEWS[Number(e.code.slice(5)) - 1]);
      else if (e.code === "KeyS") swayToggle();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // a click or a drag on the timeline: there
  const scrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons === 0 && e.type !== "pointerdown") return;
    const r = e.currentTarget.getBoundingClientRect();
    setPlaying(false);
    seek.current = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * clip.len * 0.9999;
  };

  const groups = [...new Set(clips.map((c) => c.group))];
  const sum = summary(report.feet);
  const nearPop = report.pops.find((p) => Math.abs(p.t - t) < 0.02);
  return (
    <main style={{ position: "fixed", inset: 0, background: "#e9e2d2", fontFamily: "ui-sans-serif, system-ui" }}>
      <div ref={host} id="stage" style={{ position: "absolute", inset: "0 0 96px 0" }} />
      <div
        style={{
          position: "absolute",
          left: 16,
          top: 16,
          width: 300,
          padding: 14,
          borderRadius: 12,
          background: "rgba(255,250,242,0.92)",
          color: "#2a2230",
          fontSize: 13,
          lineHeight: 1.5,
          display: "grid",
          gap: 8,
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 18 }}>Animation bench</div>
        <select value={clip.name} onChange={(e) => setClipName(e.target.value)} style={{ fontSize: 14 }}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {clips
                .filter((c) => c.group === g)
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Toggle on={!live_} disabled={!clip.raw} onClick={() => setLive(false)} label="raw keys" />
          <Toggle on={live_} disabled={!clip.live} onClick={() => setLive(true)} label="live (L)" />
          <Toggle on={compare} onClick={() => setCompare(!compare)} label="before (C)" />
          <Toggle on={trail} onClick={() => setTrail(!trail)} label="feet trail" />
          <Toggle on={q.get("sway") === "1"} onClick={swayToggle} label="sway (S)" />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SPEEDS.map((v) => (
            <Toggle key={v} on={speed === v} onClick={() => setSpeed(v)} label={`${v}×`} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {VIEWS.map((v, i) => (
            <Toggle key={v} on={view === v} onClick={() => setView(v)} label={`${i + 1} ${v}`} />
          ))}
        </div>
        <label>
          onion (O): {onion}
          <input
            type="range"
            min={0}
            max={6}
            value={onion}
            onChange={(e) => setOnion(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </label>
        <label>
          mood: {tension.toFixed(2)} (0 day … 1 the dark)
          <input
            type="range"
            min={0}
            max={1}
            step={0.25}
            value={tension}
            onChange={(e) => setTension(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </label>
        <div style={{ fontVariantNumeric: "tabular-nums" }}>
          <div>
            {t.toFixed(3)} / {clip.len.toFixed(2)} s · frame {Math.round(t * RATE)} · {playing ? "playing" : "paused"}{" "}
            (Space)
          </div>
          {/* (plan 137: the graph's state, clip, blend left and next footfall at this frame) */}
          {bench.current.after?.[Math.min(bench.current.after.length - 1, Math.round(t * RATE))]?.debug && (
            <div style={{ color: "#3b5f8a" }}>
              {bench.current.after[Math.min(bench.current.after.length - 1, Math.round(t * RATE))].debug}
            </div>
          )}
          <div style={{ color: sum && sum.worst > SLIDE_LIMIT ? "#b5452f" : "#2b7a4b" }}>
            feet on the ground:{" "}
            {sum
              ? `L ${Math.round(sum.down[0] * 100)}%, R ${Math.round(sum.down[1] * 100)}% of the time; sliding at most ${(sum.worst * 100).toFixed(1)} cm/s; in the floor up to ${(sum.sunk * 100).toFixed(1)} cm`
              : "…"}
          </div>
          <div style={{ color: report.pops.length ? "#c06a12" : "#2b7a4b" }}>
            pops: {report.pops.length}
            {nearPop ? ` · here: ${nearPop.what}` : ""}
          </div>
          {compare && (
            <div style={{ opacity: 0.7 }}>
              {q.get("sway") === "1"
                ? "left: swung on Jolt · right: today's springs"
                : `left: after (now) · right: before (${live_ ? "plan 58 off" : "the old keys"})`}
            </div>
          )}
        </div>
      </div>
      <canvas
        ref={lane}
        id="lane"
        width={1600}
        height={80}
        onPointerDown={scrub}
        onPointerMove={scrub}
        style={{
          position: "absolute",
          left: 16,
          right: 16,
          bottom: 8,
          height: 80,
          width: "calc(100% - 32px)",
          cursor: "ew-resize",
        }}
      />
    </main>
  );
}

// (the sway on or off: the page again, with it — the look and the world are made with the page)
function swayToggle() {
  const u = new URL(window.location.href);
  if (u.searchParams.get("sway") === "1") u.searchParams.delete("sway");
  else u.searchParams.set("sway", "1");
  window.location.href = u.toString();
}

function Toggle({
  on,
  onClick,
  label,
  disabled,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        padding: "3px 8px",
        borderRadius: 6,
        border: "1px solid #b9ab92",
        background: on ? "#2a2230" : "transparent",
        color: on ? "#fffaf2" : disabled ? "#b9ab92" : "#2a2230",
        fontSize: 12,
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {label}
    </button>
  );
}

/** Each foot's worst slide while on the ground (m/s), and its share of the time there (a foot that
 *  never rests reads no slide: this shows it). */
function summary(f: Feet | null): { L: number; R: number; worst: number; down: [number, number]; sunk: number } | null {
  if (!f || !f.slide.length) return null;
  let L = 0;
  let R = 0;
  const down: [number, number] = [0, 0];
  f.slide.forEach(([l, r], i) => {
    L = Math.max(L, l);
    R = Math.max(R, r);
    if (f.down[i][0]) down[0]++;
    if (f.down[i][1]) down[1]++;
  });
  const n = f.slide.length;
  return { L, R, worst: Math.max(L, R), down: [down[0] / n, down[1] / n], sunk: f.sunk };
}

/** The timeline: each foot's time on the ground (green; red where it slides), the pops, where we are. */
function drawLane(c: HTMLCanvasElement | null, t: number, len: number, feet: Feet | null, ps: { t: number }[]) {
  const g = c?.getContext("2d");
  if (!c || !g) return;
  const W = c.width;
  const H = c.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "rgba(255,250,242,0.92)";
  g.fillRect(0, 0, W, H);
  if (feet) {
    const n = feet.down.length;
    for (let k = 0; k < 2; k++) {
      const y = 14 + k * 22;
      g.fillStyle = "#6b6070";
      g.font = "12px ui-sans-serif";
      g.fillText(k ? "R" : "L", 4, y + 12);
      for (let i = 0; i < n; i++) {
        if (!feet.down[i][k]) continue;
        g.fillStyle = feet.slide[i][k] > SLIDE_LIMIT ? "#b5452f" : "#3f9a63";
        g.fillRect(18 + (i / n) * (W - 24), y, Math.ceil((W - 24) / n), 16);
      }
    }
  }
  g.fillStyle = "#e08a1e";
  for (const p of ps) g.fillRect(18 + (p.t / len) * (W - 24) - 1, 60, 3, 16);
  g.fillStyle = "#2a2230";
  g.fillRect(18 + (t / len) * (W - 24) - 1, 0, 3, H);
}
