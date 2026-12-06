# Creatures (plan 149, phase 8)

The detective's three new creatures (`packages/shared/src/cases.ts` `CREATURES`), made in Blender by script in the
life look the animals have (`tools/art/animals/README.md`).

```sh
# all three → apps/client/public/life/creatures/<kind>.glb + manifest.json   (under a minute)
/opt/homebrew/bin/blender -b --factory-startup -P tools/art/creatures/build_creatures.py
# one of them
/opt/homebrew/bin/blender -b --factory-startup -P tools/art/creatures/build_creatures.py -- --only moth
# stills read back from the .glb files: a sheet of the clips' key poses (--view three|side|front), or a close-up
/opt/homebrew/bin/blender -b --factory-startup -P tools/art/creatures/contact.py -- --only hollow --out /tmp/shots
/opt/homebrew/bin/blender -b --factory-startup -P tools/art/creatures/contact.py -- --only drowned --close --top 0.5
```

Check the `[creatures] wrote …` line (and the file's time) before you look at stills: Blender can stop silently.

## The three

| kind | who | made from | height | tris | file |
|---|---|---|---|---|---|
| `hollow` | The Hollow Man: a gaunt woodcutter grown long — birch bark for skin (pale, dark lenticel bands, scars at the joints, old dark bark low on the legs, twig fingers), a black hole in the chest, eyes and mouth black holes, a crown of birch twigs | `person-man-bs.glb` (plan 131) reshaped | 2.54 m (the body 2.28 m, the twigs over it) | 8.6k | 243 KiB |
| `moth` | The Lantern Moth: man-sized, grey dusty wings with its lines and a pale ringed spot, a furry thorax with a collar of tufts, a ringed abdomen, feathered antennae, six legs, eyes on their own `glow` material | built from parts here | 1.99 m at rest, ~2.3 m with the wings up | 7.5k | 193 KiB |
| `drowned` | The Drowned: a pale woman, the cold's blue at the lips, fingers and feet, milk-blind eyes; wet black hair (a cap and flat clumps, some with pondweed) over her face; a slate dress soaked darker downward, its hem torn, pondweed on it; drops of water hanging off the hair, the hem, the fingertips | `person-woman-bs.glb` (plan 131) reshaped | 1.72 m (the body 1.70 m, as `cases.ts` `h`) | 9.7k | 247 KiB |

Gzipped they're smaller still. About a third of each file is glTF JSON (meshopt gives every accessor its own buffer
view, as with the animals).

`shadowed` (plan 172 phase 16): `person-man-bs.glb` reshaped a little long, 1.9 m, 8.0k tris — a dark body with ashen
skin and pale ringed eyes; the Hollow's clips plus its own `crouch` and `lunge` (`EXTRA`: clips only some have — the
Hollow's and the Moth's `crouch`, the Moth's `lunge`). The game's Shadowed since 2026-12-06 (`?shadowed=old`: the dressed person it was).

## The frame every file shares (the animals')

- **Metres, true size.** Nothing needs scaling.
- **Y up, standing on y = 0; the nose along +X** (the left side is −Z) in glTF / three.js: `yaw = atan2(dz, dx)` faces
  it where it heads. The origin is the middle of the feet. **The moth's origin is on the ground under its thorax**;
  its `root` bone never moves and its `body` bone (the thorax, 1.45 m up, tilted 50° from upright, head up and
  forward) carries everything, so it hovers by itself — its lowest point is ~0.83 m up at rest. Its `die` ends on the
  ground.
- **One skinned mesh**, up to 4 bones a vertex, `COLOR_0` the colour, no UVs or textures, meshopt on
  (`EXT_meshopt_compression`, three's `MeshoptDecoder`). One white material — `hollow` (roughness 0.88), `drowned` (0.5:
  she's wet) — except the moth, whose eyes are a second primitive on material **`glow`** (emissive `1, 0.6, 0.24`; its
  vertex colour a dark amber). A loader that swaps materials for `litMaterial({ vertexColors: true })`, as the animals'
  does, should keep (or remake as emissive) the one named `glow`.
- **Clips**, exactly: `idle`, `move`, `strike`, `recoil`, `die`. `idle` and `move` loop (their last key is their
  first); `die` ends on its last pose (play once, clamp); the others play once. Every bone any clip moves is keyed
  in every clip. All in place (no root motion).

