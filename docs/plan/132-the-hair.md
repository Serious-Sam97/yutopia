# Plan 132 — The hair

Asked 2026-11-27, right after plan 131's new body became the default:

> Ok agora vamos trabalhar nos cabelos, eles estao com uma qualidade muito baixa e acabam deixando o todo muito
> estranho

Status: **investigated 2026-11-27; forks decided 2026-11-27** (asked one by one):
- **F1a** — our own groom in Blender, baked to cards (no strands for now);
- **F2c** — all 24 styles remade, and new ones added;
- **F3c** — hair, brows, lashes and beards. The user, with it: *the beard sits wrong — higher than the mouth*
  (on the new body; fix it first);
- **F4a** — a painted hairline in the skin under every style; buzz and fade as that plus very short cards; no fur
  shells on the head;
- **F5b — hair-only MSAA** (chosen 2026-11-27 after seeing both on the sample): a multisampled pass for hair
  near the camera, its cost measured on Low/Medium/High, the soft edge the fallback on Low;
- **F6a** — a sample of four styles and a beard to sign off, then the rest straight through.

## What we have (2026-11-27)

The wardrobe's 24 hairs (shared/avatar.ts `hair`) come from four places (`tools/art/life/hair.py WARDROBE_HAIR`,
`wear.py GARMENTS`):

| how | styles |
|---|---|
| Sketchfab CC BY works, fitted on our head, a buzz fur under each (plan 74/75) | short, long, curly, bun, afro, bob, mohawk, ponytail, spiky, wavy, cornrows, swept, curtain |
| MakeHuman's CC0 pack | crew, slick, pixie, braids |
| our fur shells | buzz, fade |
| plan 74's own cards and caps | undercut, topknot, highpony, pigtails, locs |

The files: one 1024 px colour texture each (alpha in it; no root, depth, id or flow maps), 1–26k triangles.
The light: plan 74's `HAIR_PIECE` (two Kajiya-Kay lobes, a card's normal bent across it) on a physical material;
the edge: a core cut at alpha 0.5 plus a blended fringe (`softEdgeMesh`) — the frame has no MSAA.

## What's wrong (the survey: `design/screens/life/p132/survey/`)

Every style, man and woman, on the new body: close front, ¾, side, back and waist up (`e2e/zz-hair132.mts`);
`hair-man-old-1.png` four of them on MakeHuman's body.

1. **A field of black dots on the forehead and temples** on nearly every style: the buzz fur laid under the
   imports, cut per pixel with no anti-aliasing, reaching past the hairline. On the new head it reaches further
   (the hairline moved with the cage). Buzz and fade are only this: a dotted, patchy scalp with triangles of skin.
2. **Others' work at its worst**: spiky and the afro are leaf-like slabs; wavy and swept are wide flat planks with
   shards floating off them; locs are bent boxes; pigtails are wire frames; the bun's front hangs across the eyes
   and draws two dotted ovals under them; the "mohawk" is a taped braid; cornrows draw white bands on the brow.
3. **Helmets**: short (the man's), crew, slick, pixie and braids are single shells with a painted texture —
   smooth caps sitting high on the head, the braids one plastic sheen.
4. **No depth**: long hair goes flat black at the back; nothing is darker inside or at the roots, nothing lighter
   at the ends; no light through it against the sun.
5. **Mixed sources, mixed looks**: four ways of making hair side by side read as four different games.

Most of it is old (the MakeHuman body shows the same); the new head made the dots worse.

## The ways to make it good

- **A. Our own groom, baked to cards** — each style groomed in Blender as hair curves on our head (guides →
  interpolated, clumped, curled, frizzed), turned into cards in layers (under, mid, wisps) by a free
  geometry-nodes setup, and a full texture set baked from real strands in Cycles at 2048 (colour, alpha, root,
  depth, strand id, flow). One source, one look, fitted to our head by construction, CC0. How games ship hair.
  Plan 74's cards failed on a drawn atlas and a hand layout; this is the same idea done the studio way.
- **B. Real strands up close** — the same groom drawn as strands (thin camera-facing ribbons, ~10–20k a head)
  for the player and people within a few metres, A's cards beyond. The best close look; costs GPU, and thin lines
  shimmer without MSAA. A later step on top of A, not instead.
- **C. Keep others' works** — fix the fits, the dots and the light; drop the worst. Cheap, but the ceiling is
  the works themselves.
- Ruled out: Yuksel's hair meshes (SIGGRAPH 2024, real strands from a small mesh, fast) are patented and not
  open; paid card packs aren't CC0/CC BY and would need buying.

Whatever the way, the light gets a real hair model (three lobes: the shine, the coloured second highlight, light
through it from behind), darkened by the baked depth and roots, varied strand by strand.

## The forks

(Asked one by one; see Status once answered.)

- **F1 — how hair is made.** a) our own groom baked to cards (A) · b) A, then real strands up close (B) on top ·
  c) keep others' works, fixed (C).
