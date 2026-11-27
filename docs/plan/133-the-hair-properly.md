# Plan 133 — The hair, properly

Asked 2026-11-27, after plan 132's build of every style:

> Shit quality!
>
> Lets plan to improve this ALL

Status: **planned 2026-11-27; forks decided 2026-11-27** (asked one by one):
- **F1a** — real strands up close, cards projected from the same strands farther (the Unreal/Frostbite way);
- **F2a** — matched to photographs of real hair, each style;
- **F3a** — the head's hair, brows, lashes, beards, and the head as a whole (hats on the new head, the far person,
  the face's eyes and skin);
- **F4c** — strands for everyone visible on High; cards on Medium and Low;
- **F5a** — phase 0 long straight hair done fully beside photos, then a sample of five, then the rest;
- **F6a** — plan 132 committed as the base (not pushed).

### Redirect 2026-11-27: the design first

Phase 0 began with strands (`tools/art/life/strands.py`, `world/look/strands.ts`, now paused and uncommitted), and
the user stopped it:

> o que está ruim nos cabelos e barba não é que falta tu ver o fio de cabelo … mas o proprio design na cabeça do char

So the order is now:
1. **Clay blockouts.** Each style's mass is drawn on our heads as one smooth surface and set beside photos
   (`tools/art/life/blockout.py`: keys by azimuth for thickness, end, fall, shoulder rest, curl lumps and a knot;
   beards drawn on the skin inside an outline between the cheek line and the neck line, with the lips left bare).
   The first five are short, long, curly, bun and a full beard, sent 11-27.
2. **The user signs off on the shapes.**
3. **Only then fill them with hair.** The cards or strands follow the approved surface (it is saved as `STYLE.npz`).
   Whether strands are needed at all is decided after that.

### Done 2026-11-27 (committed)
- The five signed off, then every style: clay designs for all 32 hairstyles and 7 beards (`blockout.py` DESIGNS /
  BEARDS: `cut`, `cap`, `falls`, tails, strips, side partings), hair grown inside each (`groom.py` CLAY: flows down,
  up from the hairline, out (spikes, mohawk), round the block (afro)).
- Beards: hairs down the face inside the outline, their own base by it (the old painted beard off), the moustache
  to the upper lip's red, roots by skin area, off the hair joint.
- Quality pass: the scalp layer by the design, thinning over its last 1.5 cm; cards stop short of the edges; short
  cards from the strand sheet's middle and pointed; narrow roots; no hair over shaved skin; looser clumps and a
  wave for hanging hair; the front over the chest denser; tails as round clumps; groomed brows over the painted.
- Stubble fixed (it was a black mask). Budgets: GROOM_HAIR 58k triangles, GROOM_BEARD 4.2 MB / 22k.
- Left out of the commit: the strand experiment (`strands.py`, `world/look/strands.ts`), paused.

## Why it still looks cheap (plan 132's sheets: `design/screens/life/p132/all-1`, `all-2`)

