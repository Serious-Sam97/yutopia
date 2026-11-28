# Plan 134 — The clothes, properly

Asked 2026-11-27, after plan 133's hair:

> Now about the clothes
>
> Its far the lowest quality, fit bad and THE WORST thing we have

Status: **planned 2026-11-27; forks decided 2026-11-27** (asked one by one); phase 0 and phase 1's five built
2026-11-27, uncommitted, the five awaiting sign-off:
- **F1a** — sewn and simulated in Blender (patterns, cloth sim, details modelled, wrinkles baked);
- **F2a** — matched to photographs of the real garments, each;
- **F3c** — everything worn: tops, coats, bottoms, shoes, hats, and the extras (glasses, bags, jewellery…);
- **F4a** — photographed PBR cloth (CC0: ambientCG, Poly Haven);
- **F5a** — the T-shirt the whole way first, then a sample of five to sign off, then the rest; **changed 2026-11-27**
  (the user, after the five: "vamos trabalhar com um tipo de cada vez, me mostre um primeiro para eu analisar") —
  **one garment at a time**: each shown on its own (both bodies, every view, close, in poses), analysed and signed
  off before the next; the T-shirt first;
- **F6a** — simulated on the man and the woman; slim and broad as morphs;
- **F7b** — skinned with the body's correctives, the loose parts swinging on Jolt (plan 61's sway).

## Why they look so bad (the survey: every top, coat and bottom on the man and the woman)

1. **Every garment is the same skin-tight body suit.** wear.py cuts each one out of MakeHuman's `helper-tights`
   (a body suit) or `helper-skirt` (a cone) by landmarks, then sets it a few millimetres off the skin. So a hoodie
   shows the man's pecs and abs, a coat is a thicker sweater, a skirt is a tube. Nothing hangs, folds or bridges a
   hollow; the body's every muscle reads through.
2. **No construction.** No seams, hems, cuffs, rib bands, plackets, pockets, yokes or darts; collars and hoods are
   strips added to the neckline. Real clothes read as clothes by exactly those.
3. **Shapes by rules.** Sleeves "drape" by one number, so they balloon into bells at the wrists; hems flare out;
   all tops of a kind are the same shape at different lengths.
4. **Fabric is a flat tint.** A material-library cloth tinted one colour, UVs "in metres round the body": no
   weave, knit, denim twill or wear; patterns can't follow seams.
5. **Moved onto the new body.** Made on the MakeHuman cage, carried onto the Blender Studio body (plan 131) — and
   fitted to its sculpted chest (2026-11-27: every man's T-shirt read as breasts until tops were made to fall
   straight from the chest).

## The ways

- **A. Sewn and simulated (the Marvelous Designer way, in Blender).** Each garment is its sewing pattern — flat
  panels (front, back, sleeves, collar, cuffs, pockets) drawn from our body's own measurements — placed round the
  body, sewn by Blender's cloth simulation and let fall onto it under gravity. The cloth's drape, folds and the
  hollows it bridges come from the simulation, not rules. Then: thickness, hems and seams as geometry, details
  modelled (buttons, zips, rivets, drawstrings, rib bands), UVs from the panels (grain and plaids right at the
  seams), fine wrinkles baked from a dense simulation into a normal map; skinned to the body as today. The biggest
  jump; the most work.
- **B. Modelled per garment.** Each garment modelled by script (subdivision surfaces, details, sculpted folds as
  displacement), fitted to the body, no simulation. Cleaner than today and structured, but its drape and folds are
  authored, so it never quite hangs.
- **C. Bought.** Artist-made garments (royalty-free packs) fitted to our bodies and re-rigged. Quality is theirs;
  we can't make new garments the same way and the licences aren't CC0.

Whichever way: real fabrics (photographed PBR cloth — jersey, denim, knit, twill, nylon, leather), each garment
checked beside photographs of the real thing, and the man and the woman fitted separately.

## The forks

