# Plan 142 — the long hair, rethought

2026-12-01, the user, after the locks (plan 133 §Locks) and the swing (§Soft and swinging): "No, the hair's very ugly,
still in the shape of the character's shoulders when they walk and run. Let's rethink this, ask me questions."

## Why it's still the shoulders' shape

- **The shape is the body's.** groom.py lays every long hair along its style's clay block, and below the neck it's
  kept a shirt's depth (2–3 cm) off the skin — the hair *is* a shell round the shoulders and the back. Real long hair
  hangs from the head by its weight and touches the body only where it rests on it.
- **The body moves it.** Each hair point takes 15% of the nearest skin's bones (shoulders, chest, spine) and 85% the
  one `hair` bone at the crown: walking, the shoulders and the chest carry the hair with them, a cape; the bone turns
  all of it at once.
- **The swing is fake.** The shader sway (plan 133) moves card points by a head-driven spring — nothing hangs, nothing
  touches the body.

## Decided (2026-12-01, asked)

- **Reference: RDR2 / GTA V** — game-realistic: defined locks hanging by gravity, shine and see-through tips, not a
  mass of single strands.
- **Fall: loose, by gravity** — straight down from the head like a curtain, apart from the body: on the back only where
  it rests, over the shoulders and down. Not the shoulders' shape.
- **Movement: real physics** — each lock a physical chain that hangs, swings and hits the head, the shoulders and the
  back, then settles; near people only (the rest hang still with their head).
- **Scope: every long loose style** — long, waist, swept, wavy, curtain, both bodies; the others (curls, braids, tails)
  after.

## Proposal

1. **The shape, hung (Blender, groom.py).** Each lock grown from its roots on the head, then *dropped*: a rope of
   points under gravity, held at the head, kept out of the head, the neck, the shoulders, the back and the chest
   (over clothes: a shirt's depth) — simulated offline until it rests. Where it rests is where it touches; elsewhere it
   hangs. The cards of a lock laid round its hung rope (locks as plan 133: gaps, own lengths, feathered ends).
2. **Skinned to the head alone.** The hair's points weighted to the head (and its own lock data); none of the
   shoulders, the chest, the spine — the body no longer drags it.
3. **The locks' chains (runtime).** Each lock a chain of ~6 points from its root, its rest the hung rope in the head's
   space. Stepped every frame near: gravity, its length, kept out of capsules on the body's bones (head, neck, chest,
   spine, shoulders, upper arms), damped; anchored to the head. Its points' offsets from rest sent to the hair's shader,
   which moves each card point by its lock's chain at its place along it.
4. **The look.** RDR2-like: the strand sheet's shine (two lobes, along the strand), see-through tips, a few loose
   strands, the inner layers darker; checked against reference stills.
5. **The old ways off.** The `hair` spring and the shader sway (plan 133) off for these styles.

## Forks (decided 2026-12-01, asked one by one)

- F1 the chains' physics → **our own rope solver** (Verlet/PBD in the client: gravity, length, capsules, damping), not
  Jolt bodies.
- F2 who swings → **everyone in view** with long loose hair (not only me + 6 near): the solver must be cheap enough.
- F3 sign-off → **straight through**: shape, physics and look built at once, shown at the end.
- F4 wind → **yes, outdoors**: the weather's wind pushes the locks outside; none indoors.

## Phases (after the forks)

0. Reference stills (RDR2/GTA V long hair, front/side/back, standing/running) — what "right" looks like.
1. The hung shape in groom.py (rope drop + collisions), one style (long), stills.
2. All five styles, both bodies; skinned to the head; lock data (lock id, place along it).
3. The chains at runtime: solver, capsules, the shader's chain deformation; me first.
4. Everyone in view (F2), wind outdoors (F4); the old spring and sway off for these.
5. The look pass (shine, tips, strays) against the references.
6. Checks: units (the solver), stills standing/walking/running/turning, the world run probe, budgets, frame cost.

## Built (2026-12-01, straight through — F3)

