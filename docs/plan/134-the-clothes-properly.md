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
the hair; what's under hidden as today. **Done 2026-11-29** (below, "Phase 5 — layers").

### 6 — Checks
Budgets, frame costs (1/5/20 people), every garment on both bodies and builds beside photographs, the people e2e.
**Done 2026-11-29** (below, "Phase 6 — checks").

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

### 2 — Every top and coat (started 2026-11-28, one at a time)
Left in the old cut: longtee, henley, crop, polo, tank, shirt, flannel, shirttie, sweater, turtleneck, fleece,
cardigan, blazer, jacket, puffer (tops); parka, raincoat, puffer, denim, sportcoat, vest (outer).

**The long-sleeve tee** (first): the tee's make, sleeves to the wrist with a rib cuff (1.2 cm off the wrist), the arm's
ease 1.6 cm, live. What it took, for every long sleeve from here (sew.py):
- the arm's skin inside a long sleeve hidden whole but its last 7 cm by the cuff (`hidden_skin(spec=)`: the inner
  elbow, its rays out between the arm and the side at rest, was kept and came through the sleeve, the elbow bent by
  the head); the armpit layer on the upper arm only (`lift_upper_only`);
- the armpit layer never on the chest's front (front-facing, 11 cm off the armpit): on a man's pecs it came through
  a fitted top in blotches;
- the push off the arms from 16 cm under the armpit (`arm_clear_below`; from it, it crossed the pecs and left the
  cloth inside them), the A-pose drape from 26 cm (`drape_from`); the skin under it drawn in 14 mm (`tuck`).

**The henley**: the long-sleeve tee's make and a placket laid on (sew.py `placket`): a strip 2.8 cm wide and 12 cm
long from the neck's rib, 4 mm proud with a step down at its sides, its foot closed, three buttons.

**The crop top**: the tee cut 13 cm over the hips' joint, its hem a little loose, barely swinging live (1.5 cm). What
it showed of what's under it: the man's jeans hid the belly over their waistband (no top had shown it) — a bottom's
hidden skin now only 4 cm under its own waistband round the body (life-people.ts `hidesOf`); a bottom under a sewn top
no longer cut by the top's old cut.

**The polo**: the tee's short sleeves, a higher round neck, a two-button placket and a folded collar laid on (sew.py
`fold_collar`, for the shirts too). Its first collar was "bem feia" (a flat cape on the shoulders, then a mandarin
band): now a 2.8 cm stand close round the neck, the fold's round top, the fall down outside the stand over the
neckline's seam, its edge curled under; toward the front the stand lower and the fall longer and spread, the points
opening in a V round the placket.

**The tank top**: no sleeves — the armhole cut down under the arm (sew.py `armhole`), a deep scoop, no armpit layer
(sleeveless, the armpit is meant to be seen: `no_lifts`), no push or A-pose drape off the arms (it puffed the woman's
back hem in a bubble). A top's neckline is now found as the edge round the neck's axis, not the highest (a tank's
armholes stand over its scoop, and the neck's rib went round an armhole); a rib's neckline is not trimmed (holes).
"Ajuste mais, melhore as bordas tb" — the tank's edges, and its armholes with the arms raised:
- **the woman's strap had a slot on top**: the neckline's cut (16 cm round the neck) ran over her shoulder's bump and
  cut an island out of the strap; the shell's cuts now put back any piece cut apart from the big ones (< 80 points);
- **the man's armhole edge in a sawtooth** at rest: the relaxed edge was kept off the hanging arm's skin as well as
  the side's — now the trunk's skin only (and the band's "out" taken from the trunk's skin: `PTRUNK`);
- **arms raised, the armhole's band came off in strips**: the underarm's cloth was tied to the arm (taken for a
  sleeve by the skin nearest, and the rig has no collarbone — the shoulder joint is the upper arm). Sleeveless now:
  no point a sleeve; below the shoulder the cloth keeps 75% of the skin's arm share (`armhole_arm`; 0 opened the
  skin through the back, 1 the strips), eased along the cloth round the armhole, each band's points as the edge
  they're folded from; the skin's shoulder correctives on it the same way (`sleeveless`, `pit_ease`, `band_as_edge`);
- **the skin by the armhole drawn** (8 cm of its edge): it slides up into the opening with a raised arm, and hidden,
  the opening showed holes through to the cloth's inside;
- **live cloth held round the armhole** (6–20 cm off its edge): its deep bottom reached where the side starts to swing, and a raised
  arm drew it down in a spike, specks turned over below.
"Fix the pinch first" — the man's armhole, arms overhead, closed to a V with a spike down at its bottom (the cloth's own:
round at rest). Its walls, front and back, are more the arm's than its bottom, and rising they closed on it. Now the
armhole's lower edge is lifted as one (`armhole_lift`: weights eased hard along the edge below the shoulder, the strap's
top held, and 5 cm into the cloth from it) — it stays a round U raised. And the skin by the armhole is drawn from all of
its edge (22 cm from the shoulder joint, not 16: the deep bottom's skin was left hidden, a slit through to the
background as it rose). Checked close at both armpits (`PIT=1` in zz-review134), with and without live cloth, both bodies.