- **F1 — the method.** a) A: sewn and simulated · b) B: modelled · c) C: bought.
- **F2 — the look to match.** a) photographs of real garments, each · b) a game's (which?) · c) you send references.
- **F3 — what's in.** a) tops, coats, bottoms (40) · b) and shoes and hats (62) · c) and everything worn (glasses,
  bags, jewellery).
- **F4 — the fabrics.** a) real photographed PBR cloth (CC0: ambientCG, Poly Haven) · b) procedural as today ·
  c) photographed for the main ones, procedural for patterns.
- **F5 — how we work.** a) the T-shirt the whole way as phase 0, then a sample of five to sign off (T-shirt, jeans,
  hoodie, coat, dress), then the rest · b) every garment signed off.
- **F6 — the builds.** a) each garment fitted on the man and the woman, slim/broad as morphs · b) simulated on all
  six (man/woman × slim/regular/broad).
- **F7 — movement.** a) skinned to the body as today (with its correctives) · b) and loose parts swinging on Jolt
  (skirts, coat tails, hoods, drawstrings — plan 61's sway).

## Phases

### 0 — The T-shirt, the whole way — built 2026-11-27 (uncommitted)
`tools/art/life/sew.py`: the body posed in an A pose; the cloth drawn loose round it (each height's outline with
its hollows bridged, a convex hull, eased; sleeves round the arms; one surface by a voxel union), cut to the
neckline, hem and sleeves, pushed out of the skin, let fall onto the body (Blender cloth, 36 frames) with the
trousers' thickness on the hips; thinned to ~10k triangles; edges smoothed, a rib band round the neck and folded
hems; back to the rest pose by the inverse of its skinning; weights, shapes (old, muscle, slim, broad), `_wear` /
`_neck`, UVs in metres; 0.38 MB. Cloth `jersey` (ambientCG Fabric082A, CC0, made near white for tinting).
`tools/art/life/glb_life.py` sets a garment's cloth in a person file's wear table. Not yet: wrinkles baked.

The plan for it:
Pattern from the body's measurements; sewn and simulated on the man and the woman; thickness, hems, the neck's rib
band, sleeve hems, side seams; jersey fabric; UVs from the panels; wrinkles baked; skinned; in the game. Stills
beside photographs (front, ¾, side, back, close), the cost (triangles, MB, frame).

### 1 — A sample of five, to sign off — built 2026-11-27, **signed off 2026-11-28** (tee, jeans, hoodie, coat, dress — one at a time), uncommitted
T-shirt, jeans, hoodie, coat, dress — the same way.

Built on top of phase 0 (sew.py):
- **The body under sewn cloth** — not hidden by the cut any more (`sewn` in the wear table): sew.py `hidden_skin`
  lists only the skin no eye can reach (64 rays within 75° of its normal all meet the cloth, two rings in from any
  opening) and `tucked_skin` how far the skin under it is drawn in (7 mm, eased over 4 rings from the open skin) —
  `hides`/`tucks` in the garment's extras, matched to the body's points by place in the game (life-wear.ts
  `hiddenAt`, `tuckedPositions`). Garments are drawn from both sides. Up a sleeve, under a hem: the body.
- **Weights** from the skin under each point in the A pose (to_rest), the armhole's eased over 2 rings
  (`seam_blend`): the shoulders no longer let the skin through in a pose.
- **Bottoms** (`kind: bottom`): the hips' hull on down past the crotch round both thighs (the legs' tubes met in
  the middle made a web through the body, and the fall flung it), each leg's tube, the waist pinned while it falls,
  a waistband, hems just over the foot; the man's crotch bridged as denim does (`flat_front`); `cutTop` (the waist
  as cut) in the person file, so the jeans' fly, pockets, belt loops and topstitching sit on it.
- **Long sleeves** down the forearm (a rib cuff gathered at the wrist: `cuff`), **skirts** flaring below the hips
  (`flare`: the dress, the coat), a **V neck** (`vee`), neck **facings**, a **hood** lying on the back (a cushion
  sewn in), an outer's collider with a top's thickness (`over_top`: the tee came through the coat). A garment under
  a sewn one is still hidden by its cut (layered()).