| kind | idle | move | strike (hit at) | recoil | die | move speed at rate 1 |
|---|---|---|---|---|---|---|
| hollow | 3.0 s | 1.0 s | 1.083 s (0.5 s) | 0.583 s | 2.167 s | 2.2 m/s (feet planted at that) |
| moth | 2.0 s | 1.0 s | 0.917 s (0.4 s) | 0.583 s | 2.5 s | 3.2 m/s (flying: any) |
| drowned | 3.0 s | 0.833 s | 1.083 s (0.54 s) | 0.583 s | 2.333 s | 2.0 m/s (feet planted at that) |

The move speeds are `CREATURES[k].speed`; play `move` at `speed / that`. `manifest.json` has the same numbers.

- hollow — **idle** stands stiff, the head cocked, creeping over and twitching back; **move** walks on all-but-locked
  knees, vaulting over each foot, a stiff lurch; **strike** winds the right arm up behind and swipes down and across
  with a step; **recoil** snaps back from the chest, arms thrown out; **die** shudders, then falls back rigid from the
  heels like a felled tree.
- moth — **idle** hovers (four beats in 2 s, the body lifted by each downstroke, a slow drift); **move** flies on,
  pitched over, three beats a second; **strike** rises with the wings high and drops at you, wings slammed down,
  front legs out; **recoil** knocked back and up, wings flared; **die** beats wild and failing, spins down and lies on
  its back, wings spread on the street, legs curled.
- drowned — **idle** hunched, head bowed, swaying as if under water, a shiver; **move** a lurching shamble, the left
  foot dragging its toes, the arms out before her; **strike** draws back, lunges with both hands and closes them;
  **recoil** shrinks away, forearms over her face; **die** her knees go, she kneels, then folds forward and lies still.

## Bones

- hollow, drowned (the person rig's names, fewer): `hips` (root), `spine`, `chest`, `neck`, `head`; `shoulderL/R`
  (upper arm), `elbowL/R` (forearm), `wristL/R` (hand), one bone a finger `thumb index fingers ring little` + `L/R`;
  `thighL/R`, `kneeL/R` (shin), `ankleL/R` (foot), `toeL/R`. Each bone points at the next joint.
- moth: `root` → `body` → `head` (`antL`, `antR`), `abdomen` → `abdomen2`, wings `wingFL`/`wingFL2` (fore, root and
  tip), `wingHL`/`wingHL2` (hind), the same `R`; legs `leg1L`…`leg3R`, each with a `…2`.

## How they're made

1. **The people.** The Blender Studio body is read with its weights and rig joints; its shape keys, UVs and textures
   go. Its 59 bones fold into 29 (fingers to one bone each; ears, eyes, hair, pack, scarf, skirt into their parents).
   Each bone's part of the skin is stretched along the bone and thinned across it (lateral and depth apart), its
   children following (linear blend over the weights, so the joins stay smooth) — the Hollow Man's long neck, arms and
   twig fingers, his gaunt chest; the Drowned a little thinner. Then turned to face +X, sized and grounded.
2. **Details** at full resolution: the hollow's chest pushed in deep (a ragged oval with a splintered lip), his eye
   sockets, sunk cheeks, a split mouth, flattened ears, bark lumps; the drowned's eyes sunk a little.
3. **Decimate** to the budget, then **paint** (the hollow's paint goes on after decimating, from positions, so marks are
   never finer than the vertices — finer comes out as triangles).
4. **Parts** built here and joined: the twigs (forked, kinked tubes), the drowned's hair cap (her scalp's faces lifted
   6 mm), hair clumps (flat ribbons kept clear of the skin by a BVH, their lower ends weighted toward the chest), the
   skirt (a two-walled tube hugging the hips' hull, flaring, torn at the hem, weighted hips→thighs→knees), the drops.
   The moth: lumpy ellipsoids, puffs of fur, a tapering ringed abdomen, wings as polar grids from the root out to a
   smoothed outline, two-sided with a little thickness.
5. **A new armature** from the joints; clips written pose by pose (legs on a two-bone IK with feet planted, the body
   kept above the ground in the falls), thinned to the keys linear interpolation needs; exported as the animals are.

## Known gaps

- Static drops only; falling water, a wet sheen, the moth's burning wings and the glow's strength are the client's.
- The hair and the dress are skinned, not simulated: in big bends (the drowned's die, a deep bow) a clump can pass
  into the shoulders or the dress through a thigh.
- The moth's die lies on its back a little lifted by its wings, their tips on the ground.
- `cases.ts` has the drowned at `h: 1.7` (the brief said 1.8); she's built at 1.7.