1. **The shapes are grown by rules, not authored.** Each guide leaves its root by a comb direction, falls by one
   gravity number and slides off the head. No clumps that split and merge, no partings that fall naturally, no
   volume at the crown, no silhouette anyone drew. So long hair hangs like a curtain of planks, short hair sits like a
   helmet, the afro is lumpy, and tails and braids look stiff. Real grooms are sculpted guide curves, then
   interpolated, clumped, curled and frizzed (Blender's hair-curve nodes, Unreal's groom, Frostbite's strands).
2. **The cards don't come from a groom.** Each card carries one generic tuft from a 16-tile sheet laid along a
   guide, so neighbouring cards repeat each other, cards never follow real clumps, and the sheet's tips and density
   don't match what's around them. That's why you see planks, streaks, flakes and shards.
3. **No light inside the volume.** Nothing shadows hair with hair: no deep-opacity shadow, no baked occlusion per
   strand. Backs go flat black, tops go grey, and the volume has no depth.
4. **Edges:** an alpha cut plus a blended fringe almost everywhere. MSAA only reaches heads within 2.5 m and misses
   the AO.
5. **Face hair:** brows read as scaly drawn bands, lashes heavy, beards like felt.
6. **Around it:** hats sit high on the new head, people seen from far keep MakeHuman's coarse hair, and the faces
   under the hair (bulging eyes, an orange cast) make it all look stranger.

## The ways

- **A. Real strands up close, cards from them farther** (how Unreal and Frostbite do it).
  - Each style groomed in Blender as hair curves: guide curves authored per style from references, then
    interpolated, clumped, curled and frizzed by its hair nodes.
  - Near people get the strands themselves, about 10–30k a head, 3–25 points each: thin ribbons facing the camera,
    with a real hair light (shine, coloured second highlight, light through it), self-shadow from a deep-opacity
    map, and MSAA from plan 132's pass.
  - Farther people get cards made from the same strands, the strands projected onto them (Frostbite's way), so near
    and far match.
  - The biggest jump. The cost is the open question: phase 0 measures it on the friends' M1 (Low) and on High.
- **B. Cards only, made the studio way.** The same Blender groom, with cards fitted to its real clumps, each card
  textured with its own clump's strands (projected, not a generic tuft) and its own occlusion and depth baked in.
  Much better cards than plan 132's, but still cards up close.
- **C. Bought professional card hair**: artist-made packs (royalty-free, not CC0), fitted to our heads, in our
  shader. You buy them; the quality is the artists'; we can't make new styles the same way.

Whichever way: authored guides per style from reference images (not rules), and the light gets hair-on-hair
shadowing.

## The forks

- **F1 — the method.** a) A: strands up close, cards from them farther · b) B: studio cards only · c) C: bought packs.
- **F2 — the look to match.** a) photographs (real hair) · b) a game's (which?) · c) you send references per style.
- **F3 — what's in.** a) the head's hair · b) and brows, lashes, beards · c) and the head as a whole (hats on the new
  head, the far person, the face's eyes and skin).
- **F4 — strands for whom** (only if A). a) me and anyone within ~5 m · b) only close-ups and talking distance ·
  c) everyone on High, cards on Medium and Low.
- **F5 — how we work.** a) one style (long straight) both ways as phase 0, then a sample of five to sign off, then
  the rest · b) every style signed off.
- **F6 — plan 132's work meanwhile.** a) commit it as the base (the groom tool, shared sheets, hair pass, hats,
  budgets) · b) keep it uncommitted until this is better · c) put today's hair back for now.

## Phases

### 0 — Long straight hair, the whole way
- **The groom**: Blender hair curves on the new head; guide curves authored for the style from reference photos;
  Blender's hair nodes (interpolate, clump, curl, frizz, noise) to ~20k strands; exported as strands (points,
  root/tip, a strand id, its clump).
- **Strands in the game**: each strand a ribbon facing the camera (instanced segments, its width under a pixel
  faded by coverage), skinned to the head and the hair joint as cards are today; the hair light (shine, coloured
  second highlight, through it), a deep-opacity shadow map of the hair from the sun and the key lamp; MSAA via plan
  132's pass, which now covers every strand head.
- **Cards farther**: cards fitted to the groom's clumps, textured by projecting each clump's strands (colour,
  coverage, depth, id), so far and near match; Medium and Low draw only these.
- **The cost**: GPU and CPU per head on High (Ana's machine) and on the friends' M1 (Low: cards), 1, 5, 20 heads.
- Stills beside photos: front, three-quarter, side, back, close and talking distance, day and night.

### 1 — A sample of five, to sign off
Short (a man's), long, curly, bun, a full beard — the same way.

### 2 — Every style, the face's hair
The 32 styles; brows (fine strands on the brow ridge, by photos), lashes (curved, tapered), every beard.

### 3 — The head
Hats refitted on the new head (and hair under them); the far person's hair from the cards; the face's eyes
(their size and bulge) and the skin's orange cast.

### 4 — Checks
Budgets, frame costs (1/5/20 people on High, the M1 on Low), stills of every style on both bodies beside photos,
the people e2e.
