// Plan 137 phase 13 — the face (F9a): the eyes that dart and fix as real ones do, blinks paced by the mood (and a blink
// with a big turn of the eyes), the mouth moving with speech, and expressions by mood on the new shape keys (the brows
// raised, raised at the middle, drawn down; the eyes narrowed or wide; the mouth's corners down; the lips rounded, drawn
// wide, pressed — tools/art/life/build_person.py, from MakeHuman's expression units).
//
// One `Face` a person, stepped each frame: what it gives is the eyes' turn (x + to her left, y + up, rad) and each shape's
// weight by name, for the model (`PersonModel.setExpression`). Seeded: no two people blink or glance alike.

export type FaceMood = "happy" | "sad" | "angry" | "scared" | "surprised" | "tired" | "cold" | "hurt";
export type FaceKey =
  | "blink"
  | "talk"
  | "smile"
  | "browUp"
  | "browInner"
  | "browDown"
  | "squint"
  | "eyesWide"
  | "frown"
  | "lipsRound"
  | "lipsWide"
  | "lipsPress"
  // (plan 173: one eye shut — made at load from blink's one side, look/life-people.ts)
  | "wink";
export const FACE_KEYS: FaceKey[] = [
  "blink",
  "talk",
  "smile",
  "browUp",
  "browInner",
  "browDown",
  "squint",
  "eyesWide",
  "frown",
  "lipsRound",
  "lipsWide",
  "lipsPress",
  "wink",
];
type Shapes = Partial<Record<FaceKey, number>>;

/** Each mood's face at its fullest (the shapes, and the gaze's bias: down when sad or tired). */
export const MOOD_FACE: Record<FaceMood, Shapes & { lookDown?: number; blinkRate?: number }> = {
  happy: { smile: 0.75, squint: 0.25, browUp: 0.12 },
  sad: { browInner: 0.85, frown: 0.55, squint: 0.1, lookDown: 0.18, blinkRate: 0.8 },
  angry: { browDown: 0.9, squint: 0.4, frown: 0.3, lipsPress: 0.35, blinkRate: 0.7 },
  scared: { browInner: 0.6, browUp: 0.55, eyesWide: 0.85, lipsWide: 0.3, talk: 0.1, blinkRate: 1.8 },
  surprised: { browUp: 1, eyesWide: 0.9, talk: 0.35, blinkRate: 0.5 },
  tired: { squint: 0.25, browInner: 0.2, blink: 0.3, lookDown: 0.1, blinkRate: 1.4 },
  cold: { squint: 0.35, browInner: 0.3, lipsPress: 0.6, frown: 0.35, blinkRate: 1.2 },
  hurt: { browDown: 0.55, browInner: 0.6, squint: 0.85, lipsWide: 0.6, frown: 0.3, blinkRate: 1.5 },
};

