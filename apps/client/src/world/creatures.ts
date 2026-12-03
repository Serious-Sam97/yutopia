import type { AvatarLayers } from "@yutopia/shared";
import { CREATURES, type CreatureKind } from "@yutopia/shared/cases";
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  Color,
  Group,
  LoopOnce,
  LoopRepeat,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
} from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { asset } from "@/lib/asset";
import { creatureClip, creatureLook, type CreatureState, creatureState } from "./case-math";
import type { WorldController } from "./controller";
import { grounds } from "./grounds-load";
import { loadLifeGLTF } from "./look/life-assets";
import { litMaterial } from "./look/lit";
import { hud } from "./store";
import type { Body3 } from "./tp/view";

// (plan 149 F1.1a, F1.2a) A case's creatures on my screen, a chunk of their own (world/detective.ts loads it once any
// are sent me): the server sends a case's creature to its detectives — and to anyone within 45 m (StateView) — where it
// is, its state (lurk, stalk, strike, recoil, gone), its shroud (100 whole → 0 bare) and health. Played back a moment
// late and smooth. The Hollow Man, the Lantern Moth and the Drowned from their models (public/life/creatures/<kind>.glb,
// tools/art/creatures/build_creatures.py: metres, nose along +x, feet — the moth's root — on the ground; clips idle and
// move looping, strike, recoil, die held at its end, all in place; colour in the vertices — loaded as the animals' are,
// each creature its own lit materials), darkened by their shroud and wrapped in a smoke that thins as it burns off; the
// moth's eyes (its `glow` material) lit, but not in a shadow; the Shadowed in the
// shadowed's own look (tp/person3d.ts, tp/shroud3d.ts — handed to the view as bodies). To anyone not on its case: a
// shadow only (the plan's guardrail — the map's nights aren't a monster zoo).

type Host = Pick<WorldController, "room" | "tp" | "onFrame" | "level">;
const DELAY = 150;
const FADE_OUT = 1500;
const SHADOW = new Color(0x050506);
/** Each model's materials by name (the build's): how rough — the Drowned wet —; the moth's eyes lit */
const ROUGH: Record<string, number> = { hollow: 0.88, drowned: 0.47, moth: 0.9 };
const GLOW = new Color(1, 0.6, 0.24);
/** `move` as made: m/s at rate 1 (public/life/creatures/manifest.json move_speed) */
const MOVE_SPEED: Record<string, number> = { hollow: 2.2, moth: 3.2, drowned: 2.0 };
/** The smoke round each: its middle's height, its width and height (m) — the moth's round its hovering body */
const SMOKE: Record<string, [number, number, number]> = {
  hollow: [1.25, 0.62, 1.35],
  drowned: [0.88, 0.5, 0.98],
  moth: [1.45, 1.25, 0.75],
};

interface Sample {
  t: number;
  x: number;
  y: number;
}
interface Model {
  root: Group;
  mixer: AnimationMixer | null;
  actions: Map<string, AnimationAction>;
  playing: string;
  mats: { m: MeshStandardMaterial; base: Color; glow: boolean }[];
  smoke: Mesh;
  /** its die clip's length (s): the fade after it lies still */
  dieLen: number;
}
interface Seen {
  id: string;
  k: string;
  c: string;
  buf: Sample[];
  x: number;
  y: number;
  yaw: number;
  want: number;
  s: CreatureState;
  since: number;
  sh: number;
  speed: number;
  model: Model | null;
  loadingKind: string;
  gone: number | null;
  born: number;
}

interface Loaded {
  scene: Group;
  clips: Map<string, AnimationClip>;
}
const loaded = new Map<string, Promise<Loaded | null>>();
function load(tp: NonNullable<Host["tp"]>, kind: string): Promise<Loaded | null> {
  let p = loaded.get(kind);
  if (!p) {
    p = loadLifeGLTF(tp.renderer, asset(`/life/creatures/${kind}.glb`))
      .then((g) => {
        const clips = new Map<string, AnimationClip>();
        for (const c of g.animations) clips.set(c.name, c);
        return { scene: g.scene, clips };
      })
      .catch((e) => {
        console.warn(`[creatures] ${kind} not loaded:`, e instanceof Error ? e.message : e);
        return null;
      });
    loaded.set(kind, p);
  }
  return p;
}

