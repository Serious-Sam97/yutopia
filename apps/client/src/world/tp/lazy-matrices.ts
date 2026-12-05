// The scene's matrices made again only where something moved (Low and Lowest: the CPU's the
// limit there). three's own pass composes every object's matrix from its position, turn and
// scale and multiplies it into its parent's, every frame, ~9000 of them — most never move
// (the campus, the Grounds, the floors, the parked cars). Here each keeps what its matrix was
// made from; one whose inputs, matrix and parent are as they were is left as it is. The same
// matrices as three's, at a few compares an object — and a still model (view.stillModel:
// nothing on it moves) that hasn't moved isn't looked into at all.
//
// Plan 164 phase 7 — the quiet parts. The compares themselves were the cost left: the town round me is ~3,500
// objects, each a few cache lines from the last, 0.7 ms of the walk's 1.4 on High (×2.7 on an M1) — and in two
// seconds one of them moved. So under a root told to be `quiet`, a group of many children (a "thin" one: the
// Grounds, the town's props, a district) doesn't look into them all each pass: only the ones something moved in
// lately, the thin ones among them (each takes its own turns), and a quarter of the rest in turn — all of that
// quarter, whatever's in it. A child nothing moved in for thirty looks is left to its turn. What that costs:
// something that starts to move in a child left alone shows it up to three frames late, once — then it's looked
// into every frame till it's still. A thing added shows at once (`add` says so: it has no matrix yet).
import { Box3, type Matrix4, Object3D, type Quaternion, type Vector3 } from "three";

const base = Object3D.prototype.updateMatrixWorld;

/** Under a quiet root, a group of this many children or more takes them in turns… */
const THIN = 8;
/** …a child left to its turn after this many looks with nothing moved in it… */
const STILL = 30;
/** …one pass in this many (a power of two). */
const EVERY = 4;

// what an object's world matrix was made from (kept on it: one lookup, then the same shape for all)
class Kept {
  /** position, quaternion, scale — or, set by hand (not auto), the matrix */
  k: Float64Array;
  /** bumped each time its world matrix is made again (its children compare theirs) */
  v = 1;
  /** the parent it was made under, and that parent's `v` then */
  parent: Object3D | null = null;
  pv = -1;
  /** a still model's root (`seal`) */
  sealed = false;
  /** a quiet root (`quiet`), or under one */
  qroot = false;
  quiet = false;
  /** a thin one's: the children looked into every pass (till they're still), and whose turn it is */
  hot: Set<Object3D> | null = null;
  turn = 0;
  /** as a thin one's child: looks since anything under it moved, and the pass it was last looked into */
  still = 0;
  seen = 0;
  /** its world box (`gather`), as of world matrix `boxV`; null: its bounds can't be trusted */
  box: Box3 | null = null;
  boxV = 0;
  constructor(
    readonly o: Object3D,
    readonly p: Vector3,
    readonly q: Quaternion,
    readonly s: Vector3,
    readonly kids: Object3D[],
    /** a kind with its own pass (a camera, a skinned mesh) or a pivot: three's own, as it would */
    readonly own: boolean,
  ) {
    this.k = new Float64Array(o.matrixAutoUpdate ? 10 : 16);
  }
}

type Lz = Object3D & { _lz?: Kept; pivot?: unknown };

/** What the pass also gathers, on the way (tp/view.ts's below-cull): under `root`, every shown mesh
 *  and line whose world box's top is under `below` — into `out`, each thing then its box. */
export interface Gather {
  root: Object3D;
  below: number;
  out: (Object3D | Box3)[];
}
let G: Gather | null = null;
/** matrices made again so far (did anything under a child move?), and the pass's number */
let moved = 0;
let pass = 0;

/** `scene`'s world matrices as three's `updateMatrixWorld()` would make them. */
export function lazyMatrices(root: Object3D, gather: Gather | null = null) {
  G = gather;
  pass++;
  try {
    step(root as Lz, false, false);
  } finally {
    G = null;
  }
}

/** A still model's root: while it doesn't move, nothing under it is looked at (view.stillModel). */
export function seal(root: Object3D) {
  const c = kept(root as Lz);
  c.sealed = true;
  c.pv = -3; // (looked into once more: what was merged into it is new)
}