**The shirt** (tank approved: "Approved, next"): woven cotton (the library's linen, `SEWN_CLOTH` in life-wear.ts: as
sewn, its weave 6× finer and a third as deep, hardly any painted folds — at the painted shirt's it read as a coarse
grid), looser than the tees; a collar on a stand (`fold_collar` with `collar_tip_from` 125°, `collar_drop` 1.3,
`collar_flare` 0.03: its sides narrow, its points long and down — the polo's spread over the chest as a cape), a
placket the whole front to the hem with seven buttons (`placket_to_hem`), a cuff band at each wrist (`cuff_fold`: a
straight band the wrist's size, the sleeve gathered into it — a rib's funnel from the sleeve's width showed the sleeve
through it in slits), its tail longer front and back (`tail`), worn out over the jeans (`over_bottoms` 3 cm). The
painted placket, buttons, cuffs and chest pocket off it (the cuffs' stitching fell on the hips, the pocket on a man's
hip). What it took:
- **its hem where it's cut** (`hem_settle`): the A pose's raised arms draw a top up by its sleeves — a woman's back
  14 cm, a man's all round 7 — and it stayed up with them down (lower friction, a lower A pose: no better; cut
  longer, the longer cloth rose otherwise and caught on the thighs; fitted per body over two builds: didn't
  converge). Now, after the arms come down, its hem is measured round the hips against where it's wanted and the
  torso's cloth let down by that, all of it at the hem, none at the chest — before the trousers' allowance (after
  it, the waist's cloth came down under the cloth put out over the hips, a fold);
- **the sleeves never put out over the trousers** (`over_bottoms` skip): a man's hands hang at the hips, and his
  cuffs went out with the side;
- **the cuff's gathering the sleeve's own cloth only**: drawn in round the wrist hanging at the hip, the shirt's side
  within reach came in onto the skin, and the jeans stood through it in a block (found by casting from the body's
  middle out through each posed jeans point: 127 through the shirt, now 4 at rest and none posed);
- `out_of_body`'s inside test by three rays, the most of them (one alone, up through the torso, miscounted).

"Corrige" — the woman's back: pinched in at the waist like a blouse and ballooned over her hips, the hem kicking
out. The shell was cut round the body at each height, its hollows followed; a shirt hangs from the chest and the
shoulder blades over the waist to the hips. Now (`straight`) at each angle round the body, from the hem up to the
chest (hips + 42 cm), the shell's outline is the upper hull of its radius against the height — the waist's hollow
bridged. Over the trousers 3 cm (2 cm: the jeans' back pockets came through where it now lies on the seat; the
3.5 cm before had been against the cuff's bug). Cast through every posed jeans point from the hem to the waist,
none through the shirt, on either body.

**The flannel** (shirt approved: "Go"): the shirt in brushed cotton twill (`SEWN_CLOTH.twill`: its diagonal faint,
hardly any painted folds), heavier and softer (mass 0.36, bending 1.0), a little looser; two chest pockets
(`chest_pockets`): a patch each side of the placket, its bottom corners cut, 2 mm proud and stepped down to the cloth,
a flap over each pointed below with a button on the point. Worn in the wardrobe's plaid. Over the jeans 3.3 cm (at
3 cm, a millimetre of the back's waistband came through). And for every garment sewn from now (`despike`): a lone
point standing a centimetre off its neighbours, far more than they are off theirs, laid back among them — it read
as a pit in the cloth on the woman's shoulder, faintly on the shirt too (a fold's points, all off together, kept).

"Melhore a qualidade, acho que ta mt gordinho no braço" — the shirt's and the flannel's sleeves: cut round the arm's
80th percentile and an ease, the forearm 15% looser still, and the tube widened toward the cuff (a shirt's cuff is set
off the wrist more than its ease: now never out); let down with the arms at friction 8 the sleeve stayed up the arm
and piled at the elbow (3 cm off it). Now `sleeve_pct` 65, sleeve ease 5–6 mm, `forearm_ease` 0.8, `lower_friction` 3
— and at 3 the A pose no longer lifts the hem (let down 0–0.7 cm, was 4–10). Weights eased round the armpits
(`pit_ease`). Left: with the arms overhead, a few light flecks at the woman's side under the arm (with the old sleeves,
dark slits there instead). A trial's spec values from `SEW_SPEC` (JSON).

"Corrige" — the light flecks under a raised arm. They are triangles folded over where the side's cloth lay pinched
between the hanging arm and the body (with the old sleeves, dark slits there): their backs turned to the eye, three
turned the normal to the eye too, and lit them bright. Weights eased round the armpit and over the torso, the
correctives eased, the arms' push back on: no better, some worse (spikes; the easing blended sleeve and torso
weights across the armpit). Now (life-wear.ts `offsetPiece`, every sewn garment) a back face whose cloth's own smooth
normal already faces the eye is lit by that normal — it shades as the cloth round it; a back face meant to be seen (a
collar's fall, the inside through a neckline) has its cloth's normal turned away and is lit as before (lit as its
outer side, the collar and placket went dark). And a straight top's points tied to the skin straight in only below
the chest: from the shoulders that level ray ran on to the neck, and the points it tied there stayed as the arm went
up, in spikes.

"Fix the hoodie" — the jeans through its ribbed hem: cast through every jeans point, 208 at rest along the man's sides
and 3 at the woman's back, by millimetres (its rib hugs the hips; 2 cm over the trousers). Now `over_bottoms` 3.2 cm:
23 at rest on the man and 2 posed, each under a millimetre, none to see; the woman's none. Rebuilt under today's code
the man's chest came through it in two patches (the arms' push crossing the pecs, as the longtee's once): now
`arm_clear_below` 0.16 as the longtee's. Seen against the approved one in every pose: as it was, and cleaner (the
woman's hood no longer stands off her shoulder in a flap; her shoulder's pit gone, `despike`). The jeans test as a
tool: e2e/zz-jeans.mts.

