# Plan 139 — faces with their own parts

2026-12-01. The user on plan 138's premade faces: "most of these 20 are too similar" — then: get references from The
Sims and GTA, "different mouth, ear, eyes, nose etc".

## What was wrong

The face had 22 sliders (plan 131), each a MakeHuman target pair, capped at ±1.35. The parts that make a face
recognisable barely move in that range (eyes, lips, cheekbones), and some parts had no shape of their own at all: the
ears had only size and sticking out, the mouth only width and lip volume, the eyes only size, slant and openness. Twenty
mixes of small nudges read as one face.

## References

- **The Sims 3/4**: a face is built per region — head, eyes, brows, nose, mouth, jaw, ears — each with premade shapes
  (pick one, then fine-tune), and whole premade heads that are one of each. Sims 3's nose alone: size, width, nostril
  width, length, up-down, tip turn, tip up-down.
- **GTA Online**: heritage from ~40 very different parent heads, then features — brow height/depth, eye opening, nose
  width/peak/bone, cheekbones, lips, jaw width/depth, chin height/depth/width/cleft.

## Forks (decided 2026-12-01, asked one by one)

- **F1 new face shapes** (not just pushing the 22): MakeHuman's own targets, added to the body.
- **F2 every group**: eyes + nose + mouth, ears, chin/jaw/cheeks/brow, whole head shape.
- **F3 part tiles**: each region page shows its shapes as pictures (The Sims' way), sliders under them.

## What was built

- **31 new face shapes** (`tools/art/life/build_bs.py` FACE_AXES): eye spacing, height, hooded fold, epicanthic fold;
  nose bridge width, curve, Greek line, nostril width, tip width, position, projection; mouth corners, cupid's bow,
  upper/lower lip height, position, projection; ear pointed/round, square/triangle, lobe, angle, height; chin cleft,
  pointed chin, jaw angle, cheek height, brow ridge, forehead slope; head square/round, heart/pear, width. A target with
  no opposite (the pointed chin) is the whole of it at 1.
- **Into the files without the full rebuild**: the body built into a scratch folder with the new shapes, then
  `tools/art/life/graft_shapes.mjs` copies only the new shapes into `public/life/person-*-bs.glb` (body, brows, eyes,
  lashes, teeth, tongue), vertex by vertex by position (every vertex matched exactly), meshopt-packed as Blender writes
  them. The clothes' patches, wear table, textures stay as they were. Hats, glasses/extras and hair+beards were made
  again on the scratch build's debug blend (`hats.py all --game`, `extras.py all --game`, `groom.py all`).
- **The face code** (`packages/shared/src/avatar.ts`): the new axes come after the age and firmness numbers, trailing
  zeros left off — every saved face keeps its code and reads the same. FACE_RE, the API (`WorldController`) and the NPC
  model take 24–55 numbers. FACE_REACH per axis, each tried at ±2.4 up close (the ears side on). Seeded faces draw the
  new axes last, to half their reach: every name's face so far stays, each gets its own parts.
- **Parts and premades** (`packages/shared/src/face-parts.ts`, the `@yutopia/shared/face-parts` subpath — on the index
  it put 2 KB on the world page): FACE_PARTS — head 8, eyes 8, brows 6, nose 8, mouth 8, jaw 7, ears 8, each only its
  region's axes; PREMADE_PARTS — 20 faces a gender, one shape per part, no two sharing more than 3 of 7; a premade is
  its parts at 75% (all parts at full read as a caricature).
- **The look screen**: Face → each region's shapes as picture tiles (baked per part: eyes, nose, mouth up close, ears
  side on — `PART_FRAME` in /dev/cas-thumbs, `thumb(..., near.at)` aims at the part on the turned head), the sliders
  under them; the premade tiles framed close on the face.

## Checks

- Every part and every premade rendered up close on light and dark skin; caricature parts toned down (broad/Roman/
  hooked noses, round eyes' white ring, square/round ears), the hawk's eye-white (close-set + stern) and the lean
  pinched chin replaced.
- Hair and a beanie on every head shape: no scalp through, the hat fits.
- The look screen at a wardrobe (e2e/zz-cas139.mts): premades, part tiles, a part picked shows pressed, saved through
  the API with the longer code, the look put back.
- shared 966/967 (City-pop red, from before); client 572/574 (shoe family + HUD colours, from before); asset budgets
  68/68; world page 526.0/526 KB.

## Budgets raised (measured)

- person-*-bs.glb 3.3 → 3.6 MB (3.43 the man's).
- Hair 6.5 → 8.6 MB (locs 8.35): the four scalp shapes (head square/heart/width, forehead) move every card vertex.
  The ears' new shapes and the brow ridge are left off hair (0.4 MB a style each).
- Beards 4.2 → 5.5 MB (5.18): they carry the jaw, chin, mouth and cheeks under them.
- Hats 1.3 → 1.7 MB (bucket 1.56): hats.py now keeps only shapes that move the hat (2.06 before that).
- Eyewear 0.6 → 0.7 MB (aviators 0.60).

## Double-checked (2026-12-01)

Three reviews (face code, the graft and its files, the look screen) plus checks of the assets:

- **The moods were lost on everything rebuilt.** The scratch build came from plan 131's scenes (11-26), older than plan
  137's moods: brows lost browUp/Inner/Down, beards frown and the lips', glasses the brows' and lids'. Built again from
  plan 137's scenes (11-30, `…/scratchpad/face/tmp` of its session), re-grafted from the backups, hats/extras/hair made
  again: no piece lost a shape (hats keep only shapes that move them, by design).
- **The graft** matched by position — split vertices sharing a place took one another's move (up to 2.5 mm); it maps by
  index when both files have the same vertices in the same order (the same build), position only otherwise. Meshopt's
  exponential filter in its shared mode rounded moves to 0.06 mm steps — "Separate" now: ≤0.001 mm off the build.
- **Age and firmness** could be two digits in a code (the widened check) and weren't kept to their range when read: an
  11× old face. One digit again in FACE_RE, the API and the NPC model, and clamped in faceOf.
- **Ear tiles** were aimed at the far ear (the near one cut at the edge) and the woman's bob hid hers: the near ear now,
  her hair up in a bun for them. Nose tiles turned less, aimed further forward.
- A premade's parts show pressed on their region pages (they're its parts at 75%); a missing part name reads as the part.
- The still-shape bake reads the morph arrays straight (53 axes: ~1.2 ms a body, once a person).
- The woman's fanny pack changed: plan 137's strap fix (committed, only the man's was rebuilt then) — now hers too.
- Tests for the code layout (packages/shared/src/face-parts.test.ts). shared 972/973, client 572/574 (the same reds as
  before), asset budgets 68/68 (beards 5.8, hats 1.8 MB: they carry the moods again), world page 526.0/526 KB.

## Left

- Long hair over an ear doesn't follow the ears' new shapes (left off hair for size).
- Hair downloads are ~50% larger than before (the scalp shapes); quantizing hair geometry would win it back.
- The woman's brow shows a stray dark scribble near the nose in close pictures — there before this plan.
- Pest not run (the classifier refused it in plan 138's double check); the API change is the face regex only.