- **Hung (groom.py `hang`)**: a lock style's free hair from where it passes the ears' height down is a rope of 2 cm
  steps dropped 60 times: gravity, its root leaving along the hair's way, a little smoothing, its lengths from the root,
  out of the head (as far as it leaves it) and the body (1.8–3 cm over it under the neck). Three things it took
  (stills each, woman and man): **friction** — where it rests it holds (70% of its slide kept off: without it the side
  hair slid down the shoulders' slope onto the arms, wings); **dropped narrower** — the clay's path pulled 55% in
  toward under where it leaves (held by friction where the clay spread it, it stayed a cape over the shoulders);
  **held together** — each step 4% toward its fall line (alone, a hair slid sideways off a broad back, the waist
  style shoulder wide). The locks' clumping before, their wave after, then the old stand-off as a last push out.
- **On the head alone**: lock styles' cards weighted to `head` only (none to the shoulders, the chest, the spine), their
  scalp without the `hair` bone — so no `hair` spring on them.
- **The chains' data**: the cards' colour (floats) is R the lock's chain / n (the style's `locks` count, odd layers
  half way between two), G how far down from where it leaves the head (m), B its gain; the node's extras `locks`.
- **The chains (chars/hair-chains.ts)**: each chain's rest from its cards (binned every 6 cm, each bin's mean slid
  along to its own distance), up to 14 points. Every frame (everyone on screen — F2; held off screen, with reduced
  motion, first person): Verlet, 1–3 substeps at 60 Hz, drag, gravity, the weather's wind out under the sky (F4:
  0.5 + 3.5 × storm m/s², gusting, each chain out of step), drawn to its rest (firm at the root, 2% at the end), its
  lengths from the root down, out of 7 capsules (the skull, the neck, the trapezius, the trunk's two sides, the upper
  arms — each no deeper than the chain's rest lies in it: the groom hung it over clothes, the capsules are rough).
  Each point's offset from where the head alone carries it → a float texture (m × n).
- **The shader (life-people.ts groomPiece)**: each card point moved by its two chains' offsets at its distance down
  (texelFetch, linear between points); the old shader sway (plan 133 §Soft and swinging) and `lagLocks` gone.
- **Tests**: chars/hair-chains.test.ts — the rest from cards, still standing it stays, a sudden step leaves the end
  behind then settles, leaning back it lies on the body not in it, held: no offsets.

### Checked in the game (2026-12-01, the run probe and the wardrobe)

- **Reset every frame**: the "teleported?" check read chain 0 — the face's side, empty, never stepped: 0.6 m on, every
  frame was a start over and the hair rode the head stiff, flung round it in a strafe. Now the first chain with points
  (test: a lock on a later chain still trails a run).
- **The shirt through the hair on a broad back**: the trunk's capsules are smaller than a man's back; as the pose
  pushed the back out the hair stayed. A point lying within 9 cm of a capsule at rest now keeps at least its rest's
  distance from that bone (lifts off, never sinks in); one inside at rest no deeper; one far off out of the capsule.
  And the hang over the body 2.6–4 cm (1.8 was a T-shirt's own depth).
- **Cost**: one person's waist hair (26 chains, 286 points, 7 capsules, a run) 0.016 ms a frame on the M-series
  (node, the build machine busy) — 30 long-haired people in view ≈ 0.5 ms.
- **Flung at a turn, streamed level at a sprint**: all its damping was the air's on its world speed (4.5/s: a 6 m/s
  sprint was a gale). Now damped 5/s as it swings against the head and only 0.9/s by the air, and no point further from
  where the head carries it than 0.6 × its distance down (~35°). Tests: a 180° turn in 0.3 s never lifts an end to the
  head's height; a 6 m/s sprint streams it back < 15 cm.
- **Not done**: the hair's shadow is drawn where the head alone carries it (three's own depth pass, unpatched); the
  look pass against RDR2 references (shine, tips) — the run's stills at night show the locks thin and stringy.

### The user's video (2026-12-01, 21:22): the back still the back's shape, stiff

Walking and running, the back's hair lay on the back as a shell and went with it — never fell off the leant back, never
swung. Five things under it, each found in the run probe (Bia long, Cai waist; chains dumped per point: offset and turn):