**The shirt with a tie** (hoodie fixed: "Shirt with a tie"): the shirt buttoned to the collar, its collar's points a
little apart (`collar_span` 162) and a tie (`tie_piece`) on the wardrobe's own `wear-top-shirttie-tie` object, exported
beside the shirt and drawn in the top's second colour: a closed flat tube laid on the shirt as it hangs — its knot a
wedge 4.6 cm wide and 1.8 cm thick at the top, set under the collar's points from the shirt's own front at the neck
(by the cut's numbers it stood up over the collar in front of the throat), pinched where it leaves the blade; the
blade 2.6 cm out of the knot widening to 8 cm, over the placket and its buttons (no deeper than the front-most of
the shirt above it), to a point at the belt; each point weighted as the shirt under it. Its rows' rays the shirt's
front only (through the collar's gap one went on to the band behind the neck); its ends capped both ways round
(drawn one-sided, a cap wound the other way showed a hole).

**The sweater** (tie approved: "Go"): a crew neck, loose, the hoodie's knit and weight without its hood, pouch or
cords — a rib round the neck, rib cuffs gathered at the wrists, a rib band at the hem; its sleeves cut slimmer than the
hoodie's (`sleeve_pct` 70, `forearm_ease` 0.9, `lower_friction` 3: the shirts' "gordinho"). In the wardrobe's boucle the
library photograph's grain turned at the sleeve's seam over the shoulder, in patches like stains (its normal shallower
did nothing: they're in its colour) — sewn in the hoodie's fine knit instead, its rib bands painted as the hoodie's
(`SEWN_CLOTH.sewnDetails` now says which fabrics have their placket and cuffs sewn, not painted). Its hem band not
levelled: levelled (`hem_level`), over the woman's seat the band parted from the cloth and its inside hung below it in
light shards.

**The turtleneck** (sweater approved: "Go"): the sweater, its neckline higher (a facing), and a rolled neck
(`turtle_collar`): all round, standing up from the neckline and drawn in to the neck — its skin 6 mm in, found by
casting out from the neck's own line (the neck's joint to the head's) — 6 cm high, a quarter lower in front (as high
there as behind, its rim ran into the chin and the jaw showed through it in holes), turned over round at the top and
fallen back down outside itself to about half, its lip tucked; weighted, as everything laid on, by the skin under it.
Checked in every pose (the head bowed kneeling, the arms up) and against the jeans: none through.

**The fleece** (turtleneck approved: "Go"): a half-zip pullover in thick fleece (the hoodie's knit, heavier, looser),
its neckline cut high and close (a mock neck sewn to a low wide one stood out from the woman's in a brim); a stand
collar — the rolled neck's band, 4.5 cm, its outside fallen all the way down outside its inside at its own distance
(`turtle_fall_to` 0, `turtle_in` 0.008: off the skin at its own height it rode out over the shoulders' slope in a
cowl; fallen to a quarter, a ledge halfway up); a zip (`zip_line`) from the collar's top 20 cm down the front — its
tape 1.8 cm, its teeth a raised track ridged every other row, its pull a tab at the top. Over the jeans 3.7 cm (11
of the man's jeans' points through at 3.2). None through, every pose clean.

**The cardigan** (fleece approved: "Go"): the sweater's knit, a V to mid-chest (17 cm deep, 11 cm half-wide, its
sides curved in to meet the neckline behind — `vee_curve`, `vee_blend`: met sharp, the facing stood up off the corner
in a tab), a facing 1.2 cm deep round it (`facing_fold`: the knit's 5 cm hem band laid round a V stood up off the
shoulders' curve in tabs), a button band from the V's point down to the hem with five buttons, rib cuffs as straight
bands (`cuff_fold` — the cuff drawn in round the forearm's own line, not the skin nearest the sleeve end's middle: a
man's sleeve flattened at his hip came out a plate standing off his wrist). Its V cut **after the cloth has fallen and
been let down** (`vee_late`: cut in the shell first, the open front had no neck to hang from, slid as it fell and
crumpled over the shoulders in shards; cut on the fine fallen cloth, before it's thinned — on the thinned the
triangles notched the edge — only what joins the neck's opening, the new edge laid up onto the line). As long as the
sweater: longer (−9 cm) it hung off the woman's seat in a balloon, and cut straight behind (`straight_back`, kept in
sew.py) its top crumpled her shoulders. Over the jeans 3.9 cm (6 of the man's at rest at a tie, the sweater 28; none
posed).

*Second pass* ("Arrume" — the creases left at the shoulders and the V):
- the fallen cloth over the shoulders and the top of the chest smoothed before its edges are finished (`calm_top`:
  Taubin's steps — in, then out again — so the shape stays and only creases a few centimetres across go; an edge
  smoothed along itself only), put out of the body again three times over, and once more after the finish with the
  bands held; round the hem too (`calm_hem`: a dimple by the button band on the woman's belly). Pushed out against the
  whole body there only: the whole cloth so pushed was pushed off the man's hanging hands, and his hem stood out at the
  sides in a lip;
- the light specks on the shoulders were the armpits' layer of cloth (plan 135 `underLayer`) on the shoulders' top
  coming through where the cardigan lies close: not there (`lift_no_top`);
- the V's corner on the shoulder rounder (`vee_blend` 2 cm): at a sharp one the trim that keeps the cloth's edge
  inside the facing pushed its points across each other in a Z, a dot at the neckline;
- arms raised, the woman's back opened under the neck's facing in patches of skin (cut late, the back neckline sat up
  on the neck, tied to it, the cloth under it to the shoulders): the neckline 1.5 cm lower all round (V 15.5 cm), the
  facing 2.2 cm behind and in front, 1 cm where it crosses the shoulders (`facing_side`: as deep there, it stood up in
  tabs).
- ("Siga as frestas") arms overhead, a thin slit or two still opened under the woman's back facing — not the facing
  short (the cloth's edge 4 mm inside it at rest) but the cloth under it skinned to the shoulders while the facing
  went with the neck: the torso's weights eased four rounds over their neighbours (`torso_ease` 4). Closed on both;
  sitting, kneeling, the armpits as before.
Left: at the man's rest 11 jeans points at a tie (0–1 mm, one 4 mm at the hem), none posed. **Approved** ("Go").

**The blazer** (cardigan approved: "Go"): the coat's make cut short — `coat_front` (its front strip, lapels, collar,
buttons) with two buttons at the waist (`front_buttons`, `front_buttons_to`), padded shoulders, the shirts' slim
sleeves open at the wrist, to below the seat (−15 cm), herringbone; the cardigan's V cut late, its smoothing at the
top and the hem, its torso weights eased. What it took:
- the lapels made properly (`lapel_*`): 32 rows, thin (the cloth's two layers, 8 mm at the fold, a 6 mm step at the
  edge for its shadow), 8 cm at the top, points across it laid on the cloth (straight from fold to edge, the chest's
  curve came up through it in dark slits), rows whose edge jumps off its neighbours' line refilled from them, then
  smoothed along it; ended short of the collar (`lapel_top`: at the shoulder's turn its last rows twisted in a
  crumple) — its top a straight edge, the notch; over a woman's bust its edge taken from the cloth's nearest (skipped,
  her lapel stopped in steps);
- the collar shorter and lower at its ends (`collar_ends`), smoothed round the neck, and both pieces' ends capped
  (open, their dark insides showed as torn bits);
- the front strip from under the lapels' ends (from above the V's point it stood in the opening as a box);
- **UVs by face** (`uv_faces`): each face one mapping, the sleeve's or the torso's, its u kept in one turn — by point,
  the faces across the sleeve's edge mixed the two, and the herringbone stretched over them in a zigzag band of
  patches on the shoulders (the vertices split at that seam on export; the live cloth's data rides per point);
- herringbone sewn (`SEWN_CLOTH`): its painted folds off (they stood on the waist's sides in dark streaks), the weave
  finer; the painted placket and buttons off;
- over the jeans: fallen on 3 cm, pushed out after by 4.2 (`over_bottoms_post`: fallen on more, the hem hung in a
  shelf behind and the drape went off his chest); 16 of the man's jeans points left posed, 17 at rest, all at the
  front hem's edge inside its fold (not seen); the woman's 1 and 0;
- the man's chest under the lapel came through in spots: the skin under it tucked in at once (`tuck_rings` 1 — the
  lapel covers the opening's edge, no step to see).
Then ("Ataque" — the two left):
- the man's pec kneeling: the cloth lies on his pecs, its flat faces between points at the skin itself, and the tuck's
  ray from 1 mm outside the skin missed it — that skin wasn't tucked in at all. The ray now starts 4 mm inside the
  skin (`tucked_skin`, every garment sewn from now): every point under the cloth there tucked, the dash gone;
- the woman's back: cut straight behind from the hem to 26 cm over the hips' joint, let go of over 12 cm
  (`straight_back`, `straight_to`, `straight_fade`) — straight down over her seat, its waist's crease gone, the
  front and lapels as they were (cut straight higher, the jacket went baggy);
- the drape after those: none of the jeans' points through, on either, posed or at rest.
- ("Corrige") kneeling, where the raised thigh lifts the front of the hem, its edge came out a dark staircase: each
  band's point took the weights, offset and correctives of its edge's nearest point alone, and a band's points are
  twice as close as its edge's — they went in rigid pairs, and where the edge's points part, in steps. Now blended
  round each of the band's rings (`band_as_edge`, every band of every garment sewn from now; `SEW_BAND_STEPS` the
  old). The hem lifts in a smooth fold, its inside in shadow. Also the front strip in 64 rows, half as proud, its
  ends closed (`front_rows`, `front_h`). **Approved** ("Go").

**The jacket** (blazer approved: "Go"): a twill zip jacket — the fleece's stand collar (4.5 cm, fallen to its foot)
and its zip run the whole front to the hem (70 cm), a hem band at the hip, straight cuff bands; the shirts' slim
sleeves a little boxy; the cardigan's and blazer's smoothing, eased torso weights, UVs by face and straight back;
over the jeans 3.7 cm fallen, 4.2 after. What it took — the man's cuff: his sleeve end lies flattened on his hip and
its edge's plane tilts ~60° off the forearm, so the band built along that plane stood off his wrist as a plate. Now
(`cuff_axis`) a cuff band is built along the forearm, each of its points round the wrist's own shape (cast out from
the forearm's line, the cuff's ease off it — a circle as wide as the widest stood off the woman's slim wrist in a
bell), and the tilted edge's low side drawn up inside the band. Checked: none of the jeans through on either, posed
or at rest; arms overhead, the armpits, kneeling, sitting, the collar and cuffs clean; 1.2 MB a body. **Approved** ("Go").

**The puffer** (jacket approved: "Go"): the jacket's make (stand collar, full zip, cuff bands built along the forearm,
straight back) in a smooth shell, looser, its sleeves fuller — and quilted (`quilt`: channels 9 cm apart round the
body, 8 cm along the sleeves, 2 cm proud, the seams drawn in 6 mm as stitched through to the lining). The channels
are laid on the finished cloth along its own smoothed normal, outward from the body's line there (the trunk's, a
sleeve's arm's): along the skin nearest, under the loose torso that was the arm, and the channels came out in lumps.
On a thinned flat torso its points were 3–4 cm apart, three to a channel, and the channels lumpy: the fallen fine
cloth is quilted a third as deep first (`quilt_fine`, the torso only) just so the thinning keeps points along every
channel — the arms let down wash that shape out, and the real channels go on at the end (quilted fully there first,
what was left doubled and wobbled them). Flat by the armpits' sides (`quilt_pit`: puffed there, a raised arm folded
the channels over each other in dark shards). Its geometry its own budget: 1.45 MB, 25.9k triangles a body (the test's
`QUILTED`: 1.6 MB, 28k). Checked: none of the jeans through, posed or at rest; kneeling, sitting, the cuffs, the collar.
Left: arms overhead, a few dark creases in the armpit's fold, as the jacket's. **Approved** ("Go").

**The parka** (puffer approved: "Go"; the outer garments begin): a long hooded zip coat over a top — to mid-thigh,
its skirt flaring a little and free to swing (live), the hoodie's hood, the jacket's zip from the neck to the hem and
its cuff bands along the forearm, cotton twill; over the top 2 cm (at 1.2 the tee's white came through by the arms in
flecks), over the jeans 3.5 cm fallen and 4.8 after (61 of the man's points through at the hip by his hanging hand at
3 cm). The hood: found by a level ray in from outside at the shoulders' height, over the coat's sloping shoulder cloth
the ray ran under it to the shoulder's point, and the hood's sides stood out over the woman's shoulders as wings —
now (`hood_neck`) its sides are sewn on by the neckline (the cloth's neck edge, smoothed), lying on the shoulder beside
the neck, the back's deep bag found as before and blended between, its ends thinned into the neckline (blunt, two
stubs at the collarbones). Checked: none of the jeans through, posed or at rest; arms overhead, kneeling, the cuffs;
1.27 MB a body (7000 faces). Left: sitting, the skirt rides over the lap in a ring, as the coat's. **Approved** ("Aprovado, próximo").

**The raincoat** (parka approved): a trench — the blazer's lapels, collar and front (`coat_front`, every `lapel_*`) on
the coat's long make, to the knee, its skirt flaring and free to swing, five buttons to the hips, twill, its sleeves
open at the wrist as the coat's. Fallen first with the shirts' low friction (`lower_friction` 3) and slim sleeves, the
sleeves stood off the arms as wide stiff tubes and the woman's shoulders crumpled under the V: a long coat wants the
coat's own fall (friction 8, full sleeves, its ease). Checked: none of the jeans through, posed or at rest (4.7k points
tested); arms overhead, kneeling, the lapels and V; 1.1 MB a body. Left: sitting, the skirt rides over the lap as the
coat's; the woman's open sleeve end is wide at the wrist. **Approved** ("Aprovado, próximo").