- **F2 — the styles.** a) all 24 names remade · b) fewer, better (~14 most worn), the rest later · c) all 24 and
  new ones.
- **F3 — what else.** a) hair only · b) hair, brows and lashes · c) hair, brows, lashes and beards.
- **F4 — the scalp.** a) a painted hairline in the skin (density + fine strands in the skin shader) under every
  style; buzz and fade as that plus short cards · b) fur shells as now, fixed.
- **F5 — the edges.** a) the soft-edge pass as now, tuned to the new textures · b) MSAA for the hair alone (a
  small multisampled pass round heads near the camera; costs GPU).
- **F6 — how we work.** a) a mocked sample of four styles to sign off, then the rest built through · b) every
  phase mocked and signed off · c) built straight through.

## Phases

### 0 — The beard's place (the bug)
On the new body the beard sits above the mouth. Find where it's placed (`hair.py make_beard_fur`, the beard box,
plan 131's move of what's worn onto the new body) and put it on the jaw, chin and lip of the new face; stills.

### 1 — The sample (for sign-off): four styles and a beard
- **The tools**: `tools/art/life/groom.py` — hair curves on our head (the new body's scalp, man and woman): guide
  curves per style from a few parameters (part, length by region, comb, lift, tie points, curl), Blender's hair
  node groups for interpolation, clumping, curl, frizz, noise and trim; a stray layer.
- **Cards**: the groom cut into card layers (an inner volume, the middle, the outer wisps), each card along a
  clump, UVs onto a shared strand sheet; triangles to a budget per style.
- **The bake**: a strand sheet rendered in Cycles from real curves at 2048 — colour (grey, tinted in the shader),
  alpha, root-to-tip, depth (inside the volume), strand id, flow; KTX2.
- **The light**: a three-lobe hair model (the shine; the coloured second highlight; light through it from
  behind), darkened by depth and at the roots, varied by the strand id; on the people's materials.
- **The hairline** (F4a): a density map painted into the skin under every style.
- **Edges** (F5): drawn both ways — the soft-edge pass tuned; MSAA for the hair alone — with their GPU cost.
- Sample: short (man), long, curly, bun, and a full beard; man and woman; stills close, ¾, back, at talking
  distance and in the world at day and night.

### 2 — Every style
The 24 names remade from the groom; then new ones (a list to pick from at the sample's sign-off: a side part, a
quiff, a man bun, a messy bun, a half-up, a braided crown, twists, waist-length straight…). The wardrobe and the
avatar editor gain the new names; `life-budget.test.ts` per style.

### 3 — Brows, lashes and beards
Brows and lashes as fine cards on the new sheet and light; every beard style groomed (stubble as the skin's
painted shadow), on the new face, moving with talk and smile.

### 4 — Hats and the far person
Hats over the new hair (the hair trimmed under them); the far person's hair colour and shape.

### 5 — Checks
Budgets, the people's chunk, the crowd frame (`/dev/life/crowd` 40/80), Low/Medium/High; people e2e near the
change; stills of every style both bodies.

## Phase 0 — done 2026-11-27: the beard's place

On the new body every beard sat ~1.5 cm high: the moustache under the nose, bare skin over the upper lip, the
lower lip under the beard (stills `design/screens/life/p132/beard/`). Not the cage's fit — the lip colour proves the
old face's lips land on the new ones (an attempt that re-fitted the mouth by its slit and corners moved the lip
colour onto the chin and was reverted) — but the new face's longer philtrum: the moustache stayed hung from the
nose. `build_bs.py mouth_drop`: beards alone are stretched down from the nose's base to the lip and let down whole
below it, fading out by the cheeks and under the chin — the man 1.2 cm, the woman 0.7 (`BEARD_DROP`). Both people
rebuilt; budgets pass.

## Phase 1 — the sample, in progress (2026-11-27)

- **The sheet** (`tools/art/life/bake_strands.py`): 16 tufts of real strands (Blender hair curves, ~0.08 mm)
  rendered orthographic in Cycles at 2048, one row of tall tiles (128 × 2048 px, 2 × 32 cm), dense and wide to
  sparse wisps; strands thickest in a tuft's middle and thinning to its sides (else every card had straight hard
  sides: shingles), straight down most of their length (drifting across rows, stretched along a card, they read
  as a ladder), staggered at the root, one in twelve straying; 256 samples (fewer left speckles the alpha cut
  turned into dashes). Data, not colour: R strand id, G root→tip, B depth in the tuft, A coverage.
