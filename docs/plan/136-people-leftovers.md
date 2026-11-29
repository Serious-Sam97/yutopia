# Plan 136 — The people's leftovers

Asked 2026-11-29, after plans 134 (the clothes) and 135 (live cloth) were done and committed (e5f9eab7):

> Wrap all of these and lets plan

Status: **built 2026-11-29** (below, "What was done"; F1 not met — the vest posed); forks decided 2026-11-29 (asked one by
one):
- **F1a** — under a coat, the top's cloth it covers drawn in toward the skin (no pose brings it out, nothing hidden);
- **F2b** — the knee-length and pleated skirts live on Jolt, the thighs' capsules fuller and the front's swing held
  near the knees;
- **F3a** — a lighter hair past a few metres;
- **F4a** — the fur items' pictures rendered from the made trapper hat, mittens and fur-cuff boots;
- **F5a** — the docker dev client on `next dev --turbopack`;
- **F6a** — straight through, no sign-offs, stills by group at the end.

Everything left open by plans 132–135 and the day's checks, in one place: the layering defects still seen, the short
skirts not live, the people's frame cost, the missing item pictures and the dev stack's memory.

## What's left (as found 2026-11-29)

1. **A vest over a long-sleeved top** — clean standing and walking; sitting and with the arms up, strips of the top
   come through the vest's lower back and sides. `layered()` tests at rest: the pose moves the top out from under the
   vest, and a rest-pose test can't see it. (Tried: a wider search punched holes below the hem; a polygon offset did
   nothing — they are real pokes, not depth ties.)
2. **A sportcoat over a shirt** — a patch of the shirt on the woman's jacket side, under the lapel (the V rule draws the
   shirt 7 cm past the V's sides; there it comes through the coat).
3. **The hoodie's neckline inside its hood** — a small ragged notch, close up (the needles are gone).
4. **The turtleneck's cuff under a puffer's** — shows past it, its edge ragged, close up.
5. **Pinholes** — a few pixel-sized holes in the sweatshirt's cloth (seen close up on the woman's hem and back).
6. **The ponytail under a hood** — read as a solid block in the hood stills; not checked whether that is the style
   itself or a fault.
7. **The short skirts not live** — the knee-length and pleated skirts stay skinned: live, a running knee came through
   their front (skinned, they rise with it).
8. **The people's frame cost** — a person costs ~2.4× what they did after plan 131 (20 near: 17.2 ms render on this Mac,
   GPU-bound, 4.6M triangles). Of 20 people: hair 857k triangles, shoes 395k, coats 298k, bottoms 294k, body 258k.
   Draws were cut 12% by `mergeMade`; the friends' machines are CPU-bound (plan 90).
9. **Item pictures** — fur_hat, fur_gloves and fur_boots (plan 126's hide crafts) have no rendered picture
   (tools/art/items/render_items.py → public/life/items/): their drawn icon shows, and each load asks for a 404.
10. **The dev client's memory** — `yutopia-client` runs `next dev` with webpack (docker/compose.yaml), leaks per
    recompile, and the Docker VM (15.6 GB, beside another project's 4.5 GB MSSQL) kills it under load; a 6 GB cap
    killed ordinary use. The package's own `dev` script already uses `--turbopack`.
11. **Not pushed** — main is 10 commits ahead of origin.

## The forks

- **F1 — the vest (1).** a) under a coat, the top's cloth the coat covers drawn in toward the skin (its `_off` shrunk
  where the coat lies over it, at rest) — so no pose brings it out; nothing hidden, no holes · b) hide all the top's
  cloth the coat covers (holes possible looking up under a hem) · c) leave it.
- **F2 — the short skirts (7).** a) stay skinned · b) live, with the thighs' capsules fuller and the front's swing held
  near the knees · c) live at the back and sides only.
- **F3 — the frame cost (8).** a) a lighter hair past a few metres (fewer cards, the same look at that size) · b) a cap
  on how many people near are drawn full · c) both · d) leave it.
- **F4 — the item pictures (9).** a) rendered from the made trapper hat, mittens and fur-cuff boots
  (render_items.py) · b) their own models for the hide crafts · c) leave the icons (and stop asking for the files).
- **F5 — the dev client (10).** a) the container on `next dev --turbopack` as the package's script · b) more memory for
  the Docker VM (the user, in Docker Desktop) · c) both · d) leave it.
- **F6 — how we work.** a) straight through, stills by group at the end · b) each item shown before the next.

## Phases

### 0 — The small ones (2–6)
The sportcoat's side patch (the V rule's side reach where the coat is over the shirt), the hoodie's notch, the cuff
under a puffer, the pinholes (found and closed in sew.py or at load), the ponytail looked at alone and in a hood.

### 1 — The vest (F1)
As decided; checked over every top (tee, shirt, flannel, hoodie, sweater, turtleneck) sitting, kneeling, arms up,
running, on both bodies.

### 2 — The short skirts (F2)
As decided; checked running, kneeling, sitting, on both bodies; the cloth's cost.

### 3 — The frame cost (F3)
As decided; /dev/life/crowd 1/5/20 before and after, the look at each distance.

### 4 — The item pictures (F4)
As decided.

### 5 — The dev client (F5)
As decided; a recompile loop's memory before and after.

### 6 — Checks
Budgets, the look tests, the people e2e on a production build (avatar, life-shots, steps-others, people-3d, sway — the
dev world backed up and restored), the stills; then push, when asked.

## What was done (2026-11-29)