/** The shadowed's dress: an office worker's, the dark worn over it (as world/dark/shades.ts' — one of them) */
const SHADED_LOOK = {
  body: "regular",
  skin: "#c68a5e",
  hair: "short",
  hairColor: "#1c1410",
  top: "blazer",
  topColor: "#2c3445",
  bottom: "trousers",
  bottomColor: "#2a2a2e",
  accessory: "none",
  accessoryColor: "#2a2420",
  style: "ligne",
  gender: "masculine",
  eyewear: "none",
  eyewearColor: "#2a2420",
  extra: "none",
  extraColor: "#8a8f96",
  shoes: "loafers",
  shoesColor: "#2a2420",
  beard: "none",
} as unknown as AvatarLayers;

export class CreatureLife {
  private seen = new Map<string, Seen>();
  private readonly root = new Group();
  private off: (() => void) | null = null;
  private last = 0;
  private tpOf: unknown = null;
  private readonly smokeGeo = new SphereGeometry(1, 16, 12);

  constructor(private readonly ctl: Host) {
    this.root.name = "case-creatures";
    this.off = ctl.onFrame(() => this.frame());
  }

  dispose(): void {
    this.off?.();
    this.off = null;
    for (const s of this.seen.values()) this.drop(s);
    this.seen.clear();
    this.root.removeFromParent();
    this.smokeGeo.dispose();
    if (this.ctl.tp && this.ctl.tp.caseBodies === this.bodies) this.ctl.tp.caseBodies = null;
  }

  private ground(x: number, y: number): number {
    return grounds()?.heightAt(x, y) ?? 0;
  }

  /** whose case it's on: mine, or the wall's I help with */
  private member(c: string): boolean {
    const h = hud.get();
    if (h.case?.id === c) return true;
    const room = this.ctl.room;
    const uid = room?.state.players.get(room.sessionId)?.uid;
    return !!h.caseWall && h.caseWall.id === c && uid !== undefined && h.caseWall.helpers.includes(uid);
  }

  private frame(): void {
    const tp = this.ctl.tp;
    const room = this.ctl.room;
    if (!tp) return;
    if (this.tpOf !== tp) {
      this.tpOf = tp;
      tp.scene.add(this.root);
      tp.caseBodies = this.bodies;
    }
    const now = performance.now();
    const dt = Math.max(0.001, Math.min(0.25, (now - (this.last || now - 16)) / 1000));
    this.last = now;
    const here = new Set<string>();
    room?.state.creatures?.forEach(
      (w: { id: string; k: string; c: string; x: number; y: number; yaw: number; s: number; sh: number }) => {
        here.add(w.id);
        let s = this.seen.get(w.id);
        if (!s) {
          s = {
            id: w.id,
            k: w.k,
            c: w.c,
            buf: [],
            x: w.x,
            y: w.y,
            yaw: byteYaw(w.yaw),
            want: byteYaw(w.yaw),
            s: creatureState(w.s),
            since: now,
            sh: w.sh,
            speed: 0,
            model: null,
            loadingKind: "",
            gone: null,
            born: now,
          };
          this.seen.set(w.id, s);
        }
        const st = creatureState(w.s);
        if (st !== s.s) {
          s.s = st;
          s.since = now;
        }
        s.gone = null;
        s.sh = w.sh;
        s.want = byteYaw(w.yaw);
        const l = s.buf[s.buf.length - 1];
        if (!l || l.x !== w.x || l.y !== w.y) s.buf.push({ t: now, x: w.x, y: w.y });
        while (s.buf.length > 2 && s.buf[1].t < now - DELAY - 400) s.buf.shift();
      },
    );
    for (const [id, s] of this.seen)
      if (!here.has(id)) {
        s.gone ??= now;
        if (now - s.gone >= FADE_OUT) {
          this.drop(s);
          this.seen.delete(id);
        }
      }
    const at = now - DELAY;
    const onLand = this.ctl.level === 0;
    this.root.visible = onLand;
    for (const s of this.seen.values()) {
      // played back DELAY late, between the two samples round then
      const b = s.buf;
      if (b.length) {
        let i = b.length - 1;
        while (i > 0 && b[i].t > at) i--;
        const p = b[i];
        const q = b[Math.min(b.length - 1, i + 1)];
        const k = q.t > p.t ? Math.max(0, Math.min(1, (at - p.t) / (q.t - p.t))) : 1;
        const x = p.x + (q.x - p.x) * k;
        const y = p.y + (q.y - p.y) * k;
        const mv = Math.hypot(x - s.x, y - s.y);
        s.speed = s.speed * 0.8 + (mv / dt) * 0.2;
        // (facing: the way it goes while it goes — the wire's is only 8 ways — else the wire's, turned to smoothly)
        const goal = mv > 0.004 ? Math.atan2(y - s.y, x - s.x) : s.want;
        const da = Math.atan2(Math.sin(goal - s.yaw), Math.cos(goal - s.yaw));
        s.yaw += da * Math.min(1, dt * 6);
        s.x = x;
        s.y = y;
      }
      if (s.k === "shadowed") continue;
      if (!onLand) continue;
      this.drawOne(s, now, dt);
    }
  }