export interface FaceIn {
  /** where she looks, off her head's facing (rad: yaw + to her left, pitch + up), or none: her eyes wander */
  look?: { yaw: number; pitch: number } | null;
  /** talking now; `level` 0…1 how loud, if the voice is heard (else made up by syllable) */
  speaking?: boolean;
  level?: number;
  /** each mood's share (0…1) */
  mood?: Partial<Record<FaceMood, number>>;
  /** (plan 173) a face held for a photo: a big smile, or a wink (and a smile with it) */
  expr?: "smile" | "wink" | "";
}
export interface FaceOut {
  /** the eyes' turn as `PersonModel.setEyes` takes it: −1…1, x + to her left, y + up (a full turn ~0.6 rad across,
   *  ~0.4 up and down) */
  eyes: [number, number];
  shapes: Record<FaceKey, number>;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Face {
  private t = 0;
  private r: () => number;
  // (the eyes: where they are, where they're going — a saccade is quick: ~25 ms per 10° —, how long they hold there)
  private eye: [number, number] = [0, 0];
  private aim: [number, number] = [0, 0];
  private holdFor = 0.4;
  private blinkT = -1;
  private nextBlink = 2;
  private twice = false;
  // (speech: the syllable now — its jaw and its lips —, its time, a pause between phrases)
  private syl = { t: 0, len: 0.2, jaw: 0, lips: [0, 0, 0] as [number, number, number] };
  private phrase = 2;
  private pause = 0;
  private moodNow: Shapes = {};
  private out: FaceOut = {
    eyes: [0, 0],
    shapes: Object.fromEntries(FACE_KEYS.map((k) => [k, 0])) as FaceOut["shapes"],
  };

  constructor(seed = 0) {
    let a = (seed * 2654435761) >>> 0 || 7;
    this.r = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    this.nextBlink = 1 + 3 * this.r();
  }

  update(dt: number, i: FaceIn): FaceOut {
    this.t += dt;
    const mood = i.mood ?? {};
    // ── the mood's face, eased (a feeling comes over the face in about a third of a second)
    const want: Shapes = {};
    let rate = 1;
    let down = 0;
    for (const [m, w] of Object.entries(mood) as [FaceMood, number][]) {
      if (!w) continue;
      const f = MOOD_FACE[m];
      for (const k of FACE_KEYS) if (f[k]) want[k] = Math.max(want[k] ?? 0, (f[k] as number) * w);
      rate *= 1 + ((f.blinkRate ?? 1) - 1) * w;
      down += (f.lookDown ?? 0) * w;
    }
    const e = 1 - Math.exp(-dt / 0.33);
    for (const k of FACE_KEYS) this.moodNow[k] = (this.moodNow[k] ?? 0) + ((want[k] ?? 0) - (this.moodNow[k] ?? 0)) * e;

    // ── the eyes: a look held where it's asked (small darts about it), else wandering — a fixation 0.3–2.5 s, then a
    // saccade a few degrees away; big ones bring a blink
    this.holdFor -= dt;
    if (this.holdFor <= 0) {
      const spread = i.look ? 0.04 : 0.16;
      const base: [number, number] = i.look ? [i.look.yaw, i.look.pitch] : [0, -down];
      const next: [number, number] = [
        clamp(base[0] + (this.r() - 0.5) * 2 * spread, -0.6, 0.6),
        clamp(base[1] + (this.r() - 0.5) * spread - (i.look ? 0 : down), -0.4, 0.35),
      ];
      const jump = Math.hypot(next[0] - this.aim[0], next[1] - this.aim[1]);
      this.aim = next;
      // (fixations: ~0.3 s reading a face or a thing, longer wandering; quicker when afraid)
      this.holdFor = (i.look ? 0.25 + 0.6 * this.r() : 0.5 + 2 * this.r()) / Math.max(0.6, rate);
      if (jump > 0.3 && this.blinkT < 0 && this.r() < 0.6) this.blinkT = 0;
    }
    // (a look given anew: the eyes go to it at once, as a saccade does)
    if (i.look && Math.hypot(i.look.yaw - this.aim[0], i.look.pitch - this.aim[1]) > 0.12) {
      this.aim = [clamp(i.look.yaw, -0.6, 0.6), clamp(i.look.pitch, -0.4, 0.35)];
      this.holdFor = 0.3;
    }
    // (a saccade: ~500°/s — 8.7 rad/s — at its quickest, along its way)
    {
      const dx = this.aim[0] - this.eye[0];
      const dy = this.aim[1] - this.eye[1];
      const d = Math.hypot(dx, dy);
      const k = d > 1e-9 ? Math.min(1, (8.7 * dt) / d) : 0;
      this.eye[0] += dx * k;
      this.eye[1] += dy * k;
    }

    // ── blinks: every 2–6 s at rest (afraid more, angry or surprised fewer), now and then twice; a blink shuts in
    // ~0.08 s and opens in ~0.15
    this.nextBlink -= dt * rate;
    if (this.nextBlink <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.twice = this.r() < 0.15;
      this.nextBlink = 2 + 4 * this.r();
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const u = this.blinkT;
      blink = u < 0.08 ? u / 0.08 : u < 0.1 ? 1 : Math.max(0, 1 - (u - 0.1) / 0.15);
      if (u > 0.25) {
        if (this.twice) {
          this.twice = false;
          this.blinkT = 0;
        } else this.blinkT = -1;
      }
    }

    // ── speech: syllables ~4.5 a second, each its own jaw and lips (rounded, wide, pressed — a b, an m, a p shuts
    // them), phrases of 1.5–4 s with a breath between; heard, the jaw goes with how loud
    let jaw = 0;
    const lips: [number, number, number] = [0, 0, 0];
    if (i.speaking) {
      if (this.pause > 0) this.pause -= dt;
      else {
        this.phrase -= dt;
        this.syl.t += dt;
        if (this.syl.t >= this.syl.len) {
          this.syl.t = 0;
          this.syl.len = 0.16 + 0.12 * this.r();
          this.syl.jaw = 0.3 + 0.6 * this.r();
          const v = this.r();
          this.syl.lips = v < 0.2 ? [0.8, 0, 0] : v < 0.45 ? [0, 0.7, 0] : v < 0.58 ? [0, 0, 1] : [0, 0.15, 0];
        }
        if (this.phrase <= 0) {
          this.phrase = 1.5 + 2.5 * this.r();
          this.pause = 0.25 + 0.45 * this.r();
        }
        // (the jaw opens and shuts through the syllable; a pressed one shut)
        const u = this.syl.t / this.syl.len;
        const open = Math.sin(Math.PI * u) * this.syl.jaw * (this.syl.lips[2] > 0.5 ? 0.15 : 1);
        jaw = i.level !== undefined ? open * clamp(i.level * 1.6, 0, 1) : open * 0.75;
        for (const k of [0, 1, 2] as const) lips[k] = this.syl.lips[k] * Math.sin(Math.PI * Math.min(1, u * 1.4));
      }
    }

    // ── all of it: the mood's, then what moves over it
    const S = this.out.shapes;
    for (const k of FACE_KEYS) S[k] = this.moodNow[k] ?? 0;
    // (cold: the teeth chattering a little — the jaw quick and small)
    const cold = mood.cold ?? 0;
    S.talk = Math.max(S.talk, jaw) + (cold > 0.3 ? 0.04 * cold * Math.max(0, Math.sin(this.t * 2 * Math.PI * 11)) : 0);
    S.lipsRound = Math.max(S.lipsRound, lips[0]);
    S.lipsWide = Math.max(S.lipsWide, lips[1]);
    S.lipsPress = Math.max(S.lipsPress * (1 - jaw), lips[2]);
    // (a blink over the mood's lids: shut is shut; wide eyes still blink)
    S.blink = Math.max(S.blink, blink);
    if (blink > 0) S.eyesWide *= 1 - blink;
    // (plan 173) a face for the photo, held over all of it — the winking eye stays shut through a blink
    if (i.expr === "smile" || i.expr === "wink") {
      S.smile = Math.max(S.smile, i.expr === "smile" ? 1 : 0.8);
      S.squint = Math.max(S.squint, 0.25);
      S.frown = 0;
      // (the wink is blink's one side: over a blink the two add up — the winking lid shut, never past it)
      if (i.expr === "wink") S.wink = 1 - clamp(S.blink, 0, 1);
    }
    this.out.eyes = [clamp(this.eye[0] / 0.6, -1, 1), clamp(this.eye[1] / 0.4, -1, 1)];
    return this.out;
  }
}
