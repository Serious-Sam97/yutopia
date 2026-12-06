import type * as GroundsModule from "@yutopia/shared/grounds";
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderTarget,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CHOP_AT, FENCE_AT } from "../crime-math";
import { tinted } from "./campus";
import { kitReady, kitThing } from "./crime-props";
import type { ThirdPersonView } from "./view";

// (plan 153 phases 5–6) The chop shop as it's seen, loaded when I'm near it (world/crime.ts): a salvage yard round the
// shut shed — tyre stacks, oil drums, an engine hoist with its chain, a stripped hulk on blocks, two crushed shells, a
// chain-link fence round the yard with its gate swung open, a floodlight on a pole (its lamp glowing — no real light:
// an idle light costs every lit draw) —; Dino's corner by the door: a fire barrel (flames as glowing cones, flickering),
// a folding table with a cash box, a stool, a clamp work lamp; the roll-up door over the shed's opening, rolled up while
// a delivered car's pulled in (the fence NPC's act "open"), the dark inside behind it. Land coords: x, z; y up.

type G = typeof GroundsModule;
const RUST = 0x7a4a2c;
const RUST_D = 0x553220;
const TYRE = 0x1d1d1f;
const STEEL = 0x6f757b;
const DOOR_W = 4.6;
const DOOR_H = 3.5;