  private drawOne(s: Seen, now: number, dt: number) {
    const tp = this.ctl.tp;
    if (!tp) return;
    if (!s.model && s.loadingKind !== s.k) {
      s.loadingKind = s.k;
      void load(tp, s.k).then((l) => {
        if (!l || !this.seen.has(s.id) || s.model) return;
        s.model = this.fromModel(l, s.k);
        this.root.add(s.model.root);
      });
    }
    const m = s.model;
    if (!m) return;
    const look = creatureLook(s.sh, this.member(s.c));
    const fade = s.gone !== null ? Math.max(0, 1 - (now - s.gone) / FADE_OUT) : Math.min(1, (now - s.born) / 600);
    // (dead: its die clip lies it down — the moth's too — and once it's still, it fades)
    const dying = s.s === "gone";
    const sink = dying ? Math.max(0, Math.min(1, ((now - s.since) / 1000 - m.dieLen) / 1.5)) : 0;
    const t = now / 1000;
    // (in place: the clips' own height — the moth's body hovers in them —, nose along +x)
    m.root.position.set(s.x, this.ground(s.x, s.y), s.y);
    m.root.rotation.set(0, -s.yaw, 0);
    // its shroud: the body darkened toward black as much as it's on; a shadow only: all black (the moth's eyes too)
    for (const { m: mat, base, glow } of m.mats) {
      if (look.shadow) mat.color.copy(SHADOW);
      else mat.color.copy(base).lerp(SHADOW, look.dark * 0.7);
      // (the eyes lit whole for those on its case, shroud or not: at night they're what you see of it first)
      if (glow) mat.emissive.copy(GLOW).multiplyScalar(look.shadow ? 0 : 1);
      mat.opacity = fade * (1 - sink);
      mat.transparent = mat.opacity < 0.999;
    }
    // the smoke round it: thick while shrouded, thin as it burns off
    const sm = m.smoke.material as MeshBasicMaterial;
    sm.opacity = (look.shadow ? 0.5 : 0.08 + look.dark * 0.42) * fade * (1 - sink);
    const [, sw, sh] = SMOKE[s.k] ?? [1, 0.6, 1];
    const breathe = 1 + Math.sin(t * 1.7 + s.x) * 0.04;
    m.smoke.scale.set(sw * breathe, sh * breathe, sw * breathe);
    // what it plays
    const moving = s.speed > 0.25;
    const clip = creatureClip(s.s, moving);
    if (m.mixer) {
      if (m.playing !== clip) {
        const next = m.actions.get(clip) ?? m.actions.get(clip === "move" ? "idle" : "idle");
        const was = m.actions.get(m.playing);
        if (next) {
          next.reset();
          const once = clip === "strike" || clip === "recoil" || clip === "die";
          next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Number.POSITIVE_INFINITY);
          next.clampWhenFinished = once;
          next.fadeIn(0.2).play();
          if (was && was !== next) was.fadeOut(0.2);
        }
        m.playing = clip;
      }
      // (its feet with the ground: `move` at the creature's pace against the pace it was made at)
      const mv = m.actions.get("move");
      if (mv) mv.timeScale = (CREATURES[s.k as CreatureKind]?.speed ?? 2) / (MOVE_SPEED[s.k] ?? 2);
      m.mixer.update(dt);
    }
  }

  private dress(root: Object3D, kind: string): Model {
    const mats: Model["mats"] = [];
    const swap = new Map<Material, MeshStandardMaterial>();
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.receiveShadow = false;
      const was = mesh.material as Material | Material[];
      const one = (q: Material): MeshStandardMaterial => {
        let n = swap.get(q);
        if (n) return n;
        // (its own: each creature's shroud is its own; the colour the vertices', the eyes lit — as the animals' loader
        // makes them, by the build's material names)
        const glow = q.name === "glow";
        n = litMaterial({
          color: 0xffffff,
          vertexColors: true,
          roughness: glow ? 0.6 : (ROUGH[q.name] ?? ROUGH[kind] ?? 0.85),
          ...(glow ? { emissive: GLOW.getHex(), emissiveIntensity: 3 } : {}),
        }) as unknown as MeshStandardMaterial;
        n.name = q.name;
        this.ctl.tp?.light.patch(n);
        swap.set(q, n);
        mats.push({ m: n, base: n.color.clone(), glow });
        return n;
      };
      mesh.material = Array.isArray(was) ? was.map(one) : one(was);
    });
    const smoke = new Mesh(
      this.smokeGeo,
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }),
    );
    smoke.position.y = (SMOKE[kind] ?? [1])[0];
    smoke.renderOrder = 3;
    root.add(smoke);
    const g = new Group();
    g.add(root);
    return { root: g, mixer: null, actions: new Map(), playing: "", mats, smoke, dieLen: 2 };
  }

  private fromModel(l: Loaded, kind: string): Model {
    const body = cloneSkinned(l.scene) as Group;
    const m = this.dress(body, kind);
    m.mixer = new AnimationMixer(body);
    for (const [name, clip] of l.clips) m.actions.set(name, m.mixer.clipAction(clip));
    m.dieLen = l.clips.get("die")?.duration ?? 2;
    return m;
  }

  private drop(s: Seen) {
    const m = s.model;
    if (!m) return;
    m.mixer?.stopAllAction();
    m.root.removeFromParent();
    for (const { m: mat } of m.mats) mat.dispose();
    (m.smoke.material as Material).dispose();
    s.model = null;
  }

  /** The Shadowed among them, for the 3D view (it asks each frame): dressed in the dark as the shadowed are */
  readonly bodies = (): Body3[] => {
    const out: Body3[] = [];
    if (this.ctl.level !== 0) return out;
    const now = performance.now();
    for (const s of this.seen.values()) {
      if (s.k !== "shadowed") continue;
      const look = creatureLook(s.sh, this.member(s.c));
      const fade = s.gone !== null ? Math.max(0, 1 - (now - s.gone) / FADE_OUT) : Math.min(1, (now - s.born) / 500);
      const moving = s.speed > 0.3 && s.s !== "strike";
      const state =
        s.s === "gone"
          ? "dissolve"
          : s.s === "strike"
            ? "strike"
            : s.s === "recoil"
              ? "burning"
              : s.s === "lurk"
                ? "lurk"
                : "stalk";
      out.push({
        id: s.id,
        name: "",
        avatar: SHADED_LOOK,
        x: s.x,
        y: s.y,
        yaw: Math.round(s.yaw / (Math.PI / 4)) * (Math.PI / 4),
        a: moving ? 1 : 0,
        status: "online",
        speaking: false,
        emote: "",
        mic: false,
        bot: true,
        angle: s.yaw,
        z: this.ground(s.x, s.y),
        level: 0,
        mv: s.s === "lurk" && !moving ? 8 : s.speed > 3.6 ? 2 : 1,
        shaded: look.dark > 0.5,
        fade,
        shade: {
          pose: state === "strike" ? "strike" : state === "burning" ? "recoil" : state === "lurk" ? "lurk" : "lurch",
          t: (now - s.since) / 1000,
          seed: 7,
          dark: look.dark,
          state,
          since: s.since,
          burn: null,
          fade,
          killed: s.s === "gone",
        },
      } as Body3);
    }
    return out;
  };
}

const byteYaw = (b: number) => {
  const s = (((((b & 255) + 128) % 256) + 256) % 256) - 128;
  return s === -128 ? Math.PI : (s / 128) * Math.PI;
};