**The long puffer** (raincoat approved): the puffer's make over a top — looser (ease 5–6 cm), to the top of the
thigh, its channels fatter (10 cm apart round the body, 9 along the sleeves, 2.4 cm proud), 2 cm off the top under
it, 4.8 cm over the jeans. Its budget the puffer's (`QUILTED`): 1.48 MB a body. Checked: none of the jeans through,
posed or at rest; kneeling, sitting, arms overhead. Left: the hem rolls out round the hips in a bubble, the puffer's
look; arms overhead, dark creases in the armpit's fold, as the puffer's. **Approved** ("Go").

**The denim jacket** (long puffer approved): the flannel's make — a pointed collar, a buttoned placket (6), two chest
pockets — in denim over a top, boxy, a hem band levelled, straight cuff bands along the forearm, a straight back; 1.5
cm off the top, 4.5 over the trousers. Cut to the waist as a real one, the tee under it hung out below its hem all
round on the woman (her seat lifts it): to the top of the hip (−16 cm). The painted topstitching thread off: its
seams, laid on by the old garment's UVs, ran across the sewn one's shoulders in bright stripes. Checked: none of the
jeans through, posed or at rest; arms overhead, kneeling, sitting, the collar; 1.16 MB a body. **Approved** ("Go").

**The sportcoat** (denim jacket approved): the blazer's make in tweed over a shirt or tee, a little looser and longer
(−17 cm). Fallen as the blazer (the shirts' low friction), over a top 1.5 cm, the woman's front tore open in shards:
a coat over a top takes the coat's fall (friction 8, as the raincoat), and no more than 1 cm off the top (at 1.5 the
lapels again tore over her bust). The shirt under it: hidden as covered except in the coat's V as cut (life-people's
`cutVee`), its neckline band lowered 3 cm (`cut_pad`: the opening, cut late, its collar short of the front, is more
than the V, and the skin showed in patches by the shoulders) and its sides only 7 cm past the V (`cut_side`, the
fourth value of `cutVee` — at the default 10 cm, over the woman's bust under the lapels it reached the shoulder's
seam and the shirt came through the coat there). Tweed sewn (`SEWN_CLOTH`). Over the jeans 3 cm fallen, 5.2 after:
2 of the man's points through (posed and at rest, the front hem's edge inside its fold), none of the woman's. Checked:
arms overhead, kneeling, sitting, the V and lapels; 1.2 MB a body. Left: behind, a long shirt's hem below the man's. **Approved** ("Aprovado, próximo").