- **Drawn to its combed rest all the way down.** Each point was pulled to where the head carries it (2% a step even at
  the end, 30% by the root) and its swing against the head damped 5/s: the rest beat gravity, the hair rode the head
  and the trunk. Unit run (4 m/s, a stride's bob, the trunk leant 17°): the end 2 cm from where the head carries it,
  5.5 cm off the back. Now held only over the skull (the first 16 cm, firm → none) and a trace below (0.4%); below, by
  its weight; swing damped 1.2/s; touching the body it keeps 40% of its slide (friction). The same run: it swings > 6
  cm free and hangs ~9 cm off the leant back.
- **One chain for locks that part.** A chain was a place round the head; at the sides its locks (the layers', or one
  lock's own cards) fall some before the shoulder, some behind — the chain lay over the shoulder's top between them and,
  hung free, its last 15 cm jumped front to back: strays at the shoulders. Now `splitLocks` (load, ~15 ms a style): the
  cards found by their triangles, grouped by groom chain (the odd layers' their own), each group split by 2-means where
  its cards are 30 cm down if they part > 8 cm: a chain each — 24–26 locks → 49–146 chains.
- **Chains with no points.** Bins were cut at the first empty one; locks that start lower than where the hair leaves the
  head had none — 15 of the long hair's 110 chains — left combed over the shoulders as the rest fell: a collar. Now
  empty bins before and between are taken from their neighbours.
- **Cards only moved, not turned.** A lock that lay across the shoulder, fallen off it, kept its cards flat across the
  air. Now each chain point also writes where the head carries it and its turn (rest way → way now, its two segments'),
  and the shader turns each card point (and its normal — the edge-on fade read the old one: speckle) about it; less by
  the root (none at 0, whole from 20 cm).
- **Folded, fanned.** Pushed off the capsules point by point the shoulder locks zigzagged (turns of 100–150° at 2–8 cm
  offsets); a hundred free locks each swung their own way and fanned out over the shoulders. Now a bend (each segment
  drawn to keep its rest turn from the one before: soft, firm past ~23° — firm all along made a rod that rode the head
  again), the swing limit before the lengths (after them it bent the ends into hooks), and hair on hair: each point's
  offset and speed drawn 20% / 35% a frame to its neighbouring locks' (within 5 cm, up to 6). Real waist groom after a
  run and a dead stop: 919 of 920 points within 20° of their rest bend.
- **Cost.** 110–146 chains: 0.12–0.22 ms a person a frame (node, M-series). So the near step every frame (< 6 m), every
  2nd to 15 m, every 4th past (one step with the time together); offscreen held as before.
- **Tests** (chars/hair-chains.test.ts, 11): running, the ends swing free off the back — and stopped dead, bent never
  folded; one place round the head whose cards part: two chains, each its own way; each point's turn is its lock's;
  leaning far back it hangs off the head, out of the trunk.
- **Still the look's**: the speckle at the nape (thin hair over the neck, the wall through it) is there with the chains
  held still too — the look pass; and the hair's shadow is still drawn where the head alone carries it.

### The look pass (2026-12-01, 22:00–23:00)

Shot first (the wardrobe's studio in the day, the farmhouse at night, `e2e/zz-hair-run.mts` LOOK=1 / `zz-cas-look.mts`),
each suspect switched off live (the groom's shader swapped in the page, no rebuild):

- **The nape speckle was the shine.** Off the sky's light, off the soft edge: still there; shine off: gone. Each
  strand's shine was its own brightness (×0.45–1.45 at random) and the coloured lobe ~7× the hair's own light — where the
  light struck along the hair (the nape, over the shoulders) a grey speckled band, the wall seeming through. Now after
  RDR2: one band waving across the locks — each lock's highlight shifted along it by its clump (~7 cm noise) and a little
  by its strand, its brightness nearly even; the white lobe narrow, off the outer strands only; the coloured one 0.55 ×
  the hair's colour, dimmer inside. The lamps light the shine too (indoors at night it had none). `lifeGroomShine`, the
  face's hair still ×0.25 (`LIFE_GROOM_SHINE`).
- **Inside darker, the tips lit through**: the strands deep in a tuft ×0.45 (0.6); the light from behind ×1.4 at the tips.
- **Cut off across the chest** (near, < 2.5 m): the hair pass draws near hair only inside a ball round the head (0.54 m
  under it) — the waist style ended in a straight line at the chest. The ball now grows down to the hair's ends (how far
  under the head it hangs at rest, from the head's bind) and round them as they swing.
- **A net of strands near**: cut by coverage, the long locks read as single strands with the wall through them. Each
  strand fuller: coverage 1 − (1 − a)^2.5.
- **Its shadow where the chains hang it**: three's depth and distance materials with the chains' move
  (`GROOM_DEPTH`/`GROOM_DISTANCE`, the chains set in onBeforeShadow) — far hair; near hair still casts none (the hair
  pass's layer, plan 132).
- Not done: loose stray strands (the groom's, groom.py); the near hair's shadow.

### "Horrible, the hair going side to side, all messed up" (the user, 2026-12-01, 23:00)

Recorded (the run probe's SEQ: a run, a turn each way, a stop, a stand — the page's screencast, ~40 fps) and measured
offline (`.probe/motion.mts`: the real groom on a stand-in body — run with a stride's sway, 90° turns, a stop): at each
turn the ends swung out ~20° across the body and took ~1 s back; running straight they swayed side to side; neighbouring
locks parted 3–5 cm; front locks thrown over the shoulder by the running arms stayed there folded 100–130°, their cards
turned with them — a rope out to the side.

- **Across the body damped and held** (`SIDE_DAMP` 8/s, `SIDE_SWING` 0.14 of its distance down), along it freer
  (`SWING_DAMP` 1.2 → 2.5/s): real hair rests on the back and its locks rub — it bounces, it doesn't flag.
- **Held together more**: neighbours within 7 cm (5), up to 8 (6), drawn 45% / 65% a step (20 / 35).
- **Standing upright it settles to its hang** (`SETTLE` 3% a step, eased in over ~0.7 s after the head slows under
  0.8 m/s, none leant back or lying); moving, none.
- **Its cards turn with the lock 55° at most** (`MAX_TURN`): folded past it, they stood out as a rope.
- Waist, the same run: across the body mean 0.136 → 0.059 of its distance down, worst 0.36 → 0.13; neighbours apart
  1.9 → 0.8 cm; settled after the stop 1.3 → 0.23 s. Tests: a quarter turn running swings < 7.5 cm across and is back
  within a second (fails on the old tuning: 15 cm); a thrown, folded lock falls back, cards ≤ 55°.

## Few bones (2026-12-01, 23:00–23:30)

The user's video: "moving horribly", "standing in the office it keeps moving", "close to the camera the hair suddenly
goes very thin". The tuning of the side damp was the wrong road; asked what few bones would change, they said try it.

- **Guides, not locks.** `guideLocks(geo, K = GUIDES)`: 9 guide chains on a ring round the body, front left → back →
  front right. Each card (union-find on its triangles) is placed by the angle round the neck's middle of its point
  nearest 30 cm down; the ring spans the 2nd–98th percentile of those angles. A card is whole on one place (no tearing
  inside a card), its `_groom.r` blending the two guides either side (tent weights in `chainRest(geo, K, true)`). Ring
  neighbours k±1 hold them together. The 60–140 separate lock chains flapping out of step are gone.
- **Standing still it moved: the step's time.** Stepped by each frame's own time (10 ms, then 20 ms, then 12…), the
  Verlet read the head's move as a change of speed: the back's tip jittered ±10–26 mm frame to frame in the office
  (zz-hair-run IDLE=1). Now near hair steps in fixed 1/60 s steps (`STEP_H`, ≤ 3 a frame, a frame short of one keeps the
  last offsets, carried by the head); far hair (`every` > 1) as before. In game the tip: ±3–4 mm, smooth. Offline
  (.probe/idle.mts, frames 10–25 ms): 0.80 → 0.23 mm a frame mean, 29.8 → 3.4 max. Test: "long hair standing, swaying
  a little, frames uneven" — 1.11 mm a frame on the old step (fails), 0.11 now.
- **Thin up close: the hair pass.** Under 2.5 m hair is drawn again multisampled with alpha-to-coverage (alphaTest 0.3,
  sharpened by three): long cards' soft tips went to nothing. Chained (long) hair now never takes the near pass
  (`registerHair(…, soft)`): its core at 0.5 and its blended edge as at any distance. 1.3 m vs 3.5 m: the same mass.
- Also: IDLE_DAMP (swing damped harder standing a while), MAX_TURN 55° on the cards' turns.
- Offline metrics (motion.mts, run/turn/stop): waist sideways mean 0.042 max 0.138 of down, neighbours 1.9 cm mean,
  settles 0.32 s; long 0.034 / 0.127, 1.0 cm, 0.22 s; folds > 45°: none in any style.