/** A part of the scene that mostly stands still (the town round me): its groups of many children take them in
 *  turns — see the top of this file. */
export function quiet(root: Object3D) {
  const c = kept(root as Lz);
  c.qroot = true;
  root.traverse((o) => {
    const k = (o as Lz)._lz;
    if (k) k.quiet = true;
  });
}

// a thing added: it has no matrix yet, or had another parent's — looked into on the next pass, by every thin one
// over it (up to the first group no pass has seen: whoever added that one said so already)
const add0 = Object3D.prototype.add;
Object3D.prototype.add = function (this: Object3D, ...xs: Object3D[]) {
  add0.apply(this, xs);
  const hot = (this as Lz)._lz?.hot;
  if (hot) for (const x of xs) hot.add(x);
  for (let x = this as Lz, p = this.parent as Lz | null; p; x = p, p = p.parent as Lz | null) {
    const k = p._lz;
    if (!k) break;
    k.hot?.add(x);
  }
  return this;
};

function kept(o: Lz): Kept {
  let c = o._lz;
  if (!c) {
    c = new Kept(o, o.position, o.quaternion, o.scale, o.children, o.updateMatrixWorld !== base || !!o.pivot);
    o._lz = c;
  }
  return c;
}

function step(o: Lz, gathering: boolean, whole: boolean) {
  const c = kept(o);
  const parent = o.parent as Lz | null;
  const pk = parent?._lz;
  let changed = o.matrixWorldNeedsUpdate || c.parent !== parent || (pk ? c.pv !== pk.v : parent !== null);
  const k = c.k;
  if (o.matrixAutoUpdate) {
    const p = c.p;
    const q = c.q;
    const s = c.s;
    if (k.length !== 10) {
      c.k = new Float64Array(10);
      return step(o, gathering, whole);
    }
    if (
      changed ||
      k[0] !== p.x ||
      k[1] !== p.y ||
      k[2] !== p.z ||
      k[3] !== q.x ||
      k[4] !== q.y ||
      k[5] !== q.z ||
      k[6] !== q.w ||
      k[7] !== s.x ||
      k[8] !== s.y ||
      k[9] !== s.z
    ) {
      k[0] = p.x;
      k[1] = p.y;
      k[2] = p.z;
      k[3] = q.x;
      k[4] = q.y;
      k[5] = q.z;
      k[6] = q.w;
      k[7] = s.x;
      k[8] = s.y;
      k[9] = s.z;
      o.updateMatrix();
      changed = true;
    }
  } else {
    // (its matrix set by hand: three multiplied it in every frame)
    const e = o.matrix.elements;
    if (k.length !== 16) {
      c.k = new Float64Array(16);
      return step(o, gathering, whole);
    }
    if (!changed)
      for (let i = 0; i < 16; i++)
        if (k[i] !== e[i]) {
          changed = true;
          break;
        }
    if (changed) k.set(e);
  }
  if (changed || c.v === 1) {
    if (o.matrixWorldAutoUpdate) {
      if (parent === null) o.matrixWorld.copy(o.matrix);
      else o.matrixWorld.multiplyMatrices(parent.matrixWorld, o.matrix as Matrix4);
    }
    o.matrixWorldNeedsUpdate = false;
    if (c.parent !== parent || c.v === 1) c.quiet = c.qroot || !!pk?.quiet;
    c.parent = parent;
    c.pv = pk ? pk.v : -1;
    c.v++;
    moved++;
    changed = true;
  } else if (c.sealed) return;
  if (gathering) {
    if (!o.visible) gathering = false;
    else if ((o as { isMesh?: boolean }).isMesh || (o as { isLine?: boolean }).isLine) {
      if (c.boxV !== c.v) {
        c.boxV = c.v;
        c.box = boxOf(o, c.box);
      }
      const b = c.box;
      if (b && b.max.y <= (G as Gather).below) (G as Gather).out.push(o, b);
    }
  }
  const kids = c.kids;
  const n = kids.length;
  // (a thin one, itself as it was, not in a turn that takes all of it: its children in turns)
  if (c.quiet && n >= THIN && !changed) return turns(o, c, gathering, whole);
  for (let i = 0; i < n; i++) {
    const x = kids[i] as Lz;
    const xk = x._lz;
    if (xk ? xk.own : x.updateMatrixWorld !== base || !!x.pivot) {
      // (three's own: forced when this one moved, as three would — and a version for its children)
      x.updateMatrixWorld(c.v !== (xk?.pv ?? -2));
      const xc = kept(x);
      xc.pv = c.v;
      xc.parent = o;
      // (three's own way: whether it moved isn't known here)
      moved++;
    } else step(x, gathering || (G !== null && x === G.root && x.visible), whole);
  }
}