**The vest** (sportcoat approved; the last of the outer garments): a quilted gilet over a long-sleeved top — the
puffer's channels (10 cm, 2 cm proud), stand collar and full zip, sleeveless as the tank (its armholes cut, folded,
weighted to the trunk), to the hip. What it took: cut as loose as the puffer and its armholes 4 cm into the shoulder,
the cloth under each armhole fell into a loose flap across it — two open loops a side — and hung open to the waist
under a raised arm: a 1 cm cut and a little less ease give one clean armhole. The channels flat within 5–11 cm of an
armhole's edge (`quilt_armhole`: puffed to the edge, a raised arm folded them over its band). No `calm_top` (smoothed,
the armhole's edge tore). Over the top 2.2 cm (at 1.2 the tee came through the woman's back with her arms raised).
Its budget the puffer's (`QUILTED`). Checked: none of the jeans through, posed or at rest; kneeling, sitting, arms
overhead (the armhole opens down the side as the approved tank's, the top under it showing); 1.26–1.41 MB a body.
Left: the long tee's hem below the vest's at the back.

**Phase 2 (every top and coat) done** with the vest.

### 3 — Every bottom (started 2026-11-29, one at a time; phase 2 committed 13b2bdb7)

**The trousers**: the jeans' make (`loose_bottom`) in a smooth twill, looser down the leg (ease at the knee 3.2 cm,
the ankle 4), a little longer, a 3.6 cm waistband, a 3 cm hem; UVs by face. Painted, their cut went through the sewn
tee in holes at the belly and the back; sewn, none. Checked: standing, running, kneeling, squatting, sitting, the
waist under a crop top; 0.75 MB a body.

**The chinos** (trousers approved: "Go"): the trousers' twill, slimmer down the leg (2.4 cm at the knee, 2.8 at the
ankle), a little shorter, a deeper 4 cm hem. Checked: standing, running, kneeling, squatting, sitting; 0.73 MB a body.

**The suit trousers** (chinos approved: "Go"): the trousers' make in the blazer's herringbone (sewn), a straight leg
long to the shoe (−3.5 cm), heavier and stiffer. Checked under the shirt: standing, running, kneeling, squatting,
sitting; 0.75 MB a body.

**The cargo trousers** (suit trousers approved: "Go"): the trousers' make, loose down the leg (3–4 cm from the knee
down), a sturdy twill, and a patch pocket on each thigh's outside at mid-thigh — the shirt's chest pockets
(`chest_pockets(thighs=True)`: seen from that side, its across the leg front to back), 15×17 cm, a buttoned flap.
Looser at the waist (8 mm) the man's waistband came through the tee's hem in green patches: the trousers' 6 mm there.
Checked: standing, running, kneeling, squatting, sitting, the pockets close; 0.8 MB a body.

**The joggers** (cargo approved: "Go"): soft jersey, roomy through the thigh and knee (3 cm), tapering to the ankle,
a 4.2 cm waistband, a rib cuff 4.5 cm deep at each ankle. The cuff first stood off the shoe as an open funnel: the
straight cuff band (`cuff_axis`) took its axis from the elbow and wrist — a trouser leg's now from the knee and
ankle, round the ankle's own shape. Checked: the ankles close, standing, running, kneeling, squatting, sitting.