export class Crime3 {
  readonly root = new Group();
  private readonly mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 });
  private readonly glow = new MeshBasicMaterial({
    color: 0xffb648,
    transparent: true,
    opacity: 0.75,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly lamp = new MeshBasicMaterial({ color: 0xfff2c8 });
  private readonly dark = new MeshBasicMaterial({ color: 0x050505 });
  private fence: MeshStandardMaterial | null = null;
  private flames: Mesh[] = [];
  private door: Mesh | null = null;
  private doorUp = 0;
  private last = performance.now();
  private dead = false;
  // (plan 170 phase 16) the shed's inside, seen through the door when it's up: the lift, the shelving, a work lamp —
  // a picture of them taken once (the shed's a block: nothing's behind its wall to draw), on the opening's own plane
  private readonly insideMat = new MeshBasicMaterial({ color: 0x050505 });
  private insideShot: WebGLRenderTarget | null = null;
  private dressed = 0;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
  ) {
    this.root.name = "chop-shop";
    this.yard();
    this.corner();
    this.rollUp();
    tp.scene.add(this.root);
  }

  private ground(x: number, z: number): number {
    return this.G.terrainAt(x, z);
  }
  private put(g: BufferGeometry, x: number, z: number, ry = 0, dy = 0): Mesh {
    const m = new Mesh(g, this.mat);
    m.position.set(x, this.ground(x, z) + dy, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    this.root.add(m);
    return m;
  }
  private merged(parts: BufferGeometry[], x: number, z: number, ry = 0, dy = 0): Mesh {
    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return this.put(g, x, z, ry, dy);
  }

  // ── the yard ──
  private yard() {
    const Y = CHOP_AT.yard;
    // tyre stacks: three by the west edge, one leaning
    const tyre = (y: number, tilt = 0) =>
      tinted(
        new TorusGeometry(0.33, 0.12, 8, 18)
          .rotateX(Math.PI / 2)
          .rotateZ(tilt)
          .translate(0, y, 0),
        TYRE,
      );
    for (const [x, z, n] of [
      [Y.x0 + 1.4, Y.z1 - 1.6, 4],
      [Y.x0 + 2.3, Y.z1 - 1.3, 3],
      [Y.x0 + 1.6, Y.z1 - 2.6, 5],
    ] as const)
      this.merged(
        Array.from({ length: n }, (_, i) => tyre(0.12 + i * 0.24)),
        x,
        z,
      );
    this.merged(
      [tinted(new TorusGeometry(0.33, 0.12, 8, 18).translate(0, 0.42, 0), TYRE)],
      Y.x0 + 2.6,
      Y.z1 - 2.4,
      0.6,
    );
    // oil drums: a cluster by the shed's east corner, one on its side
    const drum = (c: number) => tinted(new CylinderGeometry(0.29, 0.29, 0.88, 14).translate(0, 0.44, 0), c);
    for (const [x, z, c] of [
      [Y.x1 - 1.2, Y.z1 - 1.0, 0x2e4f7a],
      [Y.x1 - 1.85, Y.z1 - 1.1, RUST],
      [Y.x1 - 1.45, Y.z1 - 1.7, 0x3d5a2e],
    ] as const)
      this.merged(
        [drum(c), tinted(new TorusGeometry(0.29, 0.02, 4, 14).rotateX(Math.PI / 2).translate(0, 0.6, 0), RUST_D)],
        x,
        z,
      );
    this.merged(
      [
        drum(RUST)
          .rotateZ(Math.PI / 2)
          .translate(0.44, 0.29 - 0.44 + 0.0, 0),
      ],
      Y.x1 - 2.6,
      Y.z1 - 2.2,
      0.8,
      0,
    );
    // an engine hoist: an A-frame on casters, its boom out, a chain down to a hook
    const hoist: BufferGeometry[] = [
      tinted(new BoxGeometry(0.1, 0.1, 1.6).translate(-0.4, 0.08, 0), 0xb8352a),
      tinted(new BoxGeometry(0.1, 0.1, 1.6).translate(0.4, 0.08, 0), 0xb8352a),
      tinted(new BoxGeometry(0.9, 0.1, 0.1).translate(0, 0.08, -0.75), 0xb8352a),
      tinted(new BoxGeometry(0.12, 1.9, 0.12).translate(0, 1.0, -0.72), 0xb8352a),
      tinted(new BoxGeometry(0.1, 0.1, 1.5).rotateX(-0.35).translate(0, 1.9, -0.05), 0xb8352a),
      tinted(new CylinderGeometry(0.05, 0.05, 0.9, 8).rotateX(0.5).translate(0, 1.3, -0.4), STEEL),
      tinted(new BoxGeometry(0.02, 0.7, 0.02).translate(0, 1.85, 0.62), 0x3a3a3a),
      tinted(new TorusGeometry(0.06, 0.015, 4, 10, Math.PI * 1.4).translate(0, 1.47, 0.62), STEEL),
    ];
    this.merged(hoist, Y.x0 + 6.5, Y.z1 - 2.2, 0.2);
    // the stripped hulk on blocks: a body, its cabin, no wheels, its bonnet gone
    const hulk: BufferGeometry[] = [
      tinted(new BoxGeometry(1.8, 0.55, 4.2).translate(0, 0.72, 0), 0x6d7368),
      tinted(new BoxGeometry(1.6, 0.5, 2.0).translate(0, 1.24, -0.25), 0x5e645a),
      tinted(new BoxGeometry(1.5, 0.42, 1.7).translate(0, 1.24, -0.25), 0x1c1f22),
      tinted(new BoxGeometry(0.4, 0.42, 0.4).translate(-0.6, 0.21, 1.3), 0x8a8a84),
      tinted(new BoxGeometry(0.4, 0.42, 0.4).translate(0.6, 0.21, 1.3), 0x8a8a84),
      tinted(new BoxGeometry(0.4, 0.42, 0.4).translate(-0.6, 0.21, -1.3), 0x8a8a84),
      tinted(new BoxGeometry(0.4, 0.42, 0.4).translate(0.6, 0.21, -1.3), 0x8a8a84),
      tinted(new BoxGeometry(1.5, 0.3, 1.0).translate(0, 0.62, 1.55), 0x2a2622),
    ];
    this.merged(hulk, Y.x1 - 4.2, Y.z0 + 3.4, 1.35);
    // two crushed shells: flattened, rusted, one on the other
    const shell = (h: number, c: number, y: number, r: number) =>
      tinted(new BoxGeometry(1.75, h, 4.0).rotateY(r).translate(0, y, 0), c);
    this.merged(
      [
        shell(0.5, RUST, 0.25, 0),
        shell(0.42, 0x4d5560, 0.72, 0.12),
        tinted(new BoxGeometry(1.2, 0.2, 1.4).translate(0.1, 1.03, -0.3), RUST_D),
      ],
      Y.x0 + 3.0,
      Y.z0 + 3.2,
      0.2,
    );
    this.merged([shell(0.55, 0x6a3b2b, 0.27, 0)], Y.x0 + 5.7, Y.z0 + 2.4, -0.25);
    // the chain-link fence round the yard (its north side and two flanks), the gate swung open on the track side
    this.chainLink();
    // the floodlight: a pole by the shed's west corner, its lamp tipped down onto the yard
    const pole: BufferGeometry[] = [
      tinted(new CylinderGeometry(0.07, 0.09, 6, 8).translate(0, 3, 0), 0x4a4d50),
      tinted(new BoxGeometry(0.8, 0.08, 0.08).translate(0.3, 5.9, 0), 0x4a4d50),
      tinted(new BoxGeometry(0.5, 0.32, 0.22).rotateX(-0.5).translate(0.55, 5.75, -0.1), 0x2c2e30),
    ];
    const px = CHOP_AT.door.x - 7.2;
    const pz = Y.z1 - 0.4;
    this.merged(pole, px, pz, 0);
    const lens = new Mesh(new PlaneGeometry(0.42, 0.24), this.lamp);
    lens.position.set(px + 0.55, this.ground(px, pz) + 5.66, pz - 0.22);
    lens.rotation.x = Math.PI - 0.5 + Math.PI / 2;
    this.root.add(lens);
    // (its glow: a soft additive disc round the lamp)
    const halo = new Mesh(new SphereGeometry(0.5, 10, 8), this.glow);
    halo.position.copy(lens.position);
    halo.scale.set(1, 0.6, 1);
    this.root.add(halo);
  }

  private chainLink() {
    const Y = CHOP_AT.yard;
    const posts: BufferGeometry[] = [];
    const runs: { x0: number; z0: number; x1: number; z1: number }[] = [
      { x0: Y.x0, z0: Y.z0, x1: Y.x1 - 6, z1: Y.z0 },
      { x0: Y.x0, z0: Y.z0, x1: Y.x0, z1: Y.z1 },
      { x0: Y.x1, z0: Y.z0 + 5, x1: Y.x1, z1: Y.z1 },
    ];
    // (the mesh itself: a cut-out diamond pattern on a plane, no sorting)
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const c2 = cv.getContext("2d");
    if (c2) {
      c2.strokeStyle = "#b9bfc4";
      c2.lineWidth = 3;
      c2.beginPath();
      c2.moveTo(0, 32);
      c2.lineTo(32, 0);
      c2.lineTo(64, 32);
      c2.lineTo(32, 64);
      c2.closePath();
      c2.stroke();
    }
    const tex = new CanvasTexture(cv);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    this.fence = new MeshStandardMaterial({
      map: tex,
      alphaTest: 0.5,
      transparent: false,
      side: DoubleSide,
      roughness: 0.6,
      metalness: 0.5,
    });
    for (const r of runs) {
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0);
      const n = Math.max(1, Math.round(len / 2.5));
      for (let i = 0; i <= n; i++) {
        const x = r.x0 + ((r.x1 - r.x0) * i) / n;
        const z = r.z0 + ((r.z1 - r.z0) * i) / n;
        posts.push(tinted(new CylinderGeometry(0.035, 0.035, 2.1, 6).translate(x, this.ground(x, z) + 1.05, z), STEEL));
      }
      const m = new Mesh(new PlaneGeometry(len, 1.9), this.fence);
      const mx = (r.x0 + r.x1) / 2;
      const mz = (r.z0 + r.z1) / 2;
      m.position.set(mx, this.ground(mx, mz) + 1.05, mz);
      m.rotation.y = -Math.atan2(r.z1 - r.z0, r.x1 - r.x0);
      // (its pattern tiled along the run: the uvs scaled)
      const uv = m.geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (len / 0.5), uv.getY(i) * 4);
      this.root.add(m);
    }
    // the posts and the gate: two leaves swung open by the east end of the north run
    const gx = Y.x1 - 6;
    const g: BufferGeometry[] = [...posts];
    for (const [ox, a] of [
      [0, -1.1],
      [6, 1.1 + Math.PI],
    ] as const) {
      const leaf = new BoxGeometry(2.9, 1.8, 0.04).translate(1.45, 0.95, 0).rotateY(a);
      g.push(tinted(leaf.translate(gx + ox, this.ground(gx + ox, Y.z0), Y.z0), 0x8b9196));
    }
    const m = new Mesh(mergeGeometries(g, false), this.mat);
    for (const p of g) p.dispose();
    m.castShadow = m.receiveShadow = true;
    this.root.add(m);
  }

  // ── Dino's corner: the fire barrel, a folding table with the cash box, a stool, a clamp lamp ──
  private corner() {
    const fx = FENCE_AT.x + 1.1;
    const fz = FENCE_AT.y - 0.9;
    const barrel: BufferGeometry[] = [
      tinted(new CylinderGeometry(0.3, 0.29, 0.9, 14, 1, true).translate(0, 0.45, 0), RUST),
      tinted(new TorusGeometry(0.3, 0.02, 4, 14).rotateX(Math.PI / 2).translate(0, 0.3, 0), RUST_D),
      tinted(new TorusGeometry(0.3, 0.02, 4, 14).rotateX(Math.PI / 2).translate(0, 0.62, 0), RUST_D),
      tinted(new CylinderGeometry(0.28, 0.28, 0.04, 14).translate(0, 0.55, 0), 0x2b1a10),
    ];
    // (holes punched round it: the fire seen through them)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      barrel.push(
        tinted(
          new BoxGeometry(0.06, 0.06, 0.02).rotateY(-a).translate(Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3),
          0xff8a2a,
        ),
      );
    }
    this.merged(barrel, fx, fz);
    const y0 = this.ground(fx, fz);
    for (let i = 0; i < 4; i++) {
      const f = new Mesh(new ConeGeometry(0.12 + (i % 2) * 0.05, 0.5, 7, 1, true), this.glow);
      f.position.set(fx + Math.cos(i * 1.7) * 0.1, y0 + 0.82, fz + Math.sin(i * 1.7) * 0.1);
      this.root.add(f);
      this.flames.push(f);
    }
    // the folding table: a top on crossed legs; the cash box and a lantern on it
    const tx = FENCE_AT.x - 1.3;
    const tz = FENCE_AT.y - 0.6;
    const table: BufferGeometry[] = [
      tinted(new BoxGeometry(1.1, 0.04, 0.6).translate(0, 0.74, 0), 0x6d6a62),
      tinted(new BoxGeometry(0.04, 0.95, 0.04).rotateZ(0.6).translate(-0.3, 0.37, -0.25), 0x3a3d42),
      tinted(new BoxGeometry(0.04, 0.95, 0.04).rotateZ(-0.6).translate(-0.3, 0.37, -0.25), 0x3a3d42),
      tinted(new BoxGeometry(0.04, 0.95, 0.04).rotateZ(0.6).translate(0.3, 0.37, 0.25), 0x3a3d42),
      tinted(new BoxGeometry(0.04, 0.95, 0.04).rotateZ(-0.6).translate(0.3, 0.37, 0.25), 0x3a3d42),
      tinted(new BoxGeometry(0.3, 0.12, 0.2).translate(0.2, 0.82, 0), 0x2b4a3a),
      tinted(new BoxGeometry(0.31, 0.02, 0.21).translate(0.2, 0.89, 0), 0xa89060),
      tinted(new BoxGeometry(0.075, 0.02, 0.15).translate(-0.15, 0.77, 0.05), 0x5f7d4e),
      tinted(new BoxGeometry(0.075, 0.02, 0.15).rotateY(0.4).translate(-0.25, 0.79, -0.05), 0x5f7d4e),
    ];
    this.merged(table, tx, tz, 0.1);
    // a stool by it
    const stool: BufferGeometry[] = [
      tinted(new CylinderGeometry(0.18, 0.18, 0.05, 12).translate(0, 0.62, 0), 0x6b4a2e),
    ];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      stool.push(
        tinted(
          new CylinderGeometry(0.02, 0.025, 0.62, 6).translate(Math.cos(a) * 0.12, 0.31, Math.sin(a) * 0.12),
          0x3a3d42,
        ),
      );
    }
    this.merged(stool, tx + 0.9, tz + 0.5);
    // the clamp work lamp on the table's edge: an arm, a shade, its bulb glowing
    const lamp: BufferGeometry[] = [
      tinted(new BoxGeometry(0.04, 0.4, 0.04).rotateZ(0.3).translate(-0.48, 0.95, 0.2), 0x2c2e30),
      tinted(new ConeGeometry(0.1, 0.14, 12, 1, true).rotateZ(2.4).translate(-0.4, 1.12, 0.2), 0x9a2a22),
    ];
    this.merged(lamp, tx, tz, 0.1);
    const bulb = new Mesh(new SphereGeometry(0.04, 8, 6), this.lamp);
    bulb.position.set(tx - 0.37, this.ground(tx, tz) + 1.1, tz + 0.2);
    this.root.add(bulb);
  }

  // ── the roll-up door over the shed's opening; the dark inside behind it ──
  private rollUp() {
    const { x, z } = CHOP_AT.door;
    const y = this.ground(x, z);
    const inside = new Mesh(new PlaneGeometry(DOOR_W, DOOR_H), this.insideMat);
    inside.position.set(x, y + DOOR_H / 2, z + 0.04);
    inside.rotation.y = Math.PI;
    this.root.add(inside);
    // (the slats: ribbed steel, its bottom rail, two guide rails either side)
    const slats: BufferGeometry[] = [];
    for (let i = 0; i < 14; i++)
      slats.push(
        tinted(
          new BoxGeometry(DOOR_W, DOOR_H / 14 - 0.015, 0.04).translate(0, -(i + 0.5) * (DOOR_H / 14), 0),
          i % 2 ? 0x8c9399 : 0x7d848a,
        ),
      );
    slats.push(tinted(new BoxGeometry(DOOR_W + 0.02, 0.06, 0.07).translate(0, -DOOR_H + 0.03, 0), 0x3a3d42));
    const g = mergeGeometries(slats, false);
    for (const s of slats) s.dispose();
    const door = new Mesh(g, this.mat);
    door.position.set(x, y + DOOR_H, z - 0.02);
    door.castShadow = door.receiveShadow = true;
    this.root.add(door);
    this.door = door;
    const rails: BufferGeometry[] = [
      tinted(new BoxGeometry(0.1, DOOR_H + 0.3, 0.1).translate(-DOOR_W / 2 - 0.05, (DOOR_H + 0.3) / 2, 0), 0x3a3d42),
      tinted(new BoxGeometry(0.1, DOOR_H + 0.3, 0.1).translate(DOOR_W / 2 + 0.05, (DOOR_H + 0.3) / 2, 0), 0x3a3d42),
      tinted(new BoxGeometry(DOOR_W + 0.3, 0.4, 0.4).translate(0, DOOR_H + 0.25, 0.05), 0x4a4d50),
    ];
    this.merged(rails, x, z - 0.03);
  }

  /** (plan 170 phase 16) The kit's in: Dino's wares on his table — a watch, a phone, a ring box and a chain —, and
   *  the shed's inside pictured for the opening. Once. */
  private dress() {
    this.dressed = kitReady();
    const tx = FENCE_AT.x - 1.3;
    const tz = FENCE_AT.y - 0.6;
    const y = this.ground(tx, tz) + 0.762;
    for (const [name, dx, dz, ry] of [
      ["watch", -0.36, -0.14, 0.4],
      ["phone", 0.02, -0.16, -0.5],
      ["jewellery", -0.3, 0.12, 0.2],
    ] as const) {
      const o = kitThing(name);
      if (!o) continue;
      o.position.set(tx + dx, y, tz + dz);
      o.rotation.y = ry;
      this.root.add(o);
    }
    // the inside: a room the opening's size and 7 m deep, lit by its own lamp, seen from 7 m out in the yard
    const lift = kitThing("lift");
    const shelf = kitThing("shelf");
    if (!lift || !shelf) return;
    const sc = new Scene();
    const wall = new MeshStandardMaterial({ color: 0x3b3d3f, roughness: 0.9 });
    const floor = new MeshStandardMaterial({ color: 0x56544f, roughness: 0.95 });
    const W = DOOR_W + 2.4;
    const D = 7;
    const H = DOOR_H + 0.8;
    const geos: BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, x: number, yy: number, z: number, m: MeshStandardMaterial) => {
      const g = new BoxGeometry(w, h, d);
      geos.push(g);
      const me = new Mesh(g, m);
      me.position.set(x, yy, z);
      sc.add(me);
    };
    box(W, 0.1, D, 0, -0.05, D / 2, floor);
    box(W, H, 0.1, 0, H / 2, D, wall);
    box(0.1, H, D, -W / 2, H / 2, D / 2, wall);
    box(0.1, H, D, W / 2, H / 2, D / 2, wall);
    box(W, 0.1, D, 0, H, D / 2, wall);
    // (an oil stain under the lift, the wall's stripe)
    box(2.2, 0.012, 3.2, 0.1, 0.006, 3.2, new MeshStandardMaterial({ color: 0x2a2826, roughness: 0.6 }));
    box(W, 0.5, 0.02, 0, 1.2, D - 0.06, new MeshStandardMaterial({ color: 0x8a6a1e, roughness: 0.8 }));
    lift.position.set(0, 0, 3.2);
    sc.add(lift);
    shelf.position.set(-1.9, 0, D - 0.1);
    shelf.rotation.y = Math.PI;
    sc.add(shelf);
    const drawer = kitThing("drawer");
    if (drawer) {
      drawer.position.set(2.4, 0.9, D - 0.5);
      drawer.rotation.y = Math.PI;
      sc.add(drawer);
      box(0.9, 0.9, 0.6, 2.4, 0.45, D - 0.45, new MeshStandardMaterial({ color: 0x4b3a26, roughness: 0.85 }));
    }
    const bulbG = new SphereGeometry(0.07, 10, 8);
    geos.push(bulbG);
    const bulb = new Mesh(bulbG, this.lamp);
    bulb.position.set(0.6, H - 0.7, 2.6);
    sc.add(bulb);
    const pl = new PointLight(0xffd9a0, 60, 14, 1.6);
    pl.position.copy(bulb.position);
    sc.add(pl, new HemisphereLight(0x8a94a0, 0x2a2622, 0.5));
    const cam = new PerspectiveCamera((2 * Math.atan(DOOR_H / 2 / 7) * 180) / Math.PI, DOOR_W / DOOR_H, 0.1, 40);
    cam.position.set(0, DOOR_H / 2, -7);
    cam.lookAt(0, DOOR_H / 2, 0);
    const rt = new WebGLRenderTarget(736, 560);
    const r = this.tp.renderer;
    const was = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.clear();
    r.render(sc, cam);
    r.setRenderTarget(was);
    for (const g of geos) g.dispose();
    for (const m of [wall, floor]) m.dispose();
    this.insideShot = rt;
    this.insideMat.map = rt.texture;
    this.insideMat.color.set(0xffffff);
    this.insideMat.needsUpdate = true;
  }

  /** A frame: the flames flicker; the door rolls up while `open` (the fence's act), down again after. */
  frame(open: boolean) {
    if (this.dead) return;
    if (!this.dressed && kitReady()) this.dress();
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const t = now / 1000;
    for (const [i, f] of this.flames.entries()) {
      const k = 0.75 + 0.25 * Math.sin(t * (9 + i * 2.3) + i) * Math.sin(t * 5.1 + i * 0.7);
      f.scale.set(0.9 + 0.2 * k, 0.7 + 0.6 * k, 0.9 + 0.2 * k);
    }
    this.glow.opacity = 0.6 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3);
    const want = open ? 1 : 0;
    this.doorUp += (want - this.doorUp) * (1 - Math.exp(-dt * 2.2));
    if (this.door) {
      const { x, z } = CHOP_AT.door;
      // (rolled up into its drum: the slats shrink up into the top)
      const k = Math.max(0.03, 1 - this.doorUp);
      this.door.scale.y = k;
      this.door.position.y = this.ground(x, z) + DOOR_H;
    }
  }

  dispose() {
    this.dead = true;
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.mat.dispose();
    this.glow.dispose();
    this.lamp.dispose();
    this.dark.dispose();
    this.insideMat.dispose();
    this.insideShot?.dispose();
    this.fence?.map?.dispose();
    this.fence?.dispose();
  }
}