// A thin one's children: this pass's quarter of them — each whole, but a thin one, which takes its own turns —
// then the ones kept in hand. In a turn that takes all of it (`whole`: it's under a child on its turn — it won't be
// back for three passes), every one of them, thin ones too: still one by one, so what moved in it is kept in hand
// when its parent is (else it would wait its turn here a second time).
function turns(o: Lz, c: Kept, gathering: boolean, whole: boolean) {
  const kids = c.kids;
  const n = kids.length;
  let hot = c.hot;
  if (!hot) {
    // (the first time: all of them, till each is known still)
    hot = new Set(kids);
    c.hot = hot;
  }
  if (whole) {
    for (let i = 0; i < n; i++) look(o, c, hot, kids[i] as Lz, gathering, true, true);
    return;
  }
  c.turn = (c.turn + 1) & (EVERY - 1);
  for (let i = c.turn; i < n; i += EVERY) look(o, c, hot, kids[i] as Lz, gathering, true);
  for (const x of hot) {
    if (x.parent !== o) hot.delete(x);
    else if ((x as Lz)._lz?.seen !== pass) look(o, c, hot, x as Lz, gathering, false);
  }
}

// One child of a thin one looked into, and whether it's kept in hand: something moved in it within the last
// STILL looks, it's thin itself, it's three's own kind, or it gave the gather something (that list is every
// frame's: one left to its turn must have had nothing for it — and one shown again since, or with the floor gone
// up, is gathered on its turn: a few frames drawn though my floor hides it).
function look(o: Lz, c: Kept, hot: Set<Object3D>, x: Lz, gathering: boolean, whole: boolean, through = false) {
  let xk = x._lz;
  if (xk ? xk.own : x.updateMatrixWorld !== base || !!x.pivot) {
    x.updateMatrixWorld(c.v !== (xk?.pv ?? -2));
    xk = kept(x);
    xk.pv = c.v;
    xk.parent = o;
    xk.seen = pass;
    moved++;
    hot.add(x);
    return;
  }
  const thin = !!xk?.quiet && x.children.length >= THIN;
  const g = gathering || (G !== null && x === G.root && x.visible);
  const before = moved;
  const outAt = g ? (G as Gather).out.length : 0;
  step(x, g, whole && (through || !thin));
  xk = x._lz as Kept;
  xk.seen = pass;
  if (moved !== before) xk.still = 0;
  else if (xk.still < STILL) xk.still++;
  let keep = xk.still < STILL || (xk.quiet && x.children.length >= THIN);
  if (g && x.visible) {
    if ((G as Gather).out.length !== outAt) keep = true;
  }
  if (keep) hot.add(x);
  else hot.delete(x);
}

// (as tp/view.ts's stillBox: none for what three doesn't cull by its box — particles, sprites,
// instances, skinned or unculled meshes —, their points move without the box knowing)
function boxOf(o: Object3D, into: Box3 | null): Box3 | null {
  let ok = true;
  o.traverse((x) => {
    const d = x as Object3D & {
      isMesh?: boolean;
      isLine?: boolean;
      isPoints?: boolean;
      isSprite?: boolean;
      isInstancedMesh?: boolean;
      isSkinnedMesh?: boolean;
    };
    if (d.isPoints || d.isSprite || d.isInstancedMesh || d.isSkinnedMesh) ok = false;
    else if ((d.isMesh || d.isLine) && !d.frustumCulled) ok = false;
  });
  if (!ok) return null;
  const b = (into ?? new Box3()).setFromObject(o);
  return b.isEmpty() ? null : b;
}
