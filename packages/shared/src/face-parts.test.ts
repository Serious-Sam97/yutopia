// Plan 139 — the face's code with the parts' axes after it: old codes read as they did, new ones round-trip, the age and
// firmness kept to one digit; the parts and premades within their regions and reaches.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FACE_AXES, FACE_AXES_V1, FACE_RE, FACE_REACH, faceCode, faceGenes, faceOf } from "./avatar.ts";
import { FACE_PARTS, PREMADE_PARTS, premadeFace, premadeFaces } from "./face-parts.ts";

test("a 24-number code (plan 131's) reads as it did and writes itself back", () => {
  const code = [...Array.from({ length: FACE_AXES_V1 }, (_, i) => (i % 19) - 9), 4, -3].join(",");
  assert.ok(FACE_RE.test(code));
  const g = faceOf({ face: code }, 1);
  assert.equal(g.fNoseW, -9 * 0.15);
  assert.equal(g.old, 4 / 9);
  assert.ok(Math.abs(g.muscle - -0.3) < 1e-9);
  for (const k of FACE_AXES.slice(FACE_AXES_V1)) assert.equal(g[k], 0, k);
  assert.equal(faceCode(g), code);
});

test("the parts' axes come after the age and firmness, trailing zeros left off", () => {
  const g = premadeFace({ fNoseW: 0.3, fEarPoint: 1.5 }, { old: 1 / 9, muscle: 0.2 });
  const code = faceCode(g);
  const n = code.split(",").map(Number);
  assert.equal(n[FACE_AXES_V1], 1);
  assert.equal(n[FACE_AXES_V1 + 1], 2);
  assert.equal(n[FACE_AXES_V1 + 2 + FACE_AXES.indexOf("fEarPoint") - FACE_AXES_V1], 10);
  assert.equal(n.length, FACE_AXES_V1 + 2 + FACE_AXES.indexOf("fEarPoint") - FACE_AXES_V1 + 1);
  assert.ok(FACE_RE.test(code));
  assert.equal(faceCode(faceOf({ face: code }, 0)), code);
});

test("every axis at its reach fits the code and the check; past it is kept to it", () => {
  const far: Record<string, number> = { old: 1, muscle: -0.9 };
  for (const k of FACE_AXES) far[k] = FACE_REACH[k] * 0.15 * (k.length % 2 ? 1 : -1);
  const code = faceCode(far);
  assert.ok(FACE_RE.test(code), code);
  assert.equal(code.split(",").length, FACE_AXES.length + 2);
  const over = faceCode({ fEyeSpacing: 9 });
  assert.equal(faceOf({ face: over }, 0).fEyeSpacing, FACE_REACH.fEyeSpacing * 0.15);
});

test("the age and firmness stay one digit: a code saying 99 is refused, and read in their range anyway", () => {
  const zeros = Array(FACE_AXES_V1).fill(0);
  assert.equal(FACE_RE.test([...zeros, 99, 99].join(",")), false);
  assert.equal(FACE_RE.test([...zeros, 9, -9].join(",")), true);
  const g = faceOf({ face: [...zeros, 99, -99].join(",") }, 0);
  assert.equal(g.old, 1);
  assert.equal(g.muscle, -0.9);
});

test("a seed's first 22 axes, age and firmness are drawn first: the parts' axes come after, within half their reach", () => {
  for (let s = 0; s < 200; s++) {
    const g = faceGenes(s);
    for (const k of FACE_AXES.slice(FACE_AXES_V1)) assert.ok(Math.abs(g[k]) <= FACE_REACH[k] * 0.15 * 0.5 + 1e-9, k);
    assert.ok(FACE_RE.test(faceCode(g)));
  }
});

test("each part only moves its own region, within reach; each premade is one of each part, twenty a gender", () => {
  const seen = new Map<string, string>();
  for (const [region, shapes] of Object.entries(FACE_PARTS))
    for (const [name, g] of Object.entries(shapes))
      for (const [a, v] of Object.entries(g)) {
        const was = seen.get(a);
        assert.ok(!was || was === region, `${a} in ${was} and ${region}`);
        seen.set(a, region);
        assert.ok(Math.abs(v ?? 0) <= FACE_REACH[a as keyof typeof FACE_REACH] * 0.15, `${region}.${name} ${a}`);
      }
  for (const g of ["man", "woman"] as const) {
    assert.equal(Object.keys(PREMADE_PARTS[g]).length, 20);
    const codes = new Set<string>();
    for (const parts of Object.values(PREMADE_PARTS[g])) {
      assert.equal(parts.length, 7);
      Object.keys(FACE_PARTS).forEach((r, i) => {
        assert.ok(parts[i] in FACE_PARTS[r as keyof typeof FACE_PARTS], `${r} ${parts[i]}`);
      });
    }
    for (const f of Object.values(premadeFaces(g))) codes.add(faceCode(premadeFace(f)));
    assert.equal(codes.size, 20);
  }
});