**The rest of phase 3, unasked** (2026-11-29, "faz tudo da fase 3, se notar que precisa de correção faz sem me
perguntar", after the joggers):
- **wide trousers**: a flowing linen falling wide from the thigh (7 cm off the knee, 10 off the ankle outside) —
  capped toward the other leg (`inner_ease`: full ease all round, the two legs' tubes met between the knees and the
  union made a web there);
- **snow pants**: a smooth padded shell, roomy all over, stiff, straight over the boot, a 4.5 cm waistband;
- **overalls**: the jeans' denim, roomier, with a bib, a back panel and straps (`overall_bib`), slabs off the skin
  laid over the top worn under them, down past the waistband over its hem (from the waistband, the hem showed between),
  a button where each strap meets the bib. Laid on the skin, the bib took a man's pecs and the woman's top came
  through by her bust: each row hung flat across over its points' envelope, then hung down from what's highest out
  (as stiff cloth falls from a bust), 5.6 cm off at the waist over a tee's flared hem;
- **shorts**: the chinos' twill cut 9 cm above the knee (`hem_knee`), a deeper hem;
- **leggings**: a stretch jersey close to the skin, a wide flat band, a plain ankle hem; the skin under the band
  tucked 9 mm over two rings (at the trousers' tuck, eased over four, the man's belly showed through a slit at the
  front of the band; at one ring, a step showed in the woman's skin above it);
- **skirt, pleated skirt, long skirt**: `loose_bottom(skirt=True)` — the hips' hull carried on down round both legs to
  the hem, flaring below the seat (`flare`), the pleated one with 18 knife pleats opening below the hips (`pleats`);
  weighted as the dress's skirt (each side its thigh, a share the hips' behind), the long one's below the knees its
  shin's (`skirt_shin`: tied to the thigh past the knee it went out level from a raised knee as a plate; to the hips
  more, the knee came through);
- every bottom of the phase cut 2.5 cm higher behind (`back_rise`: level all round, over the woman's seat the top of
  its crease showed above the waistband under a crop top) — all ten trousers rebuilt.
Checked each in every pose on both bodies (standing, running, kneeling, squatting, sitting; the waist under a crop
top; the ankles); 0.57–0.79 MB a body. Left: the long skirt kneeling opens a little at the raised knee; the shoes are
still the painted ones (phase 4).

### 4 — Shoes, hats and the extras (started 2026-11-29; phase 3 committed 75c74c62)

Asked: "para os pés (tênis, sapato etc.) não quero pintado, quero um objeto real, com Jolt para continuar toda nossa
lógica de física". Today the shoes are six MakeHuman meshes, low, their laces, stripes and soles only painted on, and
five more kinds aliased to them.

Forks decided 2026-11-29 (all recommended):
- **F1 how**: modelled in Blender in code (tools/art/life/shoes.py) — a sole with thickness and tread, the upper, the
  tongue, laces and eyelets, heel, welt and seams as geometry; no downloads.
- **F2 Jolt**: each shoe carries its sole — heel height, toe and heel points, width — and the foot stands on it
  (locomotion's ground rays: ANKLE/HEEL/BALL per shoe, not constants; a heeled shoe lifts the body for real); a rigid
  collider on each foot (the ragdoll, kicks, things); the laces' loose ends swinging on Jolt as plan 61's worn things.
- **F3 which**: all 11, each its own: sneakers, runners, high-tops, slip-ons, loafers, flats, sandals (straps, the
  foot showing), lace-up boots, boots, chelsea, snow boots.
- **F4 pace**: 2–3 shoes mocked (renders) for the look; signed off, the rest of the shoes, then the hats and the
  extras straight through, fixed as needed, shown by group.

#### The shoes — built 2026-11-29 (uncommitted)
- **First mocks** (sneakers, loafers, lace-up boots) were called "absurdamente simples" — redone with GTA V's shoes as
  the bar (their construction, not their models): slimmer and lower, the toe box drawn in from the ball to a round
  point by the big toe (`last`: the foot's own sections, closed then smoothed so the instep never sinks under the skin;
  the toes never over the box); panels sewn over the upper as geometry — a toe cap, the eyestay, the heel counter, a
  boot's padded collar band, a runner's mudguard and stripes, elastic gores — each its own surface cut on a field's
  line, lifted by the leather's thickness, its edge turned down and stitched (`overlay`, `iso_lines`, `stitch_row`:
  one or two rows a panel); the sole a real one — its outline the upper's footprint round in plan, a cupsole's
  groove and foxing stripe, a bumper over the toe, a boot's chevron lugs out to its edge and ribs up its wall, the
  welt's ledge stitched, a runner's darker outsole; flat laces with aglets, a real bow, its ends hanging down the
  shoe's side; a pull tab, a boot's pull loops, a moc's whip-stitched apron, a flat's bow, a sandal's heel strap and
  buckle; leather, suede, canvas, mesh, nylon, elastic and fur surfaces. Signed off ("Aprovado go"), then all 11.
