import type { AvatarLayers } from "@yutopia/shared";
import { CREATURES, type CreatureKind } from "@yutopia/shared/cases";
import {
  AdditiveBlending,
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type Bone,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LoopOnce,
  LoopRepeat,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { asset } from "@/lib/asset";
import {
  type CreatureClip,
  type CreatureState,
  clipFallback,
  creatureClip,
  creatureLook,
  creatureState,
  creatureTone,
  WEAK_COLOR,
  WEAK_OF,
} from "./case-math";
import { tell, voice } from "./case-sound";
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
// (plan 155) Never pitch black to those on its case (creatureTone: a floor of half its colours), rimmed in its
// weakness's colour as the shroud burns (emissive — no real light), with sparks of that colour; the Hollow Man's
// heart and the Drowned's eyes glow (sprites on their bones); the smoke billows (soft sprites round it, not a ball);
// the fight's tells played — the wind-up as its strike's start, flinch, stilled, emerge then a roar — and heard
// (case-sound.ts voice: the game's own recordings pitched to each).

type Host = Pick<WorldController, "room" | "tp" | "onFrame" | "level">;
const DELAY = 150;
const FADE_OUT = 1500;
const SHADOW = new Color(0x050506);
/** (plan 172 phase 16) The Shadowed from its own model (public/life/creatures/shadowed.glb: its crouch and lunge its
 *  own clips) — the user's choice, 2026-12-06; `?shadowed=old` for the dressed person in the dark it was */
const OWN_SHADOWED = !(
  typeof location !== "undefined" && new URLSearchParams(location.search).get("shadowed") === "old"
);
/** Each model's materials by name (the build's): how rough — the Drowned wet —; the moth's eyes lit */
const ROUGH: Record<string, number> = { hollow: 0.88, drowned: 0.47, moth: 0.9, shadowed: 0.8 };
const GLOW = new Color(1, 0.6, 0.24);
/** `move` as made: m/s at rate 1 (public/life/creatures/manifest.json move_speed) */
const MOVE_SPEED: Record<string, number> = { hollow: 2.2, moth: 3.2, drowned: 2.0 };
/** The glows on the bones (plan 155): which bone (a name's start, dots stripped), the colour, the size (m), offset */
const GLOWS: Record<string, { bone: RegExp; color: number; size: number; off: [number, number, number] }[]> = {
  hollow: [{ bone: /^chest$/i, color: 0xff7a2a, size: 0.34, off: [0.13, 0.2, 0] }],
  drowned: [
    { bone: /^head$/i, color: 0xc8fff0, size: 0.07, off: [0.115, 0.08, 0.033] },
    { bone: /^head$/i, color: 0xc8fff0, size: 0.07, off: [0.115, 0.08, -0.033] },
  ],
};
const SPARKS = 36;
const PUFFS = 7;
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
  /** (plan 155) the billowing smoke, the weakness's sparks, the glows on its bones */
  puffs: Sprite[];
  sparks: Points;
  glows: { s: Sprite; bone: Object3D | null; off: Vector3 }[];
  /** the roar's clip after it's out of its lair, till then (ms) */
  roarUntil: number;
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
  /** (plan 155) when its shroud last went down (it burns), when it last made a near sound */
  burnAt: number;
  nearAt: number;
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
  private readonly smokeTex = smokeTexture();
  private readonly glowTex = glowTexture();
  private readonly camAt = new Vector3();
  private readonly tmp = new Vector3();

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
    this.smokeTex.dispose();
    this.glowTex.dispose();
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
            burnAt: 0,
            nearAt: now + 2000,
          };
          this.seen.set(w.id, s);
        }
        const st = creatureState(w.s);
        if (st !== s.s) {
          this.heard(s, st, now);
          s.s = st;
          s.since = now;
        }
        s.gone = null;
        if (w.sh < s.sh) s.burnAt = now;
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
      if (s.k === "shadowed" && !OWN_SHADOWED) continue;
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
    // its shroud: the body darkened toward black as much as it's on — never past half for those on its case; a
    // shadow only: all black (the moth's eyes too). Burning: rimmed in its weakness's colour, flickering
    const member = !look.shadow;
    const weak = WEAK_OF[s.k] ?? "beam";
    const burning =
      member && (s.s === "recoil" || s.s === "flinch" || s.s === "stilled" || (s.burnAt > 0 && now - s.burnAt < 700));
    const tone = creatureTone(s.sh, member, burning);
    const flick = 0.75 + 0.25 * Math.sin(t * 23 + s.x) * Math.sin(t * 7.3);
    for (const { m: mat, base, glow } of m.mats) {
      if (look.shadow) mat.color.copy(SHADOW);
      else mat.color.copy(base).lerp(SHADOW, 1 - tone.keep);
      // (the eyes lit whole for those on its case, shroud or not: at night they're what you see of it first)
      if (glow) mat.emissive.copy(GLOW).multiplyScalar(look.shadow ? 0 : 1);
      else mat.emissive.setHex(WEAK_COLOR[weak]).multiplyScalar(tone.rim * 0.55 * flick);
      mat.opacity = fade * (1 - sink);
      mat.transparent = mat.opacity < 0.999;
    }
    // the glows on its bones: the Hollow Man's heart, the Drowned's eyes — those on its case only
    if (m.glows.length) m.root.updateMatrixWorld(true);
    for (const g of m.glows) {
      if (g.bone) {
        g.bone.getWorldPosition(this.tmp);
        m.root.worldToLocal(this.tmp);
        g.s.position.copy(this.tmp).add(g.off);
      }
      const gm = g.s.material as SpriteMaterial;
      gm.opacity = member ? (0.55 + 0.35 * Math.sin(t * 2.1 + s.y)) * fade * (1 - sink) : 0;
      g.s.visible = gm.opacity > 0.01;
    }
    // the smoke round it: soft puffs that turn and billow, thick while shrouded, thin as it burns off
    const [cy, sw, sh] = SMOKE[s.k] ?? [1, 0.6, 1];
    const thick = (look.shadow ? 0.55 : 0.1 + look.dark * 0.5) * fade * (1 - sink);
    m.puffs.forEach((p, i) => {
      const a = t * (0.35 + i * 0.05) + (i * Math.PI * 2) / m.puffs.length;
      const r = sw * (0.45 + 0.25 * Math.sin(t * 0.9 + i * 1.7));
      p.position.set(Math.cos(a) * r, cy + Math.sin(t * 0.7 + i * 2.1) * sh * 0.45, Math.sin(a) * r);
      const k = 1 + 0.25 * Math.sin(t * 1.3 + i);
      p.scale.setScalar((sw + sh) * 0.9 * k);
      (p.material as SpriteMaterial).opacity = thick * (0.55 + 0.45 * Math.sin(t * 0.8 + i * 1.3) ** 2);
      (p.material as SpriteMaterial).rotation = a * 0.5 + i;
    });
    // its sparks while it burns, its weakness's colour: the flare's embers rise, the beam's motes drift out, the UV's
    // crackle about it, the rhyme's dust falls slowly
    this.sparkStep(m, weak, burning ? 1 : 0, dt, cy, sw, sh);
    // what it plays (plan 155: the new clips where the model has them, else the old they fall back to; the roar once
    // it's out)
    const moving = s.speed > 0.25;
    let clip: CreatureClip = creatureClip(s.s, moving);
    if (now < m.roarUntil && (s.s === "stalk" || s.s === "lurk")) clip = "roar";
    const name = m.actions.has(clip) ? clip : m.actions.has(clipFallback[clip]) ? clipFallback[clip] : "idle";
    if (m.mixer) {
      if (m.playing !== name) {
        const next = m.actions.get(name);
        const was = m.actions.get(m.playing);
        if (next) {
          next.reset();
          const once = name !== "idle" && name !== "move" && name !== "stilled" && name !== "lunge";
          next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Number.POSITIVE_INFINITY);
          next.clampWhenFinished = once;
          // (the wind-up: its strike played slow from the start, so the swing comes when the server's does)
          next.timeScale = name !== "strike" ? 1 : s.s === "windup" ? 0.55 : s.s === "crouch" ? 0.4 : 1;
          next.fadeIn(0.2).play();
          if (was && was !== next) was.fadeOut(0.2);
        }
        m.playing = name;
      } else if (name === "strike" && s.s === "strike") {
        const a = m.actions.get("strike");
        if (a) a.timeScale = 1;
      }
      // (its feet with the ground: `move` at the creature's pace against the pace it was made at — fleeing, quicker)
      const mv = m.actions.get("move");
      if (mv)
        mv.timeScale =
          ((CREATURES[s.k as CreatureKind]?.speed ?? 2) / (MOVE_SPEED[s.k] ?? 2)) * (s.s === "flee" ? 1.5 : 1);
      m.mixer.update(dt);
    }
    // its sound when near and coming (now and then)
    if ((s.s === "stalk" || s.s === "lurk") && now > s.nearAt) {
      s.nearAt = now + 4000 + Math.random() * 4000;
      this.sound(s, "near");
    }
  }

  /** A creature's state changed: what it sounds like (and the roar's clip once it's out) */
  private heard(s: Seen, to: CreatureState, now: number) {
    if (to === "emerge") this.sound(s, "emerge");
    else if (to === "crouch") this.sound(s, "tell");
    else if (to === "windup") this.sound(s, "windup");
    else if (to === "recoil" || to === "flinch" || to === "stilled") this.sound(s, "hurt");
    else if (to === "gone") this.sound(s, "die");
    if (s.s === "emerge" && to !== "gone" && s.model) {
      const roar = s.model.actions.get("roar");
      s.model.roarUntil = now + (roar ? roar.getClip().duration * 1000 : 0);
      if (roar) this.sound(s, "windup");
    }
  }
  private sound(s: Seen, ev: "near" | "windup" | "hurt" | "die" | "emerge" | "tell") {
    const tp = this.ctl.tp;
    // (plan 172 phase 17: the crouch's hiss is every creature's — the Shadowed's too)
    if (!tp || this.ctl.level !== 0 || (s.k === "shadowed" && ev !== "tell")) return;
    if (!this.member(s.c) && ev !== "near") return;
    const cam = tp.camera;
    cam.getWorldPosition(this.camAt);
    const dx = s.x - this.camAt.x;
    const dz = s.y - this.camAt.z;
    const d = Math.hypot(dx, dz);
    // (its side: the camera's right · the way to it)
    this.tmp.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const pan = d > 0.01 ? (this.tmp.x * dx + this.tmp.z * dz) / d : 0;
    if (ev === "tell") tell(d, pan * 0.85, s.k === "hollow" ? 800 : s.k === "moth" ? 600 : 700);
    else voice(s.k, ev, d, pan * 0.85);
  }

  private sparkStep(m: Model, weak: string, on: number, dt: number, cy: number, sw: number, sh: number) {
    const g = m.sparks.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const arr = pos.array as Float32Array;
    const life = g.userData.life as Float32Array;
    const mat = m.sparks.material as PointsMaterial;
    mat.opacity += ((on ? 0.95 : 0) - mat.opacity) * Math.min(1, dt * 6);
    m.sparks.visible = mat.opacity > 0.02;
    if (!m.sparks.visible) return;
    const up = weak === "flare" ? 1.6 : weak === "rhyme" ? -0.35 : weak === "uv" ? 0 : 0.5;
    for (let i = 0; i < SPARKS; i++) {
      life[i] -= dt * (weak === "rhyme" ? 0.5 : 1.4);
      const j = i * 3;
      if (life[i] <= 0) {
        if (!on) {
          arr[j + 1] = -999;
          continue;
        }
        life[i] = 0.4 + Math.random() * 0.6;
        const a = Math.random() * Math.PI * 2;
        const r = sw * (0.3 + Math.random() * 0.4);
        arr[j] = Math.cos(a) * r;
        arr[j + 1] = cy + (Math.random() - 0.5) * sh;
        arr[j + 2] = Math.sin(a) * r;
      } else if (weak === "uv") {
        arr[j] += (Math.random() - 0.5) * 0.12;
        arr[j + 1] += (Math.random() - 0.5) * 0.12;
        arr[j + 2] += (Math.random() - 0.5) * 0.12;
      } else {
        arr[j + 1] += up * dt;
        arr[j] *= 1 + dt * 0.4;
        arr[j + 2] *= 1 + dt * 0.4;
      }
    }
    pos.needsUpdate = true;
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
    const g = new Group();
    g.add(root);
    // the smoke: soft dark puffs round it (turned, billowing — drawOne)
    const puffs: Sprite[] = [];
    for (let i = 0; i < PUFFS; i++) {
      const p = new Sprite(
        new SpriteMaterial({ map: this.smokeTex, color: 0x050507, transparent: true, opacity: 0, depthWrite: false }),
      );
      p.renderOrder = 3;
      g.add(p);
      puffs.push(p);
    }
    // its sparks (its weakness's colour), hidden till it burns
    const sg = new BufferGeometry();
    const pos = new Float32Array(SPARKS * 3).fill(-999);
    sg.setAttribute("position", new BufferAttribute(pos, 3));
    sg.userData.life = new Float32Array(SPARKS);
    const sparks = new Points(
      sg,
      new PointsMaterial({
        color: WEAK_COLOR[WEAK_OF[kind] ?? "beam"],
        size: 0.07,
        map: this.glowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    sparks.frustumCulled = false;
    sparks.visible = false;
    g.add(sparks);
    // the glows on its bones
    const glows: Model["glows"] = [];
    for (const d of GLOWS[kind] ?? []) {
      let bone: Object3D | null = null;
      root.traverse((o) => {
        if (!bone && (o as Bone).isBone && d.bone.test(o.name)) bone = o;
      });
      const sp = new Sprite(
        new SpriteMaterial({
          map: this.glowTex,
          color: d.color,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
      sp.scale.setScalar(d.size);
      sp.renderOrder = 4;
      // (in the creature's own frame — x its nose —, kept on its bone each frame: drawOne)
      const off = new Vector3(...d.off);
      sp.position.set(off.x, kind === "hollow" ? 1.6 : 1.55, off.z);
      g.add(sp);
      glows.push({ s: sp, bone, off });
    }
    return {
      root: g,
      mixer: null,
      actions: new Map(),
      playing: "",
      mats,
      puffs,
      sparks,
      glows,
      roarUntil: 0,
      dieLen: 2,
    };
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
    for (const p of m.puffs) (p.material as Material).dispose();
    m.sparks.geometry.dispose();
    (m.sparks.material as Material).dispose();
    for (const g of m.glows) {
      g.s.removeFromParent();
      (g.s.material as Material).dispose();
    }
    s.model = null;
  }

  /** The Shadowed among them, for the 3D view (it asks each frame): dressed in the dark as the shadowed are */
  readonly bodies = (): Body3[] => {
    const out: Body3[] = [];
    if (this.ctl.level !== 0) return out;
    const now = performance.now();
    for (const s of this.seen.values()) {
      if (s.k !== "shadowed" || OWN_SHADOWED) continue;
      const look = creatureLook(s.sh, this.member(s.c));
      const fade = s.gone !== null ? Math.max(0, 1 - (now - s.gone) / FADE_OUT) : Math.min(1, (now - s.born) / 500);
      const moving = s.speed > 0.3 && s.s !== "strike";
      const state =
        s.s === "gone"
          ? "dissolve"
          : s.s === "strike" || s.s === "lunge"
            ? "strike"
            : s.s === "recoil"
              ? "burning"
              : s.s === "lurk" || s.s === "crouch"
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

/** A soft, uneven smoke blob (a few overlapping blurred discs) */
function smokeTexture(): CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d");
  if (g) {
    let seed = 5;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 14; i++) {
      const x = 64 + (rnd() - 0.5) * 50;
      const y = 64 + (rnd() - 0.5) * 50;
      const r = 18 + rnd() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,.35)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }
  }
  return new CanvasTexture(cv);
}
/** A round glow (bright middle, soft edge) */
function glowTexture(): CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const g = cv.getContext("2d");
  if (g) {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.3, "rgba(255,255,255,.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(cv);
}