**Phase 0 — the small ones.**
- **Sportcoat side patch: fixed.** The rest-pose poke-through test (the top by the coat's own surface) runs under coats
  with a V too. A V's neckline is left out of it: cut there, the skin showed beside the shirt's collar.
- **Ponytail: as made.** Its geometry hangs 6–11 cm behind the head, as plan 132 grooms tails, and the hair joints match
  the person file's. It reads solid on the bench at close range.
- **Left:** the hoodie's notch, the turtleneck's cuff under a puffer and the pinholes (all close up).

**Phase 1 — the vest (F1a): not met.** Five ways of drawing the covered top in toward the skin were tried and measured
(`layered()`), and none was kept:
1. By the coat's nearest surface in space: a puffer vest 4–6 cm off the body was out of the flannel's reach (6.8k of its
   10.8k points unmatched).
2. By the skin both are anchored to: the two garments' anchors were 1.3 cm apart radially, with a median gap of 4.2 cm.
3. By bins round the trunk and along the arms, drawn in to 3 mm: the vest's back stayed clean at rest, but posed the
   strips stayed. The vest's quilt rows and stitches are edges everywhere, so edge zones covered 70% of it.
4. The same, with partly covered bins drawn in to just inside the coat.
5. With an erosion so nothing drawn in borders a visible point.

Each round, the drawn-in cloth next to visible cloth made walls that came out through the coat's band: red bits on a
hoodie under a denim jacket. The draw-in is out. The vest is clean standing and walking; sitting and with the arms up,
strips of a long-sleeved top come through its lower back and sides, as before.

**Phase 2 — the short skirts live (F2b).**
- The knee-length and pleated skirts are live on Jolt.
- Their fronts are held near the knees (sew.py `knee_hold` 0.9: the front's swing ×0.1 over the last 16 cm), and the
  thighs' and knees' capsules are fuller for a skirt (the leg's 95th-percentile outside + 8 mm).
- Side by side with skinning, the sprint's frames are the same. The knee comes over a knee-length hem either way — that's
  the skinning, not the cloth.
- 1.8–3 ms a frame for one on the bench.

**Phase 3 — lighter hair (F3a).**
- At the middle level (3.5–11 m) a groom is drawn with about half its cards (`LifePerson.setLight`): each card found once
  as a joined piece and kept by a hash, the thinned index shared by everyone wearing that hair.
- Crowd stills before and after read the same.

| 20 people | triangles | render |
|---|---|---|
| all near, before | 4.6M | 17.2 ms |
| all near, after | 3.6M | 13.7 ms |
| the game's mix, before | 3.6M | 14.0 ms |
| the game's mix, after | 2.9M | 12.5 ms |

| 5 people | render |
|---|---|
| before | 9.9 ms |
| after | 8.6 ms |

**Phase 4 — the fur items' pictures (F4a).**
- fur_hat from the trapper, fur_gloves from the mittens, fur_boots from the snow boots and fur_coat from the parka, in a
  fur brown.
- Shot on /dev/anim (`itemShot`: only those parts, framed to them as posed) on black and on white, the alpha from the two
  (e2e/zz-items.mts, the scratch matte script), 256 px WebP in public/life/items.
- 16 items still have only their drawn icon (food, hides, umbrella, egg, milk) — not this fork's.

**Phase 5 — the dev client on Turbopack (F5a).**
- docker/compose.yaml runs `next dev --turbopack`.
- The same loop (a fresh container, `/`, /dev/anim, three edits with pages between): webpack 3.0 → 3.2 GB, Turbopack
  2.7 → 2.9 GB — about 300 MB lower, the same growth.
- The pages compile and render (/, /dev/anim, /dev/life/crowd; the bench's stills).

**Phase 6 — checks.**
- Types, Biome, 124 look and chars tests pass.
- Prod build: /page 524.9/526 KB, yutopia-chars 37.7/72.
- People e2e on :3109 (avatar ×2, life-shots, steps-others, people-3d, sway): 5 passed, 1 skipped.
- The dev world was backed up and restored after sway.spec's lab world.

## The rest of it (2026-11-29, "go for still left")

- **The vest, a sixth way: not met.** The top's cloth under a coat took the skinning of the coat's nearest point (by
  bins), so the two bend alike. With the flannel hidden there are no strips, so the strips are the flannel's own sleeve
  caps by the armholes: they move with the shoulders and swing out across the vest's back. With the vest's trunk
  skinning, the arms-up pose stretched the flannel into a sheet. Reverted. The vest over long sleeves sitting and with
  the arms up stays as it was; what's left to try is cloth-on-cloth (the top live under the coat's capsules).
- **The hoodie's holes: fixed.** Plan 134's `drop_slivers` cut 30 holes in the hoodie's sides and hem — it took slivers
  everywhere. Now only round the neck (22 cm of its joint); the hoodie and the parka re-sewn. The needles stay gone. The
  last small loops are the drawcords' open ends.
- **The hoodie's neckline tabs, close up: left.** Tapering the hood's ends didn't move them (they aren't the tube's
  ends); the taper was taken out to keep the hood as signed off.
- **The turtleneck's cuff under a puffer: left.** Its rib is wider than the puffer's gathered cuff and shows round it.
  The forearm cut up to the coat's cuff changed nothing and was taken out.
- **The sweatshirt's pinholes: none.** No holes in its mesh (no border loops but its openings) — the specks were shading.
- **The 16 items without a picture: made.** umbrella, bread, seed, nut, apple, carrot, meat, cooked meat, raw fish, the
  five hides (fur, pelt, leather, wool, feathers), egg and milk — small models in render_items.py (its `ball` and
  `sheet`), rendered with `--game` to public/life/items like the rest. Every item in `ICON` has its picture now.
- Checks: types, 124 look/chars tests (each garment file within its budget).