- **The groom** (`tools/art/life/groom.py`, run on `build_bs.py`'s `BS_DEBUG` scene): the hairline round the head
  by azimuth (forehead, temples, sideburns, over the ears, the nape), roots by area × density, each grown from a
  comb (away from a part, back, down round the back) under gravity, kept off the body by its layer's offset
  (the ears left out, a smooth ball over each — following their folds, cards crossed themselves), out of the face,
  smoothed along itself (where it met a shoulder it folded); a card along each, flat to what's under it, tapering;
  layers inner / middle / outer / wisps on the sheet's tiles. Weighted as the skin under it, hanging hair on the
  `hair` joint; **the body's face, age and build shapes carried** (without them a face's own shapes buried the
  scalp). Long 1170 cards / 34.6k triangles, short 2180 / 13.1k.
- **The scalp** (F4a): the head's skin 1.5 mm out, its density in the vertex colour (soft at the hairline), drawn
  as fine strands in the hair's colour, blended (`SCALP_PIECE`).
- **The light** (`GROOM_PIECE`): colour from the data (darker at the root and inside a tuft, a shade a strand), the
  shine, the coloured second highlight, light through it from behind, dimmed by depth; both faces of a card lit as
  its outer one (a back face read as a dark patch); **its shadow looked up 1.5 cm out along its normal** — cards a
  few mm apart shadowed each other in stripes (acne), now the head's and a hat's shadows still fall on it.
- Left for the sample: curly (a curl sheet), bun (a tie and its knot), the beard, the woman's, the two edge
  options side by side (F5), white glints on cards seen edge-on, long's flat front, short's back and ears.
- **Checkpoint 2026-11-27** (`design/screens/life/p132/sample/progress-1.png`, today above each groomed): the groomed
  hair is clean at the hairline (no dots), smooth and strand-detailed close up; long is about today's, short cleaner
  but flat at the back, **curly clearly worse than today's** (the Sketchfab one reads as curls; ours as straight
  locks). Not yet better as a whole — shown to the user for direction before more rounds. The groomed files are in
  the scratch folder only; the game's hair files are unchanged.

### The sample, ready for sign-off (2026-11-27, after "Keep grooming")

`design/screens/life/p132/sample/`: `man.png`, `woman.png` (long, short, curly, bun), `beard-full.png`,
`edges-man.png` / `edges-woman.png` (F5). The groomed files are in the dev client's `wear-*-bs/` for trying on
:3100 (uncommitted); every other style is as it was.
- **Curly**: real ringlets — each lock a band coiled round its line (radius 4 → 8.5 mm, a turn per 2.4 cm), over
  flat curly cards for the volume; the curl sheet holds two or three ringlets a tile, each curling together.
  ~50k triangles. Clearly better than today's.
- **Long**: a slight natural wave, outer locks narrower and twisted, the cards' normals barely bent (bent, each
  card lit as a cylinder of its own: planks). ~37k. About today's, cleaner hairline.
