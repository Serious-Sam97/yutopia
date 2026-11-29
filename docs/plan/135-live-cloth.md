# Plan 135 — Live cloth on Jolt

Asked 2026-11-27, after plan 134's arms-up fights (the tee opening at the armpit, the hoodie in strips):

> Simular o tecido com jolt, vamos fazer um teste, vai fazer as roupas ficarem mais realista tb!

Status: **test (phase 0) done 2026-11-27; forks decided 2026-11-27** (the user, after the armpit was solved):
- **who** — everyone within the view distance set in Settings (the render distance slider), not a fixed count;
- **keep** — clothes with physics stay ("As roupas com física fica bacana, mantem");
- **which** — every garment;
- next, before wiring it into the game: the hoodie improved further ("agora bora melhorar mais o moletom").

## Why

Skinning moves cloth as the bones move skin: skin may stretch, cloth can't — it slides, folds and drapes over the
armpit. No weights, correctives or offsets made a raised arm right (plan 134: wrapped, simulated correctives,
skin-tied offsets, painted armpits — all dropped). Cloth has to be simulated as cloth.

## How — Jolt's own character cloth

Our Jolt (packages/jolt, JoltPhysics.js 1.1.1) has soft bodies with **skinned constraints** — the feature made for
clothes on characters:

- each cloth point has the skin's weights (`SoftBodySharedSettingsSkinned`: up to 4 joints) and is skinned every
  frame (`SoftBodyMotionProperties.SkinVertices` with the joints' matrices and their inverse binds);
- it may swing off its skinned place by up to `mMaxDistance` (0 at the collar and shoulders: worn; centimetres at a
  hem or a sleeve's end: hanging);
- a **back stop** (`mBackStopDistance`, `mBackStopRadius`) keeps it out of the body along the skinned normal —
  so it never sinks into the armpit;
- edges, bends and LRA constraints keep its length — it slides and folds instead of stretching.

A **proxy** is simulated (the garment thinned to ~1–1.5k points); the drawn garment rides on it (each drawn point on a
proxy triangle: its barycentric place and its distance off it), so the look keeps its detail.

## Phases

### 0 — The test (now)
On the /dev/anim bench, one person, the T-shirt:
- sew.py writes the tee's proxy and the drawn mesh's embedding (`top-tee.cloth.json`: points, faces, weights,
  max distances, back stops; per drawn point its proxy triangle, barycentric and offset);
- `world/look/cloth-live.ts`: its own Jolt system (just the cloth), the soft body built from the proxy, skinned to the
  person's skeleton each frame, stepped, the drawn tee moved by it (the skinned one hidden);
- checked: arms raised, running, kneeling, sitting; idle at rest; the cost per frame (ms) for one person.

### Then (forks after the test)
Who gets live cloth (near the camera, how many people), every top/coat/dress/skirt, the hoodie's hood and cords, the
loose parts plan 61 swings (skirts, coat tails) moved here, the server never involved (looks only).

## Phase 0 — first result (2026-11-27)
- sew.py `write_cloth`: the tee's proxy 1765 points / 3192 triangles (man), 1900 / 3464 (woman), 11 joints.
- `world/look/cloth-live.ts` + /dev/anim `&cloth=1`: stable after two fixes — the bindings' `at()` and missing
  constructors (arrays resized, joint matrices written straight into the wasm heap) and `mUpdatePosition = false`
  (left on, the body chased its own skinning upward metres a step).
- Cost: ~0.9 ms a 60 Hz step for one person (60 steps in ~52 ms), before the drawn garment's ride and normals.
- Seen: the hem and sleeves hang and swing; the armpit with arms raised still opens (the skinned constraints hold
  the cloth there: no swing allowed near the shoulders, no body to lie on but the back stop); the edges' bands wobble
  riding the proxy; the jeans come through where the hem swings in.
- Next: more swing round the armpit and the body as kinematic capsules in the cloth's system to lie on; the bands
  carried by the proxy's frame, not its normal alone; the trousers' allowance as a collider.

## Phase 0 — second pass (2026-11-27)
- The body as kinematic capsules in the cloth's system (hips→spine→chest→neck, upper arms, forearms; radius the
  inner third of each bone's skin off its segment), moved with the bones; 7 cm of slack round each armpit; no back
  stop below the waist (the jeans); the drawn garment off the proxy along its points' blended normals.
- The bench plays the clip from its start with the cloth stepping (`clothDrive`), as the game would.
- Cost: ~2.7 ms a frame for one person (the step, the ride, the normals).
- Seen: standing, running, kneeling as before; the armpit opening smaller in some views but still there with the
  arms overhead — the sleeve's tube rides the arm and its opening turns to face the eye.

## The armpit, solved (2026-11-27)
What it took, found step by step (the bench: `&cloth=1`, `RAISE` easing the cloth from rest into the pose, the
proxy drawn and coloured by its arm weight):
- the proxy thinned and weighted **in the A pose** (matched at rest, a sleeve's underside lying on the side took the
  side's weights); sleeve cloth tied only to skin wholly the arm's; each edge's band its own edge's side (a hem's
  band by the hands took the cuff's, and tore up in strips);
- the body as kinematic capsules in the cloth's system — limbs as thick as the arm, the torso as slabs side to side;
- and **a layer of the garment's own cloth on the armpits' skin** (`lifts` → life-people.ts `underLayer`: the
  body's own triangles there, its skinning and correctives, at the skin's tucked depth, in the garment's material;
  that skin itself not drawn). At rest it is under the top; with an arm raised, where the top opens across the
  armpit, its cloth shows, clinging — never skin, never a hole. Works with live cloth and with skinning alone.
- Checked: the tee and the hoodie on the man and the woman, arms overhead (front, ¾, side, back, close), standing,
  running, kneeling, sitting; budgets and types pass.

## Displacement, not riding (2026-11-28)
Ridden outright on the proxy, the drawn garment took the proxy's skinning's folds — no correctives on the proxy, so
under a raised arm the coat's sides creased sharp and bright, and its edges came out ragged. Now (`tune.disp`, on;
`&cdisp=0` the old ride): the garment is drawn skinned on the GPU as without live cloth (its correctives, `_off`, its
bands), in its own copy of the geometry and material, plus `_clothd` added after the skinning — per drawn point, its
ride on the simulated proxy less its ride on the proxy as skinned (linear blend in JS, as Jolt skins), so the
skinning's own folds cancel and only the cloth's motion is left. That motion is weighted by how far the proxy there may
swing (`dlo` 4 mm → `dhi` 25 mm: none at the shoulders and armpits, where it is only the cloth's fight with the
capsules and tore the skinned coat in shards), never inward along the skinned normal (a swung sleeve went onto the bent
elbow), and only those points ridden. Cost as before, ~5 ms a frame for one coat on the bench; a sprint moves ~5.8k of
the coat's 12k points, up to 7 cm. Normals are the skinning's (the cloth's swing doesn't relight).

## On for everyone (2026-11-28, "turn on Tecido ao vivo for everyone")
`world/look/cloth-hub.ts` (`ClothHub`, its own chunk, made with the 3D view's physics, the life look only), fed from
`tp/view.ts` each frame after the sway: everyone seen whose garments are shown (not the far figure), within the view
distance (the settings' one distance), not with reduced motion. Each person's outermost top or coat that has a cloth file
(sew.py `live`: tee, hoodie, coat, dress for now) its own `LiveCloth`, made one a frame, let go when they leave or change.
- **One Jolt system for all** (`LiveCloth.system`): a system a person kept a 10 MB scratch each (11 MB a person; five
  near took Jolt's heap from 29 to 72 MB). Each person stands at their own place in it, 25 m apart (`ox`: the soft
  body and its capsules there; the joints' matrices stay the body's own — Jolt takes them relative to its transform).
- **A budget a frame** (3 ms): mine every frame, whole (its iterations, steps of a 60th); everyone else's by credit, in
  turn — a third of their iterations, one step a frame — the rest asleep in the system (their capsules too: a kinematic
  body not moved again drifts on, awake, with its last velocity — that cost 3.5 ms a step). One not stepped keeps its
  last motion on its skinning (displacement mode), so others swing at a lower rate and nothing breaks.
- **Cheaper ride**: the motion taken on the proxy (simulated less skinned, clamped never inward and smoothed there, 1.8k
  points) and interpolated onto the drawn garment, with the turn of its normal on each point's distance off it — ridden
  twice over the drawn garment it cost 2.2 ms a person, now ~1 ms. Each cloth its own inverse matrix (shared, a hub's
  later draw used another person's and flung their cloth across the street).
- In a crowd at the Strike Park yard (5 with live cloth, 19 people): the cloth ~2 ms a frame, frames as without it
  (16.7 ms p90); Jolt's heap 33 MB.

## The skirts (2026-11-29, plan 134's last pass)
The long skirt live too: sew.py writes a bottom's cloth (held at its waistband, free below the seat), the hub keeps a
person's skirt beside their top or coat (`liveWorn`). The knee-length and pleated skirts stay skinned — live, a running
knee came through their front. Notes in docs/plan/134-the-clothes-properly.md, "Plan 135 — the skirts live".