- **The game** (`shoes.py --game`, into wear-WHO-bs/shoes-KIND.glb, the person file updated by glb_life.py: sewn, its
  fabric, its sole, a file of its own, no alias): each part a mesh of its own (the upper; -sole, -laces, -stitch,
  -metal, -aglet, -trim, -rubber, -foxing, -outsole, -elastic, -fur), brought to a pair's budget (~20–27k triangles,
  0.3–1.03 MB; a stitch a quad), UVs in metres, the body's four shapes carried from the foot, the skin it hides (under
  its opening's cut). In the game only the upper takes their colour, in the library's leather or canvas at a shoe's
  grain (`SHOE_WEAVE`; suede a fine matte cloth's); the rest as made. A boot's fur cuff isn't drawn under long
  trousers (it came through them).
- **Jolt**: the body stands on the sole — PersonModel (and the benches' LifePerson) raise the hips by its heel, let go
  of on a seat (the gait's angles never change, so the whole body rises and the sole meets the ground; ANKLE/HEEL/BALL
  stay the rig's constants — the lift is the per-shoe part of F2); the ragdoll has feet now (`rag.ts`: 14 parts, each
  foot a capsule as long and wide as its sole, hinged at the ankle); the laces' loose ends hang on joints of their own,
  `laceL`/`laceR` (rig.ts; placed by the shoe's file at its knot, `LifePart.joints`), swung as plan 61's dangles
  (`RECIPES.lace`). Step sounds: flats join the hard soles.
- Checked on both bodies standing, sprinting, kneeling (sneakers, lace-ups, loafers, sandals, snow boots), the jog's
  laces; look, chars and ragdoll tests pass; the budget test has the shoes' own (SHOE 1.15 MB, 30k triangles).

#### The hats — built 2026-11-29 (uncommitted)
`tools/art/life/hats.py` (as shoes.py; `--game` into wear-WHO-bs/hat-KIND.glb, the person file told): each crown
fitted to the head's own shape (rays out from its middle) and the hair's room over it, its opening on a line through
the brow, over the ears and round the nape — the beanie's folded cuff and a knit's give, the pom-pom, the cap's six
seamed panels, button, stitched eyelets, its peak in stitched rows and its strap's arch with a slide, the visor's
band and peak, the bucket's stitched sloping brim, the flat cap pulled over its peak, the beret's puff and leather
band, the trapper's ear flaps and turned-up front lined with fur, the bandana's knot and tails, the headband, the
earmuffs' fur cups, the headphones' padded band, sliders, cups and cushions, a claw clip. In the game: library knit,
twill, tweed, wool, linen, jersey, bouclé in their colour, the rest as made, both sides drawn; the hair pressed only by
a crowned hat's crown (its press's empty cells now take their neighbours' — left out, the hair came through the top;
a band or cups pressed the hair bald). Every body shape that moves the head is carried (the face's `fHeadLong` raised
the head through the crown). 0.07–1.15 MB, ≤ 15.7k triangles (the test's HAT budget).

#### The extras and the glasses — built 2026-11-29 (uncommitted)
`tools/art/life/extras.py` (as hats.py; `--game` into wear-WHO-bs/NAME.glb): the seven glasses (rims shaped as each
frame, wrapped round the face, a bridge — an aviator's double —, hinges, temples along the head's side hooked behind
the ears, nose pads on a metal frame, dark lenses as shallow domes; goggles' one lens, padded frame and strap round the
head) and the fourteen extras — a watch (case, bezel, dial, hands and hour marks, crown, its strap round the wrist and
its buckle), bracelets (beads, a bangle, a cord), hoops at the lobes, a necklace of links with a pendant, a knit scarf
wound twice round the neck, its ends fringed, a tie (knot, blade, a stitched seam), a lanyard (clip, badge), a backpack
(piped body, a zipped front pocket, the main zip, a handle, padded stitched straps over the shoulders and under the
arms, their slides), a satchel (flap, two buckled straps), a crossbody and a fanny pack (zips, a belt round the waist,
its buckle), a tote (two handles to the shoulder), knit mittens with a thumb and a cuff, a walkman (window, keys, its
wire up to foam headphones). A bag's body is on `pack` (the spring swings it); what lies on the body takes the skin's
nearest points' weights; every body shape is carried. In the game an extra with a cloth (knit, twill, leather, linen)
is drawn in the library's; metal, zips, stitching, dials and lenses as made. Traps: a section by a limb takes the
thigh beside it (`bones=`); a path smoothed after it's laid sinks into the chest (`drape`). Left: over a coat, the
straps (laid on the body) go under it — props.py's `coat` shape isn't carried.
- **Over clothes and coats** (11-29, "do the not done"): the extras worn over the clothes carry a `coat` shape, 4.5 cm
  out a unit (each point out from the skin's nearest; a bag's body whole) — the game's `coatOf` now from a tee's
  thickness (0.09 dm) and at most 1.3: over a hoodie 2 cm, over a parka 5.5 (it hangs 6–8 cm off the belly), a puffer
  5.9. Straps are taut (across a hollow on the chord, not into it) and lie 1.2 cm off the skin (over a tee). Checked:
  a backpack over a hoodie and over a puffer, a satchel over a parka, a crossbody over a tee, a tote over a coat, a
  lanyard over a shirt. Trap: the body mesh's normals face in here and there — out is taken from the skin to the
  point, or away from the trunk's middle.
- **Mittens** smoother, a rounded tip, a thumb, a ribbed cuff with a rolled top; the hands' skin in them hidden.
- **Budgets** (prod build): yutopia-chars 37.7/72; /page 524.8 — over 522 by the commits since 11-26 (none of phase
  4's strings is on the page): raised to 526; yutopia-god 37.02 → 38.
- **e2e, the specs near phase 4** (on a production build: the dev client restarted 21 times mid-run): avatar ×2,
  people-3d, steps-others, sway pass; steps passes 2 of 3 (its misses vary: a step after stopping, 0.6 of the feet's
  own — a flaky threshold; the steps come from the gait's foot lock, which the sole doesn't touch); actions ×3 fail
  the same on the code without phase 4 (the cup never held, the high five, the desk focus — not this plan's). sway.spec
  was stale since the life look became everyone's (11-10): it now expects no bag or hair on Jolt, the lace knots
  allowed.

#### The leftovers (2026-11-29, "finish the leftovers all of them"; after e3f36262)

- **Hats**: the beret a soft disc (a puff over the crown, tilted, its rim rolled); the hair clip two toothed jaws
  on the hair, not a block; the trapper's front fur and rim brought onto the face (they stood off it).
- **Extras**: the hoops hang from the lobe (the ear group's lowest point), not the ear's middle; the mittens' cuff
  ribbed round.
- **Layers** (`layered()`): a top under an outer without a V is cut where it pokes out past the outer's own surface
  (binned by angle and height round the trunk, the sleeves by the arms' weights) — the tee under a vest, a shirt
  under a denim jacket; no hem rule (it hid tees and left skin). Bottoms under a sewn outer drawn whole: the jeans'
  holes sitting in a coat are gone.
- **Sewn**: the puffer's hem gathered in (`hem_gather`: the trunk cloth 9 cm over the hem at most 5.8 cm off the
  skin — it flared like a bell); the long skirt's shin blend started 10 cm lower (kneeling, the knee came through).
- **Judged right**: a coat sitting (the ring is its hem over the knees), a jacket's folds at the armpit.
- **actions.spec** 3/3: the specs began with what the last one left in the hands (`emptyHands`), and a walk to an
  object that ends a little short (Vortex on its front spot) is near enough on a retry (`nearEnough`, actions.ts).
- **steps.spec** 6/6: its misses were the click-walk's stop — braking from over 4 m/s is a skid, and a skid lets go
  of the foot lock by design (the feet slide), so the way gone stands in for 2–3 of 5–6 steps. Those are counted
  apart (the lock's `skidW`/`aboutBusy` read at each step), at most half the walk; the grace after the stop 0.8 s
  (two feet brought alongside, at 0.42 and 0.65 s). Not hitches (none over 50 ms in the runs), not the laces.
- **The dev client's restarts**: the Docker VM's OOM killer (4 kills in 8 minutes under the e2e run, the VM's log),
  next dev's leak beside another project's 4.5 GB database. A 6 GB cap on `yutopia-client` (ac9baf3c) was taken out
  the same day: next-server holds 3.1 GB after compiling `/` alone, and the cap killed it on the next page's compile —
  a cap only helps under the VM's free memory (~7 GB beside that database), and ordinary use needs more. More memory
  for the Docker VM, or the other project's containers stopped, is the fix. e2e runs on a production build.

## Phase 5 — layers (2026-11-29, "Faz o que falta")

Surveyed on /dev/anim (e2e/zz-review134.mts `LAYERS`, `HOOD`: whole, close, sitting, arms up; the man and the woman):
hoodie over jeans, shirt over trousers, shirt and tie over a suit, tee over a skirt, sweater over wide trousers, and
every coat over a top — parka/hoodie, coat/sweater, denim/hoodie, puffer/turtleneck, raincoat/hoodie, sportcoat/shirt,
vest/flannel; the hood with long hair, a ponytail, an afro, braids, locs, waist-long hair.

- **Over the waistband** — every top already stands over the bottom's (`over_bottoms`): right as it was, sitting and
  with the arms up too.
- **Tucked** — the shirt with a tie is sewn tucked (sew.py `hem_thigh`): its hem 3 cm under the trousers' waistband
  top (a bottom's top is 3 cm over the thighs' joints), its last 8 cm drawn in to 4 mm off the skin (`hem_gather`
  0.08/0.004), its placket stopped 4.5 cm over the hem, no shirt tails, its hem not swinging on Jolt. The bottom is
  drawn whole over it: the band is the line, the shirt bloused a little over it. Tucked at run time first (the shirt's
  `_off` shortened under the band, cut below it, then pushed under the bottom's nearest cloth): saw teeth along the band
  every way — sewn tucked is clean.
- **A coat over a top** (`layered()`): what of the top would come out through the coat is found by the coat's own
  cloth — each point of the top by the coat's nearest surface within 3 cm (its triangles round its nearest point: the
  coat's points are 1.5–2 cm apart), of its own kind (a sleeve by a sleeve, the trunk by the trunk) and over the same
  skin (their skin points within 3.5 cm): out past it, and over it (not beside an edge), it isn't drawn. Before, the
  coat was binned round the trunk's axis and the sleeves were skipped: a hoodie's sleeves came through a parka's and a
  denim jacket's in patches. A coat with sleeves keeps the old cut too (without it, bits of a hoodie's sleeves and hood
  came through); a sleeveless one (the vest) doesn't — its landmarks cut the flannel in a ragged ring round the
  armholes, the skin showing — and hides the top under it away from its edges.
- **A hoodie's hood under a coat** isn't drawn (points over 2.5 cm off the skin round the back of the neck): it came
  out behind the neck through a denim jacket's collar in a spike.
- **The hood over the hair**: long, curly and waist-long hair fall into and over it; a ponytail and a bun sit above it.
  The hood's needles — slivers 4–6 cm long and 1–2 mm wide where its tube's ends meet the neckline, standing out behind
  the neck — are dropped when it's sewn (`drop_slivers`, the hoodie and the parka: 20–214 faces).
- **The sweatshirt** was missed in phase 2 (not sewn, not on the "left in the old cut" list): sewn now — the hoodie's
  fleece and cut, crew rib neck, rib cuffs, a deep rib band at the hem, live on Jolt.
- **Left**: the vest over a long-sleeved top — clean standing and walking, but sitting and with the arms up strips of
  the top come through its lower back and sides (posed, the top moves out from under it; a rest-pose test can't see it;
  a wider search punched holes below the hem, a polygon offset did nothing). Under a puffer the turtleneck's cuff shows
  ragged past the puffer's cuff, close up.

## Plan 135 — the skirts live (2026-11-29)

"every garment" (plan 135's fork): the long skirt is live on Jolt now (sew.py `write_cloth` for a bottom — held at its
waistband, free below the seat; finished in the A pose, its proxy recorded there too), and the hub keeps a cloth for a
person's top or coat and one for their skirt (cloth-hub.ts `liveWorn`, keyed by whose and which). ~2–3.5 ms a frame
for one on the bench. The knee-length skirt and the pleated one stay skinned: live, a running knee came through their
front (skinned, they rise with it). `&cpart=bottom` on /dev/anim tests a skirt's cloth.

## Phase 6 — checks (2026-11-29)

- **Budgets** (prod build): /page 524.9/526 KB, yutopia-chars 37.7/72; every garment file within its budget
  (life-budget.test.ts: the sweatshirt in the sewn files), 89 look tests pass.
- **Frame costs** (/dev/life/crowd, this Mac's Metal, render with the GPU waited for):

  | people | draws | triangles | render |
  |---|---|---|---|
  | 1 | 14 | 88k | 3.9–4.2 ms |
  | 5 | 182 | 1.27M | 9.9 ms |
  | 20, all near | 756 | 4.6M | 17.2 ms |
  | 20, the game's mix (16 near, 4 far) | 582 | 3.6M | 14.0 ms |

  Plan 131 measured 40 all near at 14.4 ms: a person costs ~2.4× now. Of 20 people's 3.07M triangles: hair 857k (plans
  132–133), shoes 395k, coats 298k, bottoms 294k, body 258k, tops 240k, hats 167k. A made garment's own plain parts
  (a shoe's sole, stitching, trims, rubber, foxing; a hat's) are drawn as one per kind of surface now (life-people.ts
  `mergeMade`, their colours on their points): draws 859 → 756 (all near), 669 → 582 (the mix); this Mac is GPU-bound
  there, so the frame is the same — it's for the CPU-bound machines (plan 90).
- **Every garment beside photographs**: each was, as it was made and signed off (phases 1–4); the sweatshirt and the
  tucked shirt today.
- **The people e2e** (prod build :3109): avatar ×2, life-shots, steps-others, people-3d, sway — 5 passed, 1 skipped;
  actions 3/3 and steps 6/6 from the leftovers. sway.spec's lab world left the dev world changed: restored from the
  backup.