- **Short**: the top textured (each root's comb turned at random), the nape cut unevenly. ~14k.
- **Bun**: combed over the head to a tie behind the crown; the knot wound from loops round an ellipsoid. ~25k.
- **Full beard**: groomed where the old beard grows (its shell's density), down the face and a little out, the
  moustache away from the middle, in their colour a shade darker. Still reads a little like felt. ~12k.
- **F5, the edges**: hair cut by multisampled coverage is crisper (curls hold their shape, long hair shows its
  strands; the soft-edge pass blurs both). Its cost isn't measured: multisampling the whole frame cost 4.6 ms on
  High (plan 74); a hair-only pass is less but has to be built. The bench draws both: `aa=0` (as the game frame),
  `a2c=1`.
- **Known, for phase 2**: a groomed file packs to ~8.5 MB (textures 1.6 MB — the sheet, to be one shared file;
  geometry ~7 MB — the body's shapes carried on every card vertex, to be cut to the few that move it); the
  scalp's strands read as stubble at the temples.

## Building it all (2026-11-27, "Approve, build all")

- **One tool for every style** (`groom.py` rewritten): the head set up once, then each style groomed into its
  file — `blender -b bs-WHO.blend -P groom.py -- OUT all` (~2 min a person). New pieces: ties with a knot
  (bun, messy bun, topknot, man bun, half-up) or a hanging tail (ponytail, high pony, pigtails), braids (three
  strands over and under, a brush of loose hair at the end: braids, a crown round the head, cornrows flat to the
  scalp in rows), locs (three bands round each lock) and twists (two round each other), tight coils (afro),
  regions (a mohawk's strip, an undercut's top, shaved sides as stubble in the scalp layer), a bob's cut line, a
  fringe, a fade (shorter down the sides). All 24 names plus waist, sidepart, quiff, messybun, manbun, halfup,
  crown, twists (`shared/avatar.ts`, `build_bs.py NEW_HAIR` in the people's file lists).
- **Beards**: all seven from the old beards' shells (where each grows, by its density); stubble as a scalp-like
  layer. **Brows and lashes** groomed from the eyes: a band arching over each eye (thick inner end, thin tail),
  short fine hairs combed out; lashes rooted on a lid ellipse just in front of the eyeball (a ray at the lid goes
  through the opening into the socket), curling up, the lower few and short, a woman's longer. Worn by everyone in
  place of the file's own (`wornNames`, `dropped`); their shine dimmed (`GROOM_FACE_PIECE`).
- **The sheets shared**: `public/life/hair/strands-{straight,curly}.ktx2` (UASTC, 3.3 / 4.2 MB, loaded once —
  `hairSheet`); the groomed files carry no texture, their node's extras name their sheet.
- **Size**: the head's shapes only on hair (head length, brow, ears, age, build — the face's axes move a face,
  not its hair) and 12 points a card: long 6 → 4 MB. Still 2.5–6 MB a hair (budget raised, measured, in
  `life-budget.test.ts GROOM_*`); quantizing is the way down, not done.
- **Traps on the way**: a strand's step 6 mm with three at least made a 7 mm brow hair 18 mm long (step now a
  quarter of a short strand); a short card mapped onto the tile's last millimetres took only thin tips (brows,
  buzz read sparse — at least 5 cm of the tile now); a narrow card took a whole tuft squeezed (lashes vanished —
  `u_span`, the tile's middle); the brows got no alpha cut (their name wasn't in the rule).
- **Hats**: groomed hair under a hat pressed in to fit inside it (`hatPressed`: the hat's inner surface round the
  head's middle, 16 × 10 directions; under the brim untouched).
- **F5b, the hair pass** (`look/hair-pass.ts`): heads within 2.5 m (talking distance, close-ups, first person)
  leave the frame's pass (their own layer), drawn into a small multisampled target round them with alpha to
  coverage, tested against the frame's depth, laid over the frame; farther hair keeps the soft edge (at the third
  person's ~4 m the pass read noisier — it also misses the frame's AO). The view's lights light the hair layer
  (`hairLit`). Traps: the target's viewport must be set before it's bound; three's quad render clears first
  (black square); the depth read must be the scene pass's (`DepthGrab` — the AO swaps targets); the depth must be
  unbound after (else hair in the frame's own pass samples the target it draws into: skipped draws); coverage's
  sharpening threshold 0.3 (at 0.04 the faint gaps between strands came out solid). Hair in the pass casts no
  shadow. Its GPU cost: still to measure properly (rAF gaps in the headless run are vsync-bound).

### Survey and fixes (2026-11-27)

Every style on both bodies (`design/screens/life/p132/all-1/`, fixes `all-2/`). Fixed after the first pass: the
afro (grown straight out it was a sea urchin — now laid on nested shells round the head, coiled outside; still a
little spiky at its edge), tails (a ponytail, high pony and pigtails stuck straight out: combed flat to a tie their
style has no gravity — a tail now hangs by its own), the crown (no tie for the rest of the hair: 30 cm spikes — a low
tie and a small knot now), locs and twists (ropes: narrow braids, fewer and thicker — tubes and flat cards read as
planks), slick (with no gravity it stood off the back), curtain (its fringe over the eyes), wavy (a smaller wave),
the brows (finer).
- **Hats** (`hats/`): the hair pressed inside them, nothing through the crown. The hats themselves sit high on the
  new head (the cap's brim bent back) — how they were moved onto the new body, not the hair: a follow-up.
- **The hair pass's cost** (`e2e/zz-hairgpu.mts`, High, the lot, Ana's head ~220 × 220 px drawn by it): the whole
  frame's GPU time the same with and without (~9.0 ms) — the pass's own ~3.5 ms is what that hair cost in the frame's
  pass and its soft edge. Timers can't nest in WebGL: measure the pass and the frame in separate runs.
- **Checks**: unit tests (people 124, shared 579), budgets (68), typecheck, lint; e2e avatar (2/2 with
  `YUTOPIA_GPU=1` — without, two browsers loading the heavier files missed its 60 s), people-3d, sway.
- **Left**: the afro's edge; hats on the new body; files 2.5–6.5 MB (quantizing); the far person's hair is still
  MakeHuman's coarse one; hair in the pass casts no shadow and misses the AO; the person files were patched in place
  to list brows/lashes — the next full `build_all.sh` writes it (that whole pipeline not run end to end here).