- Cloths: `denim` (ambientCG Fabric077), `wool` (Fabric031), `knit` (Fabric085, for the sweaters), CC0, made near
  white for tinting. sew.py writes `sewn`, `fabric` (and `cutTop`) into the person file itself (glb_life.py).
- Budgets: SEWN 24k triangles / 0.9 MB (the coat 22.5k, 0.82 MB).

The T-shirt's three, after review (2026-11-27, "Fix the three"):
- the stripes across it were **shadow acne** — one sheet of cloth shadowing itself (not the weave, nor the
  shape: they stayed with no maps and flat shading); sewn garments no longer cast (life.ts), the body under them does;
- the **sleeve hem's flap** under the arm and the **raised arm's open armpit**: the cloth is no longer brought to the
  rest pose by the inverse of its skinning but simulated there — the arms let down from the A pose over 20 frames
  (the collider's shape key), on the bare body (over the trousers' allowance a tight tube crept up off the hips),
  the allowance put back after (`over_bottoms`); then its edges finished; sleeve ease 1.1 cm.

Arms raised, beside photographs (2026-11-27, "compare com fotos reais"): in a real tee the sleeve slides down
the arm to the shoulder, its underside folds over the armpit, folds fan from the armpit, the hem rides up. Kept:
`_off` — each point's distance off the skin it's tied to (the torso's to the trunk's skin, a sleeve's to the
arm's), skinned with that skin's weights and shapes and drawn that far off it in the shader (life-wear.ts
offsetPiece), so a blend through a big turn no longer pulls the cloth in; the body's correctives carried onto the
cloth; in `cShoulder` the sleeve sliding toward the shoulder and the side riding up. Tried and dropped: a corrective
simulated with the arm raised (sim'd in one pose, it tore the cloth in the game's others), wrapped to the posed
skin (no effect in the game's overhead pose), deeper tucks under the armpits. Still: with the arms overhead a slit
of skin down the side below the armpit — skinning can't fold cloth over the armpit as cloth does.

Left, seen in the stills: the hood reads weakly (a bump on the back); the coat is a tunic — no lapels, its
buttons faint, its hem uneven in front; a raised arm still opens the tee's armpit; wrinkles not baked.

### 2 — Every top and coat · 3 — Every bottom · 4 — Shoes, hats and the extras (F3c)

### 5 — Layers
A top's hem over the bottoms' waistband (or tucked), a coat over a hoodie (simulated in that order), a hood over
the hair; what's under hidden as today.

### 6 — Checks
Budgets, frame costs (1/5/20 people), every garment on both bodies and builds beside photographs, the people e2e.

### The coat, its fixes (2026-11-28, "Corrige")
- **The hem's flaps by the hands / with arms up:** the arms let down from the A pose dragged the coat's sides out in a
  ledge at the waist, and the hand hanging there was inside the side (the cloth through it, a "strand" on the hand).
  sew.py `arm_clear`: below the armpits the sides take their A-pose drape back, then are kept off the arms and hands
  as they hang (pressed in under them, toward the body), never deeper than what's under (the top, the trousers'
  allowance, a centimetre more by the tee's hem). `over_bottoms` and `clear_skin` push the torso's cloth off the
  trunk's skin only (`trunk_tree`), never a hand's.
- **Hems as shards:** a levelled, smoothed band over a cut edge that zigzagged out below it — `finish` now keeps each
  hem's and cuff's own edge inside its band (three rings, 4/7/10 mm up along the band's plane).
- **Lapels and collar:** the lapels' fold set 7 mm over the V's cut edge (it showed in steps beside them), narrowing
  into the collar (full width it reached over the shoulders in black spikes, rows that miss the surface dropped);
  the collar found round the neck's own opening (rays from outside caught on the shoulders), lower at its ends, its
  fall laid on the coat.
- **What's under a sewn coat:** a top under it shows only its V and its neckline all round (life-people.ts
  `layered`); its skin layers (hides, tucks, the armpit layer) are left to the coat (`onSkin`) — the tee's armpit
  layer came out through the coat's back in a run.
- **Skin it hides:** `hidden_skin` now lets the body stop a ray as the cloth does (a ray from the inside of an arm went
  through the chest and "escaped"), reach 35 cm, up to 4 of 64 grazing rays out; never the hands or head. The coat
  hid 328 skin points, now ~1.2k (the elbow came through the sleeve in a run). `SEW_HIDE_OLD=1` for the old test.
- **Live cloth (plan 135):** the drawn points ride the proxy with their whole offset in the triangle's own frame and
  the proxy's normals smoothed (`nsm`, 3) — the lapels rode the rim's normals in ruffles; an outer's capsules as full
  as the top under it (`under` in the cloth file).
- The man's lapel's foot still shows a small step.

The armpit creases (2026-11-28, "Fix the armpit creases"): not the slack round the armpits (none at all, still there)
nor the bend (stiffer, still there) — the proxy's own skinning, without the body's correctives, folds the sides under
a raised arm, and the drawn coat ridden outright on it took those folds. Plan 135 now draws the garment skinned as
ever and adds only what the cloth does beyond its skinning (see plan 135, "displacement"). The coat's armpits have no
swing (`swing_pit` 0) and its skin under it is drawn in 14 mm (`tuck`). `hidden_skin` (body-as-blocker mode) also:
rays from 0.3 mm off the skin (from 2 mm they started outside a tight sleeve), a 60° cone (75° got out up a sleeve to
its end), specks ringed by hidden points hidden before the erosion, the hand by wrist weight > 0.75 only.

### The dress, first round (2026-11-28, "vamos para vestido")
- Live cloth as the coat (displacement mode), a small swing at the hem (6 cm — at 25 cm the live skirt fell as a
  curtain off raised knees and through the seat, in tatters), none at the armpits; leg capsules in the cloth's system.
- **The skirt's skinning** (`skirt_hips`): below the hips each side follows its own thigh, blended across the middle
  over ±7 cm, a quarter the hips' (`skirt_hip_share` 0.25; at 0.1 the knees tore it sitting) — skinned to each thigh
  by the skin under it, a raised thigh tore the cloth between the legs into shards; to the hips and both thighs alike,
  the knees came through.
- **The neckline's teeth** were the armpit layer: its "always" reach (17 cm from the armpit) took the neck's foot on
  the woman, showing in a scooped neckline — now only below the shoulder. A neckline's band in each point's own frame
  (`edge_local`: the cloth's normal there, across the edge), and its cut edge trimmed inside it too.
- **Edge trim along the cloth**, not straight along the edge's plane normal (up a flared skirt it curled the hem
  under in a bubble); `arm_clear` off for the dress (its A-pose drape bubbled the skirt; its push dented it).
- `hidden_skin` specks: only points with every neighbour hidden (or all but one) — from 60% it grew into the
  neckline's open edge.
- Second round (2026-11-28, "Corrige"): the man's sleeve hems — a short sleeve's edge trimmed straight along its axis
  (projected on the nearest surface, the side's under the arm, it was pulled off its band); the dents and the hem's
  notch by his hands — the forearm left out of the lowering's collider for a short sleeve (`lower_no_forearm`: let
  down along the skirt it pinched the side into a fold and drew the hem up), then the A-pose drape back across the
  hips, its width only (`drape_hem_fade`; its height jogged the hem), off near the hem; the knee through the front
  and the loop under the thighs — the hips' share of the skirt at the back only (in front a quarter the hips' drew
  the cloth under the raised thigh); live, the cloth's motion smoothed over the drawn garment (`dsm` 6: the proxy's
  fight with a knee came out in shards on the hem). Seated the skirt lies on the thighs, the knees under the hem;
  kneeling it drapes over the raised thigh. Cost ~3.3 ms a frame for the dress (bench).
- Left: small notches at the hem by the knees seated or kneeling.
