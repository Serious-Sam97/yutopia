# Plan 137 — The animation, from zero (GTA V)

Asked 2026-11-29, after the bodies (131), hair (132–133) and clothes (134–136) were redone:

> Lets rework the animations we have today, TOTALLY inspired on GTA 5 animations (Dont need to toutch weapons
> animations, i already improved that no o long ago) … I MEAN FROM ZERO, with details careful like GTA does

Status: **planned 2026-11-29; forks decided 2026-11-29 (asked one by one):**
- **F1a** — free captures: CMU + 100STYLE, retargeted and cleaned in Blender, with video and keys for the gaps; all
  credited;
- **F2a** — GTA's way: a state graph of clips, blend spaces, transition clips by angle and foot, sync markers,
  inertialized blends;
- **F3c** — both: root motion for starts, stops, pivots, turns on the spot and acts; the capsule leads the loops;
- **F4c** — walk and run at the captured people's own speeds; the sprint kept fast;
- **F5a** — an active ragdoll on Jolt (motors toward the animation, balance, behaviours, get-ups from where it lies);
- **F6** — all four also redone: the shadowed creatures, the car get-in/out, bicycles, and the skate (moved onto the
  new runtime: its footage clips re-retargeted and cleaned on the new pipeline, not re-shot);
- **F7a** — Flowmotion kept superhuman, rebuilt on the new runtime with its own clips;
- **F8a** — GTA's movement sets: a whole set per person from age, gender, build and persona, moods on top;
- **F9a** — the full face: look, eye darts, mouth with speech, expressions by mood (new shape keys);
- **F10b** — NPC life (scenarios, chat gestures, reactions) is a plan of its own after this one;
- **F11c** — straight through: no sample sign-off, no phase sign-offs; shown at the end;
- **F12a** — the old code behind `?anim=old` until the world switch, then deleted.

Every non-weapon move of the people is made again. Nothing is carried over from plans 58 and 77 except what the guns
and the world plug into. GTA V is the reference for how it looks and how it's built. None of its assets are used, and
its footage is never traced: it is watched for timing, weight and which transitions exist, as plan 106 did with Tony
Hawk.

## What there is today (2026-11-29)

- **All of it is keyed in code.** About 18,700 lines across `world/chars/` (`moves.ts`, `locomotion.ts`, `motion.ts`,
  `model.ts`, `anim/hero.ts` · `acts.ts` · `air.ts` · `night.ts` · `life.ts` · `swim.ts` · `about.ts` · `rag.ts`).
  Each pose is channels on Hermite keys (`Key{at, c}`), with the second step mirrored from the first and the hips
  planted on the lowest foot.
- **No clips from files**, except the skate, which plays Blender clips from `public/life/skate/anim.json` through
  `world/skate/pose.ts`. Nothing uses an `AnimationMixer` for people.
- **The movement core moves the body** (`packages/shared/src/move/step.ts`, `KH_MOVE`: walk 1.5, jog 5, sprint
  8.2 m/s). The animation follows by distance (phase += distance / stride). There's no root motion.
- **One long chain of layers each frame.** The base gait, then the skid, `Stepper`, about-turn, torch, life, jump/fall/
  land and hit. Then springs, `Gaze`, `FootLock`, ground IK and `feetOnFloor`. `Motion3` then lays hold, busy, phone,
  together and emote on top. `person3d` lays the shadowed, the crawl/kneel, swimming, skate, falls and the ragdoll over
  that. `setPose` then does the knuckles, `fitLeg`, arm IK and the held props.
- **The rig**: 33 joints (`rig.ts`), plus 28 on the life body (eyes, knuckles, forearm twists): 61 bones. The
  clavicles follow the arm by themselves (plan 131).
- **The face**: blink, talk (a jaw made on the mesh) and smile.
- **What exists, by group** (what this plan has to cover, at least):
  - *standing*: idle with fidgets (stretch, neck, shuffle, round, tug; hands and stamp in the dark), glance, turning
    on the spot;
  - *moving*: walk, jog→run→sprint as one pose by effort, back, aside (a blend), crouch, skid, slide, starts and stops
    (`Stepper`), the about-turn, gait styles (calm, bouncy, heavy, brisk, tired, old);
  - *air*: hop/flip/leap, fall, land (absorb, hard, roll), vault/mantle/roll/slide, Flowmotion (wallrun, swing,
    grind, hang, climb);
  - *acts*: sit, hold, phone (text, call, video, photo, selfie), 15 busy acts (coffee … whiteboard), 5 together acts,
    8 emotes;
  - *night*: torch, hit, crawl, kneel, bonnet, hunch, and the shadowed creatures (lurch, windup, strike, recoil,
    exposed, lurk);
  - *life*: cold, spent, breath puffs, startle;
  - *swim*: tread, breaststroke, crawl, under, duck, dive, wade;
  - *down*: a 14-part Jolt ragdoll and get-ups from the back or front.
- **Benches**: `/dev/anim` (clips raw and live), `/dev/move`, `e2e/anim-*.mts` (census of 140 clips, gait report,
  strips, cost), `feel.test.ts`.
- **Left alone (weapons)**: `world/tp/*-hold.ts`, `guns3d.ts`, `arms3d.ts`, `viewmodel.ts`, `world/dark/arms.ts`,
  `world/strike/*`, and the gun inputs to locomotion (aim, reload, kick, `CHEEK`). The new base has to hand them the
  same body they hold today.

## What makes GTA V's people read as real

Watched as a reference, not copied:

1. **Captured motion, not keys.** Every base move is a real person's, with all the small things keys never have: the
   weight settling, the shoulders lagging the hips, a hand that isn't symmetric.
2. **Transitions for everything.** Starts come by angle (ahead, 90° left/right, 180° left/right) and by foot. Stops
   come by foot and speed: a walk stops in a step, a run brakes over two, a sprint leans back and skids. There are
   180° pivots at each speed, turns on the spot by angle, and walk↔run↔sprint matched by foot phase. Nothing pops into
   a loop.
3. **Weight.** The body takes real steps to change speed or direction, so the player feels the mass. Turns lean in by
   the turn rate, and slopes tip the trunk and shorten the stride.
4. **A gait per person.** Movement sets by type (business, gangster, tired, old, heels, injured, drunk, hurry), and
   each ped keeps theirs. Two strangers never walk alike.
5. **Living idles.** The weight shifts between the feet, there's a breath, and every 10–20 s a variation: looks at a
   watch, rolls the neck, scratches, adjusts the clothes. Idles turn in place by stepping.
6. **Procedural on top, never instead.** Foot IK onto slopes and stairs. Head and eyes look at the camera's aim, at
   people near and at events. A hand goes to a wall when walking into it, and shoulders brush people passing close.
7. **Physics for the unplanned.** Euphoria-style active ragdoll for stumbles, pushes, car hits and falls: arms out to
   catch, protecting the head, trying to keep balance, writhing on the ground, then a get-up from where the body lies.
8. **Scenarios.** Ambient acts with an enter, a base loop, idle variations and an exit: sitting on benches and walls,
   leaning, smoking, phone, coffee, jogging on the spot, chatting with gestures. Reactions too: flinch, cower, flee,
   film with a phone.
9. **Faces.** Blinks, eyes that dart and fix, the mouth moving with speech, expressions by mood.

## Where the motion can come from

| Source | What it has | License |
|---|---|---|
| **CMU Graphics Lab** | 2,605 sequences: walks, runs, jumps, climbs, sitting, everyday acts, two-person acts, some swimming moves on land | free, commercial use included; credit asked; not resold as data |
| **100STYLE** (Ian Mason) | 100 locomotion styles, each with idle, walk/run forwards, back and sideways, and transitions; 60 fps XSens | CC BY 4.0 |
| **Mixamo** (Adobe) | thousands of clips, game-ready, many transitions | free in games, not to be redistributed raw; needs your Adobe account to download (I can't sign in) |
| Bandai Namco Research sets | styled everyday moves and walks | CC BY-NC 4.0: non-commercial only |
| LaFAN1 (Ubisoft) | the best locomotion set | CC BY-NC-ND: no derivatives, unusable |
| From video (plan 106's MediaPipe pipeline) | anything filmed; noisy, needs cleaning | as the footage (Pexels/Pixabay) |
| Keyed by hand in Blender | gaps only | ours |

None of the captures have fingers: hands keep plan 78's library, chosen per clip by tags.

## The build (the shape, refined after the forks)

1. **The pipeline** (`tools/art/anim/`). Import the BVH/FBX into Blender, retarget onto our 61-bone rig (the man's
   and the woman's lengths), clean it up (feet marked down or up, foot slide removed, loops cut on matched poses, the
   root split from the hips, mirrored), tag it (foot phase markers, events: heel down, hand contact, grab) and export
   it as a quantized clip pack (like the skate's `anim.json`). Every source goes in `sources.json` → credits.
2. **The runtime** (a new lazy chunk). Clip players with sync markers, blend spaces (speed × direction), transition
   clips picked by angle and foot, inertialized blends (no cross-fade mush), additive layers with bone masks (upper
   body for the phone or a carried thing), root motion as decided (F3), then IK and springs/cloth as today. It has a
   debug overlay on `/dev/anim`: the state, the clips and weights, and the foot markers.
3. **Contracts kept.** The guns ask the base for the same things they get today (`Pose`, `lift`, hand targets), and
   their code isn't touched. The car get-in, bikes and skate are redone on the new runtime (F6).

## The forks (as asked; decided in Status)

- **F1 — where the motion comes from.** a) free captures: CMU + 100STYLE, retargeted and cleaned, with video and keys
  for the gaps · b) a) plus Mixamo, downloaded by you, for the transitions the free sets lack · c) a) plus the
  non-commercial Bandai Namco sets (only if Yutopia is never sold) · d) from video and keys only.
- **F2 — the runtime.** a) GTA's way: a state graph of clips, blend spaces and transition clips by angle and foot ·
  b) motion matching over the whole database (RDR2, Ubisoft, UE5): fewer states, needs dense capture · c) the graph
  for everything, motion matching for locomotion only.
- **F3 — who moves the body.** a) the capsule leads as now; the clips are warped to fit (the controls unchanged) ·
  b) the animation leads (root motion): starts take steps, stops slide, turns pivot; it feels heavy, like GTA ·
  c) both: root motion for starts, stops, pivots, turns on the spot and acts; the capsule during the loops.
- **F4 — speeds.** a) keep 1.5 / 5 / 8.2 m/s; the cycles stretched to them · b) the captured people's own (walk
  ~1.4, run ~4, sprint ~7) · c) walk and run captured, the sprint kept fast.
- **F5 — the unplanned.** a) an active ragdoll on Jolt: motors drive it toward the animation, with a balance
  controller and behaviours (stumble, brace, protect the head, writhe, get up from where it lies) · b) the passive
  ragdoll kept, with canned stumbles and better get-ups · c) active only for falls and car hits.
- **F6 — what else is redone** (beyond standing, moving, the ground, air, acts, night, life, swim and the down).
  The car get-in/out (plan 100, keyed GTA-style already) · bicycles (101) · the skate (104–108) · the shadowed
  creatures' moves.
- **F7 — Flowmotion** (wallrun, swing, grind, hang). a) kept superhuman on the new runtime, its own clips · b) made
  grounded: real parkour only (vault, climb, ledge hang, drop) · c) left as it is.
- **F8 — a gait per person.** a) GTA's sets: each person gets a movement set from their age, gender, build and
  persona (100STYLE gives many), with moods (cold, tired, hurt, scared) on top · b) one set per body, with moods as
  layers.
- **F9 — the face.** a) blinks, eye darts and fixes, mouth with speech, expressions by mood (new shape keys:
  brows, frown, squint, surprise) · b) look, blinks and the mouth only · c) as today.
- **F10 — NPC life.** a) in this plan: GTA-style scenarios per place (enter, loop, variations, exit), conversation
  gestures, reactions to events (flinch, cower, flee, film) · b) a plan of its own after this one.
- **F11 — how we work.** a) a phase-0 sample (idle → start → walk → stop, a 180° pivot, on the man, side by side with
  today and with the reference's timing) signed off, then straight through with sheets and videos by phase · b) a
  sign-off on every phase · c) straight through.
- **F12 — the old code.** a) `?anim=old` kept until the world switch is signed off, then deleted · b) kept for good
  as a fallback.

## Phases (set after the forks; built straight through, F11c)

Each phase ends with its own sheets (side and front, both bodies, cloth on) and a short video, checked by me against
the reference's timing before the next starts. Everything is shown together at the end.

| # | Phase | Done when |
|---|---|---|
| 0 | The pipeline (F1a): sources fetched and credited, BVH → Blender retarget onto both bodies' rigs, clean-up (foot contacts, slide, loops, root split, mirror), tags and markers, the quantized clip pack | a captured walk plays on both bodies in `/dev/anim` with no slide over 1 cm |
| 1 | The runtime (F2a, F3c): graph, blend spaces, sync markers, inertialization, layers and bone masks, root motion where decided, the gun inputs kept, debug overlay | the walk, a start and a stop run on it in `/dev/anim` and `/dev/move` |
| 2 | Standing: idles, weight shifts, variations every 10–20 s, turns on the spot by angle (45/90/180, by stepping), breath | no two people idle alike; feet never slide on a turn |
| 3 | Moving: walk/jog/run/sprint synced (F4c); starts by angle and foot; stops by foot and speed; turn lean; 180° pivots at each speed; strafe and back | every start, stop and pivot from a still and at speed, both feet |
| 4 | The ground: slopes, stairs up and down, foot IK, deep snow, a hand to a wall, shoulders brushing past people | feet on every tread; no float or sink over 1 cm |
| 5 | Crouch and stealth: idle, move, starts and stops | as 3 |
| 6 | Air: jumps (standing, running, by foot), falls by height, landings (small, roll, hard), vault and climb by height, Flowmotion rebuilt superhuman (F7a) | every height from 0.3 to 6 m; every Flowmotion move |
| 7 | Swim: tread, breaststroke, crawl, underwater, dive in, climb out, wade | the water specs |
| 8 | The unplanned (F5a): the active ragdoll (motors toward the pose, balance), stumble, brace, protect the head, writhe, get up from where it lies | pushes, car hits, falls, stairs |
| 9 | Acts: sit (by approach angle, variations, exit), lean, phone while walking, drink and eat, hold and carry, busy, doors, pick up, together, emotes | every act in `busy2`/`together2`/`emote2` and every seat |
| 10 | People (F8a): a movement set per person from age, gender, build and persona; moods (cold, tired, hurt, scared) on top | a crowd where no two walk alike |
| 11 | Night: torch walk, hits, crawl, kneel, bonnet, fear; the shadowed creatures' moves (F6) | the dark specs |
| 12 | Vehicles and boards (F6): the car get-in/out on every seat, the bicycles, the skate's clips moved onto the new pipeline and graph | `/dev/getin` faults test over every door; bike and skate specs |
| 13 | The face (F9a): look, eye darts and fixes, mouth with speech, new mood shape keys on both bodies | close-ups |
| 14 | Cost: update rates by distance, shared sampling, the clip pack lazy | 20 people near no dearer than today |
| 15 | The switch and the clean-up (F12a): the world on the new runtime, `?anim=old` until it holds, then the old deleted | no reference to the old keyed clips left |
| 16 | Checks: gait report, census, foot slide and float, localized people specs, both bodies | all green or known |

NPC life (scenarios per place, chat gestures, reactions to events) is the next plan (F10b).

## Guardrails

- Weapons untouched: the holds, the view model and the gun inputs still get the body they expect.
- GTA V is a reference only: nothing ripped, nothing traced. Every capture used is credited (`sources.json` →
  `credits.json`).
- Judged from the side and the front, close, frame by frame, on both bodies, with cloth on (`/dev/anim?…&cloth=1`).
  The foot lock never hides a slide in the numbers.
- e2e: localized specs on a production build only; back up the dev world around a spec that swaps it.
- Budgets raised as needed, measured and noted.

## Phase 0 — the pipeline (built 2026-11-29)

**Done:** a captured walk plays on both bodies in `/dev/anim` ("plan 137 · captured") with its feet held: CMU 39's
walk at 1.5 m/s, a 1.05 s cycle, on the ground 52%/50% of the time, worst drift per step **0.61 cm (man), 0.69 cm
(woman)**, **0 pops** at the bench's 1 kHz check (the old keyed walk: red slides every step on the same lane).
Stills: `design/screens/anim/p137/0/` (walk-man-side/front, walk-woman-side/front, old-walk-man-side).

- **Sources** (`../yutopia-art-src/mocap`, not committed): 100STYLE whole (1.47 GB, 102 styles), CMU takes one by
  one (07, 08, 16, 35, 39, 69, 91, 105, 132, 143 so far). Both credited: `tools/art/life/sources.json` kind
  `motion` → `credits.json` → a new "Motion" group on the Credits page.
- **The pipeline**: `tools/art/anim/` (README there): BVH reader, the rig from the new bodies' files, the retarget
  (frames, arms, root, feet, loops, mirror), the pack (`public/life/anim/mocap.json`, 60 fps, 129 KB for six clips).
- **The player**: `world/chars/anim/mocap.ts` — `loadMocap`, `sampleClip` (Catmull-Rom through the frames; a loop's
  root carried on by cycles), `fitFeet` (each leg solved to the clip's ankle on the body playing it: the woman's
  hips are 3.5 cm narrower and 2.5 cm further back than the man's, and floated 1 cm without it). The leg IK moved
  from the skate to `world/chars/anim/legs.ts` (the skate re-exports it).
- **Checks**: `world/chars/anim/mocap.test.ts` (decodes, finite, loops join, a planted ball stays under 1 cm);
  `e2e/zz-p137-strip.mts` whole-body strips; the build prints each clip's slide (its join included).

**What the capture taught (all in the README's traps):** CMU's feet sit 23–29° off flat at rest, its floor drifts
~5 cm in a take, its frame 0 is a T-pose, and a take holds one or two cycles; the pins must be the shoe's sole, not
the rig's foot (2–4 cm of slide on the body otherwise); a planted foot's captured heading wobbles (held still now).

**Left for phase 1+:** CMU 07's walk shows 8 small pops (shoulder and wrist ~0.5 s, the capture's own) and 100STYLE
Neutral 1.6 cm drift with 11 pops (slow, turning; a reference clip only); shoes other than sneakers (heel 1.2–4.2 cm)
are the runtime foot lock's; the game still plays the old keyed moves (the switch is phase 15).

## Phase 1 — the runtime (built 2026-11-29)

**Done:** the walk, a start and a stop run on the new runtime in `/dev/anim` (group "plan 137 · graph": stand → set
off → walk → stop → stand, stop and go again, walk fast and slow) and in `/dev/move?anim=137` (hold W: she sets off
by the clip's own root motion over ~2 s, walks on the capsule, lets go: stops in ~1.4 m and stands). The main run
(stand, walk, stop): **0 pops**, median slide **0.8 cm a step**, none over 2 cm. Stills: `design/screens/anim/p137/1/`
(whole-run side, the woman's front, start→walk and walk→stop frame by frame).

- **The graph** (`world/chars/anim/graph.ts`, `LocoGraph`): idle · start · walk · stop, a clip player each; a start
  chosen by the foot carrying less weight; the walk entered in step with the start (its next strike, or near the
  start's end its last one, the same foot at the same moment, the same take's side); a stop entered so its next step
  lands where the walk's would (of the stop and its mirror, the same side first); pushed again mid-stop: back into
  the walk in step, else a new start; the walk's rate eased to the speed wanted (×0.7…1.35 of its own).
- **Inertialization** (Holden's critically damped decay, half-life 0.09 s): at a hand-over the shown pose's offset
  and velocity carried onto the new clip — joints (rotation vectors), the hips, the feet — the last pose taken a step
  on first, and not decayed on its own frame (both had made a hand-over pop).
- **Root motion** (F3c): `move` (her space) and `leads` — the clip moves and turns the body while standing, setting off
  and stopping; the capsule while walking. In the sandbox the clip owns the heading too while it leads (the core
  turned her toward a stop's slight drift: a spiral).
- **The feet at play:** `FootPins` holds each sole point the clip has down where it landed in the scene (the capsule's
  steady walk against the capture's surging step), let go only once the sole clears the floor; `fitFeet` solves the
  legs per body (each body's feet moved by its own hips' width against the man's; the held point kept still when
  this body's ankle can't turn as far; a soft reach near straight).
- **Layers** (`layers.ts`): override and additive layers through bone masks (arms, each arm, head, upper body); the
  guns keep their own layers in Locomotion, untouched.
- **The clips** (`tools/art/anim`): CMU 104 "CasualWalk" (one person: stands, sets off, ~1.1 m/s, stops) cut into
  `walk104`, `start104`, `stop104` and their mirrors; 100STYLE Neutral's 24 s stand as a 6.5 s `idle` loop (a still
  loop: the best-matching pair of frames ≥6 s apart, cross-faded). One-shot clips rooted at their first frame.
- **What the capture needed (README traps):** each take's pelvis levelled (CMU 104 rolled ~7°, 39 tipped 17°) and its
  hip line aligned to the source's thigh joints each frame (a ±19° pelvis roll moved our wider hip joints 4–5 cm);
  the hips placed *after* that (placed before, every knee bent 18° standing); trunk jitter low-passed, spikes and arm
  roll spins filtered, a straight leg's knee pole steadied (the IK had flipped a thigh round), the hips' drop smooth
  and never short; the airborne legs smoothed (held feet untouched).
- **Tests:** `graph.test.ts` (states in order; no joint jumps across hand-overs; root motion carries and stops;
  masks), `mocap.test.ts` (+ no joint or hips jump inside any clip).

**Left for later phases:**
- *Heel strike bends the knee 40–60°* (the source's 5–10°): the rig's ankle pivot sits 2.2 cm ahead of the life
  ankle (fitLeg aligns the balls), so a toes-up foot drops its heel further than a real one and the leg must bend to
  reach — phase 3/4's feet work (the walks still sit 5–7 cm low on average for it).
- Pushed again mid-stop, the swing foot drags 7–11 cm while the blend settles: needs stop→walk clips (phase 3).
- A few knee pops on CMU 39 alone (near-straight IK), single frames; the start's last frame on its own (a clip end).
- The sandbox draws the stylized body and doesn't put feet on its ramps yet (phase 4: the ground).

## Phase 2 — standing (built 2026-11-29)

**Done:** no two people stand alike, they do something now and then, and they turn on the spot. Stills
`design/screens/anim/p137/2/`: `people-standing.png` (four seeds × both bodies at one moment), `standing-30s-*.png`
(a still a second: standing, hands to the hips a few seconds, back), `turn90-side.png` and `turns-above.png`.

- **Ways of standing** (`SET_104.idles`): 100STYLE's own standing takes — Neutral, arms by the side, hands in the
  pockets, arms folded — and CMU 77's, each a still loop of 8.5–12 s with its mirror (10 in all). Each person's seed
  picks one and a moment in it. Heavyset (arms out round a belly) and Old (stooped, hands on the thighs) are in the
  pack for phase 10's sets by build and age, not for everyone.
- **Variations every 10–20 s**: another way of standing held a few seconds — arms folded, hands in the pockets or on
  the hips, a stretch overhead (~2 s), a look up (~3 s) — from a moment of its own, on her side, never her own stance
  nor the same twice running; blended in and out slowly (half-life 0.28 s: arms fold in about a second). CMU 77's
  look-arounds and stretch were tried and dropped: acted vignettes (a crouched search, an exercise routine).
- **Turns on the spot** (`GraphIn.face`): past ~35° off her facing, CMU 69's 90° turn (or two back to back for 135°+),
  warped to the angle asked (×0.4…1.6) — the test asks 45°, ±90°, 180°, −135° and lands within 10°; her arms stay her
  own stance's through it (the arms' mask layer: the capture's were arms down); she pivots on the planted foot.
- **The bake, for turns**: a planted foot's heading held only while its heel's down (on its ball it pivots); the
  ankle's reach a soft limit (a hard one snapped it); neighbouring contacts' held headings blended (the larger alone
  flipped a leg 0.35 rad); a foot rolling ball→heel→ball re-anchored where the *solved* foot has it (the captured
  turn put the heel 7 cm off). Idle loops: 1.2 s cross-fade, the knee's way and the legs' smoothing wrapped round.
- **Tests**: seeds differ (12 people, ≥6 stances among them), variations come 2–6 times a minute and return, turns
  hit the angle, a held ball moves <5 mm while turning (with the pins as played).

**Fixed after (2026-11-29, "fix the still not right"):**
- *The 180° turns*: no single-motion capture exists in the sets (CMU 69_16 pauses mid-turn, 102_29 is a basketball
  pivot, 100STYLE's spin is a performed spin), so big turns now chain the 90° clip the way GTA strings its turns: the
  next begins two thirds into the one playing, while it still turns, when more is left than it will turn; the glued
  180° takes (their pause, their flickering contact) are gone. 180° and −135° land within 10°.
- *Contact flickers*: a foot off the floor under 0.1 s between its ball and heel (a pivot rolling over) stays down.
- *The pops at turns*: a held foot's legs smoothed once too (a foot rolling heel → flat → ball changes the point it
  turns about in a frame: the knee's speed jumped; ~1 mm of hold given up, the runtime pins keep it); and at a
  hand-over the new clip's velocity read a step *ahead* at its first frame (read behind, it was nothing: the thigh's
  speed jumped a frame later). **0 pops** on every graph run now (turns: 28 → 0; CMU 39's walk: 4 → 0).
- Left as it is: at a turn's start the heel peels up over the ball within the bench's 5 mm "down" band (0.7–1 m/s for
  a few frames): the foot rolling onto its ball, not a slide — the ball stays pinned.

## Phase 3 — moving (built 2026-11-30)

**Done:** walk, jog, run and sprint on one moving state, in step; starts by the speed wanted and by angle; stops by
speed and foot; 180° pivots walking and running, both ways; walking sideways and back blended by the way she goes
(locked on); a lean into turns. In `/dev/anim` ("plan 137 · graph": walk→jog→run→sprint→stop, jog and run start/stop,
set off turning, pivots walking and running, locked on, run round a bend) and `/dev/move?anim=137` (W runs at 3.6,
Shift sprints, the walk key walks; S turns her round: a pivot). Stills `design/screens/anim/p137/3/`: `jog-side`,
`run-side`, `sprint-side`, `pivot-run`, `start-turn`, `sideways-back`, `bend-front`, `sandbox`.

- **Measured, no foot lock** (`e2e/zz-p137-moving.mts`: the capsule at the cycle's speed, each ball while down):
  median slide 0.2–0.8 cm a step at every speed from 0.8 to 8.2 m/s, the worst 1 cm (2.5 cm at a full sprint); no
  pops on any graph run (joints inside 0.12 rad a 1/120 s — a run's feet 0.2, knees 0.16 — the hips 1.2 cm).
- **The clips** (`clips.py`): CMU 104 — the walk's own subject — JogThrough (3.0 m/s), RunThrough (3.6), StartJog,
  StartRun, JogStop, RunStop, and RightAngleTurns' first steps (a start turning 75°, warped 40–120°); CMU 39_11's walk
  turned round (160°) and CMU 143_42's run back the way it came (186°) as the pivots; CMU 143_40 and 143_39 sideways
  (0.8 m/s, to her left; its mirror right) and back (0.74). All mirrored.
- **The graph** (`graph.ts`): states idle · fidget · turn · start · **move** · stop · **pivot**. Moving is a blend of
  loops at one phase — 0 at the left strike, ½ at the right (each half run at its own pace: a walk's halves are 0.7
  and 0.6 s, run evenly they slid 11 cm). Jog and run blend by speed; walk and jog (a walk's foot is down while a
  jog's is in the air: 15 cm of slide held at 2 m/s) are switched in step over 0.3 s with hysteresis, the walk taken
  to a brisk 1.6× cadence and 1.3× stride before it. The sprint (F4c; no free capture has one, CMU's room is too
  small) is the run at up to 1.5× its cadence and 1.5× its stride (~8.2 m/s) with the trunk leant on. Starts by the
  speed nearest (walk, jog, run), by angle the turning start (past 120°, a turn on the spot first); stops by the speed
  nearest, synced to the next foot, a sprint's momentum carried into the run's stop (its root motion scaled, easing
  off over 0.45 s); pivots past 120° off her facing while moving, entered on the strike nearest before the clip's turn,
  warped ×0.75–1.2. Sideways and back: anchors by way (back · right · ahead · left · back — straight back the one clip
  both ends). The lean: tan = v·turn/g, ×0.85, at most 0.32 rad, on a critically damped spring; the hips tipped about
  the feet and carried in, the chest a little back upright.
- **The bake, for running** (README traps): a run's foot lands still moving ~1 m/s and is down ~0.15 s (`still_v`
  loosens what counts as down); CMU's running ankles flip 2–6 rad in a frame and back (`unflip`: those spans slerped
  across); a pin eased out over 0.13 s dragged a fast-lifting foot back to the floor and sank the hips 29 cm (`ease`
  0.04 s for runs); the held legs left unsmoothed (smoothed, a run's ball slid 1 cm) and the airborne smoothed 6×;
  the root's and the trunk's low-passes keep their trend to a clip's ends (held, a jog start ended at 1.8 m/s where
  the capture ran 2.7). **CMU 143 was captured at 60 fps and written at 120** (its walk 3.6 steps/s at 2.3 m/s): the
  clip's `fps` plays it at its own — its "6.6 m/s sprint" was a 3.3 m/s run. CMU 104_27's floor sits 10 cm off under
  its standing foot (`band`). Every loop now in its facing's frame (`way` its travel off it: a walk 3° crabwise, the
  sideways ±108°, back 176°) with its root even along it — the step's surge and heading wobble left in the hips: a
  foot down moves under her at exactly the capsule's speed.
- **The sandbox** feeds the graph the speed (stick × the gait's: walk 1.3, run 3.6, sprint 8.2 — F4c), the way wanted
  off her facing (only on the ground: a Flowmotion wall kick turned her 161° in a frame and read as a pivot), the way
  she goes (locked on), her turn (the lean), the capsule's own speed.
- **Tests** (`graph.test.ts`): speeds walk→sprint→stop with no pops and the sprint kept ≥7.7 m/s; starts and stops by
  speed; setting off 45°…180°; pivots at 1.1 and 3.6 m/s both ways; sideways, back and diagonals go the way asked; the
  lean in and out; a foot down holds within 3 cm at 1.1…8.2 m/s with no pins. `mocap.test.ts` limits for running
  clips (feet 0.2, knees 0.16, hips 1.4 cm) and toes (0.16).

**Left for later phases:**
- The sprint's arms pump no more than the run's (its look is the lean and the stride); a sprint capture or keyed
  arms later (phase 10's sets).
- Sideways and back are walk-speed clips (CMU 143 walks them at 0.8 and 0.74 m/s): locked on at a run she strafes at
  their rate cap and longer stride, ~1.7 m/s, the capsule faster than that slides (pins hold it); 100STYLE's
  sideways and back runs are 1.2 m/s and turn every 2 s.
- CMU 143's sideways and back walker looks at her feet; the turning start's second step lands wide.
- Run 180° pivots begin a step or so after the stick turns (the clip's approach); a real GTA one plants on the next
  foot — a cut of 143_42 closer to its plant, or keyed.
- Against a wall the capsule stops and the loop plays on, feet held by the pins (phase 4: the ground and walls).
- The pack is 4.3 MB (phase 14).

## Phase 4 — the ground (built 2026-11-30)

**Done:** the captured clips on real ground. In `/dev/anim` ("plan 137 · graph": up and down stairs walking and
running, up and down a 20° slope, deep snow) on the life body, and in `/dev/move?anim=137` (the yard has a new flight
of real stairs at x 42–44: 17 cm risers, 28 cm treads, eight up, a landing, eight down; the tile stairs, ramps, hill
and deep-snow strip as before). Stills `design/screens/anim/p137/4/`: `stairs-up-side`, `stairs-down-side`,
`slope-side`, `deep-side`.

- **Measured** (`e2e/zz-p137-ground.mts`, the legs solved on the man's rig and the soles found by the pose's own
  joints along the sole's line, heel to ball): a foot down floats at most 0.9 cm on flat, deep snow and a 20° slope
  both ways, 0.3–0.4 cm on stairs both ways — no foot-frame over 1 cm anywhere; nothing sinks over 1 cm but a heel
  landing up a 20° slope (its toes 1.1–1.8 cm: past an ankle's reach, see below). On the stairs every step after the
  approach lands on one tread, centred (heel 4 cm, ball 24 cm into a 28 cm tread), two treads a step at a walk.
- **The ground layer** (`world/chars/anim/ground.ts`, `GroundFit`, after the foot pins and before the legs are
  solved): each foot down tipped to the slope about the point the clip holds, then raised till the lowest of its
  sole's line meets the ground under it (over a stair's nosing it bears on its middle); an edge told from a slope by
  the sole's middle (a 20° slope is 7 cm over a foot — it had read as a step); a foot up carried over what's under and
  near it (a cone ahead of its toes and behind its heel) and never into the ground along its sole; the hips let down
  for the lower foot down — and up to 8 cm (past a centimetre) when both stand over the shown body's eased floor —
  on a spring led by how fast the need moves (on a slope a spring alone trailed 4 cm), a lower foot's need ×1.3 (the
  leg reaches down and back), the tilt's own ankle drop counted; the trunk into the slope (0.4 of it up, 0.25 down);
  in deep snow the knee up as the foot comes through, the trunk on. `fitFeet`/`fitOnModel` take each foot's tilt.
- **Stairs** (`stairsAhead`: two edges or more evenly spaced within 2 m, 18–50 cm apart): the graph's step a whole
  number of treads — one, two when one would ask a cadence over ×1.45 — and nudged ±18% so the next foot lands
  mid-tread (where it'll land: the capsule's travel till its strike and the foot as played then). GTA's own stair
  stepping is the reference.
- **A hand to a wall** beside her when she's slower than 2 m/s within 62 cm of it (its palm flat at 1.22 m), her
  right hand on one right ahead; **walked into a wall** she stops against it (not stepping on the spot) and won't set
  off into one (`GraphIn.blocked`). **Brushing past someone** within 85 cm beside or ahead: the near shoulder turned
  back (up to 0.4 rad through the chest). Both through `PersonModel.handsTo` and the pose; tested, the shoulder only on
  the bench's numbers (no people on the pad but its dummies).
- **The heel strike** (phase 1's leftover): the moving walk clips' hips raised 4 cm in the bake and let down only
  where a leg can't reach; first a held foot's own reach (a foot on its ball lifts its heel up to 40°, a heel-strike
  flattens toward the floor) and a foot leaving on its ball pulls the hips at half weight — the trailing foot had held
  the hips down at every strike. Knee at heel strike: CMU 104's walk 43° → 22° (left) and 60° → 35° (right), CMU 39's
  35° → 19°/18° (a real one's ~5° at the touch, 15–20° a moment on). Running clips, idles and turns unchanged (raised,
  a run's knees popped); 100STYLE's slow walk and CMU 07's left as they were (their late stance couldn't reach).
- **Bake and pack**: the pack's `rig` now gives the man's rest hips too (the tests and probes solve on his body: a
  guessed rest hips put every foot 4 cm off).
- **Tests** (`ground.test.ts`): flat ground leaves the pose (only a clip's own dip under its floor lifted); a 20° slope
  each way; stairs each way; deep snow lifts the feet ≥12 cm more; a hand to a wall and away; a shoulder from a
  passer-by. 26 animation tests pass.

**Left for later phases:**
- Uphill a heel landing's toes dip 1–2 cm into a 20° slope: the clip's toes-up plus the slope pass the ankle's reach;
  a real one lands flatter there — the clip's strike pitch eased by the slope.
- CMU 104's right heel strike still bends 35°; the rig's ankle pivot (2.2 cm ahead of the life ankle) is the root of
  it — a rig/fitLeg change, for the switch (phase 15), as it moves today's keyed moves too.
- The first step onto stairs from a start lands as it falls (the stride matching runs while moving).
- The sandbox draws the stylized body (its legs aren't solved to the feet): the ground's only visible there in the
  hips; the bench shows it on the life body. In the world (phase 15) the life body is the one.
- Deep snow's depth is the caller's (the sandbox's strip: 0.3 m); the world's snow layer (plan 65) gives none yet.
- CMU's slope (74) and stair (13_35, 143_17) takes weren't needed: the ground layer and stride matching do it on the
  walk itself; a stair-specific gait (hands to the rail, a heavier climb) is phase 10's sets.

## Phase 5 — crouch and stealth (built 2026-11-30)

**Done:** crouching on the new runtime: down from standing, a crouched stand, setting off crouched (straight or toward
a way off her facing), a crouched walk at any speed to ~1.3 m/s, stopping, up again; crouching or standing up while
walking changes the loops in step. In `/dev/anim` ("graph: crouch, sneak, stop, stand", "crouch while walking",
"crouched, set off turning") and `/dev/move?anim=137` (C toggles: crouch, W sneaks at 1.0 m/s, let go stops, C stands).
Stills `design/screens/anim/p137/5/`: `crouch-down-side`, `sneak-side`, `stop-stand-side`.

- **Measured** (`e2e/zz-p137-moving.mts crouch`, no foot lock): the crouched walk's feet slide 0.1–0.4 cm a step
  median at 0.4–0.9 m/s (worst 0.9), 1.0 cm at 1.2 m/s; hurried past ~1.3 its stride shows (2 cm) — the sandbox
  crouches at 1.0. No pops through any crouch transition.
- **The clips** (`clips.py`, 100STYLE's Crouched, one subject): its crouched stand (hips 11 cm under standing), its
  walk (FW 10–12.5 s: the deepest straight stretch — later in the take it rises to near standing), a start from the
  crouched stand, the crouch down (its walk-in's stop and crouch) and up (its stand before walking out). Its fast
  crouch curves the whole take through (90° to −30° in two seconds) — no loop in it: the walk hurried serves. It never
  stops while crouched (every stop is a standing walk-out), so stops **brake**: the loop slowed in step at 1.8 m/s² to
  a halt and settled into the crouched stand. CMU's creeps (77_29, 77_34) crouch half as deep — another body's set.
- **The graph**: the standing set carries its crouched one (`SET_104.crouch`: the set, the clips down and up);
  `GraphIn.crouch`; a "shift" state for down and up (her arms eased from one way of standing to the other through it —
  the subject flung its arms ahead going down and aside coming up), the head lifted as the crouch comes so she watches
  ahead (the subject looked at its feet); a start that can't turn is turned toward the way asked over its first 0.9 s.
  The pose the next hand-over blends from is now saved before the springs laid on after (the lean, the head's lift) —
  counted in an offset and laid on again, they doubled at every hand-over.
- **The bake**: the root's heading from the line through the thigh joints, not the pelvis bone's forward (a crouched
  pelvis tips it toward the floor); the moving walk's hips raise (phase 4) left off crouched clips (it'd make the
  crouch shallower).
- **Tests** (`graph.test.ts`): crouch down → stand crouched → start → sneak → brake → stand crouched → up, in order, no
  pops, the hips ≥8 cm down crouched, the brake within a metre; crouching mid-walk in step; a crouched start turned
  toward 90° and −60°. 29 animation tests pass.

**Left for later phases:**
- 100STYLE's crouch is a sneak, not GTA's low combat crouch (hips 7–11 cm down, not 30): a deeper crouch needs another
  capture — phase 10's sets, or the guns' own crouch (not touched).
- No crouched turn on the spot (the start turns her instead), no crouched pivot, no crouched sideways or back yet
  (100STYLE has Crouched SW/BW; they curve like its run).
- The crouched start→walk hand-over slides one step ~9 cm without the foot lock (the pins hold it at play).

## Phase 6 — air (built 2026-11-30)

**Done:** jumps, falls and landings on the new runtime; a vault and the dodge's roll from captures; everything the
captures don't have bridged to today's moves. In `/dev/anim` ("graph: standing jump", "running jump", "walk off a 1.5 m
ledge", "run off a 3 m ledge (the roll)") and `/dev/move?anim=137` (Space jumps standing or running). Stills
`design/screens/anim/p137/6/`: `jump-standing-side`, `jump-running-side`, `ledge-walk-side`, `ledge-run-roll-side`.

- **The clips** (CMU, each checked against gravity — a 37 cm jump airborne 0.55 s, so true 120 fps): 13_39 a standing
  jump straight up, 16_05 a standing jump forward, 127_25 a running jump over a knee-high bar that runs on (and its
  mirror: off the other foot), 82_02's landing off a 62 cm ledge (the deep squat, up again), 127_23's roll and up out
  of a running dive (on a mat: its floor band widened).
- **The graph**: states air · land · verb. A push (the core's `takeoff`) picks the jump by her speed — up under
  0.5 m/s, forward under 1.8, the running one past — off the foot that's down; stepping off an edge falls through the
  forward jump's fall. The flight is timed to the body's (KH's is higher and quicker than any capture): rising by its
  rise spent, falling by its fall done; the clip's time eased toward that, never jumped; the capture's own rise taken
  out of its hips and feet (left in she rose twice: the core carries her). Falling past 0.45 s her arms wheel and legs
  pedal (a flail layer). Landing by how far she fell: under 1.2 m the jump's own landing on from where its flight got
  to; past it off the ledge's, the hips squashed 6 cm a metre further (to 20); past 2.2 m at a run (≥2.2 m/s) the
  roll; then into moving or standing. The core's vault plays the running jump over the top by the verb's time, its
  roll the roll; a mantle, the slide, the air dash and Flowmotion aren't the graph's (`GraphOut.bridge`): the sandbox
  shows today's pose for them and tells the graph (`shown`) so it blends back out of it.
- **The bake**: the arms' flips repaired too (`unflip`: shoulders, elbows, wrists — 127's roll spun an elbow); the
  arm-roll smoothing kept to where the twist reads soundly (an arm overhead has none: its unwrapped twist leapt 2π,
  an elbow spun 1.4 rad in a frame); jumps' and landings' hips and limbs held to explosive limits in the tests (knees
  15–20 rad/s, the hips to ~4 m/s into a landing).
- **Tests** (`graph.test.ts`): a standing jump in order with no pops; a running jump off the foot down and on into the
  run; falls from 0.3 to 6 m standing and running land on the right clip and end standing or moving; a vault plays in
  step and runs on, a mantle bridges. 33 animation tests pass. Live in the sandbox: idle → air → land → idle; run →
  air → land → move.

**Finished after (2026-11-30, "finish phase 6") — Flowmotion and the climbs on the new runtime, nothing bridged:**
`world/chars/anim/flow.ts` poses each from the captures and a few key poses (F7a: kept superhuman, its own clips — no
free capture has a wall run, a grind or a pole swing): along a wall the captured run rolled ~63° off it, its feet on
the face; up a wall the run at the core's climbing speed, its feet carried up in front onto the wall and their soles
turned to it (`GraphOut.tilt`); a rail 100STYLE's Balance stand (`grind`, baked), a little crouched; a ledge hang (hands
on the edge — `GraphOut.hands`, the model's arm reach — knees bent, feet to the wall, a sway), the climb up onto the top
(hang → over the edge, a knee up → crouched on top), a mantle (reach → hang → over → crouched), the sprint's slide (down
onto the hip over its first 30%, a leg out ahead), a pole swing (both hands on the pole, leant out); the flow jump's
spin and the double jump's flip the standing jump's tuck turned a whole turn (round her up, over forward), the air
dash the running jump's flight laid forward. The graph's "flow" state blends in and out of each like any hand-over;
leaving one she falls on (the forward jump's fall) or stands or sets off. The sandbox sends the core's Flowmotion state
(`flowLook`), the mantle and the slide (verbs), the air dash, a flow jump's spin and the double jump's flip (its count
of jumps in the air going up) as flow moves; the vault and the dodge's roll stay verbs. Stills: `flow-wallside`,
`flow-wallrun`, `flow-grind`, `flow-hang-climb`, `flow-swing`, `flow-spin-flip-dash`, `mantle-slide`. Tests: every move
posed (none bridged), its feet where they belong (on the wall's side, up in front on a wall run), its hands on the edge
or the pole, in and out with no pops beyond a jump's speeds, ending standing. 34 animation tests pass.

**Left for later phases:**
- The flow moves are composed and keyed, not captured: their timing is the core's, their looks the run's and the
  jumps' made over — a wall run up reads as a scramble, the pole swing holds still in its lean while the core circles
  her (her head close by the pole), the hang is a held pose with a sway. Captures or hand-keyed clips in Blender would
  better them (phase 10's sets, or a Flowmotion plan of its own).
- Not driven live through Flowmotion in the sandbox (the tests and the bench cover each move; the jumps were driven).
- Very long falls (6 m) land on the ledge clip squashed: phase 8's active ragdoll takes the hardest (the sandbox
  already ragdolls past 6 m).

## Phase 7 — swim (built 2026-11-30)

**Done:** treading, the breaststroke, the crawl, under water, the duck dive, a dive in, the climb out and wading, on the
new runtime (`world/chars/anim/water.ts`, the graph's `swim` and `wade` inputs). In `/dev/anim` ("graph: swim — tread,
breaststroke, crawl, tread", "swim — duck dive, under, up again", "dive in, swim across, climb out", "wade in, out to the
chest, back"; the bench draws the water and looks from over it). Stills `design/screens/anim/p137/7/`: `breaststroke`, `crawl`,
`tread-front`, `duck-under-up-side`, `dive-in-side`, `climb-out-side`, `wade`.

- **The captures**: the free sets have no swimmer in water. CMU 126 swam bent over a bench: its hips upright, its spine
  folded ~110° onto the bench, its legs on the floor. Its breaststroke (126_03, four cycles of 1.975 s looped where they
  match) is baked `afloat` (no contacts, no pins) and its arms, head and trunk worn: the trunk laid flat at the surface
  (half its heave kept — the bench subject rose ~45° each breath), the arms lifted 0.45 rad toward straight ahead (on
  the bench they reached ahead and down). Its backstroke (126_01) is baked too but unused: its arms swing out wide to
  the side, a windmill as a crawl.
- **Composed in step**: the breaststroke's frog kick keyed from the moment the hands are furthest back (found in the
  capture: the arms' least reach once a cycle) — legs together through the pull and glide, heels drawn up as the
  hands come in, whipped round and together as they shoot forward — and the head up out of the water to breathe as
  the hands come in. The crawl from key frames of the upper arm's whole turn (its way and the way its elbow bends,
  slerped, the turn half round on itself made in the push so it leaves the water elbow first): over her back with the
  elbow high and the hand low over the water (40%), the catch with the forearm down, pulled under her chest and pushed
  past her hip (60%); the shoulders rolled to the pulling side (the hips a third as much), a breath to the right each
  cycle, a six-beat flutter kick. Treading upright, shoulders at the surface, an eggbeater kick, the hands sculling at
  chest height. Under water the breaststroke laid along her pitch (no breath); the duck dive head down, hips up, into
  it; a dive in the running jump's flight with the arms straight over the head, from leaning off the edge to head first
  (~45° down) into the water and level under it. The climb out is the flow `mantle`. Wading, past her thighs her arms
  come up and out over the water and she leans into it (a layer, eased in over 0.3 s); the ground fit lifts her knees
  out of it (`wadeLift`: high through the shallows, pushing through it past her thighs).
- **The graph**: a swim is a flow move of its own (`swim:<mode>`), its modes blended by inertia — into the water quick
  (0.12 s), a stroke's change a stroke to settle (0.25), out of a duck dive or a dive quick (0.15). Plan 66's modes and
  the core's reading of them (afloat, under, a sprint for the crawl, the dive) are what the world will send (phase 15).
- **Tests** (`water.test.ts`): each mode lies as it should (the strokes within 30° of level and face down, hips a hand
  under the surface, feet behind and under it; treading upright with the hips 45 cm under it; a dive head first past
  30° down and levelling; under along its pitch); the strokes loop with no seam; tread → breast → crawl → duck → under →
  up with no pops; a dive in from standing, under, up, out standing; wading deep the arms come up. 39 animation tests
  pass (the pack's per-clip jump check leaves the swim captures to `water.test.ts`: worn raw, their bench heave is
  quicker than a clip's limit). The water specs (`water.spec.ts`, plan 66's world swim — the world is still on
  today's runtime until phase 15) pass, 2 of 2, on a production build (:3109, 3.1 min).

**Left for later phases:**
- The strokes are half captured, half composed: the crawl's arms are keyed, the kicks are keyed; a swimmer captured in
  water (none free) or hand-keyed clips in Blender would better them. Treading's eggbeater reads as slow pedalling.
- Not live in the sandbox (`/dev/move` has no water): the world drives it at the switch (phase 15), from `p.swim`,
  the speed, the sprint and the pitch as plan 66's `Swim2` reads them; the surface ride (`SEA`) is plan 66's.
- No stroke-to-tread stop or tread-to-stroke start of its own (inertia blends them); no backstroke (the world has none).

## Phase 8 — the unplanned (built 2026-11-30)

**Done:** pushes, hard blows, car hits, long falls and stairs, on Jolt with an active ragdoll (F5a) and on the graph. In
`/dev/move?anim=137`: K / J pushed from in front / behind (a stagger on her feet), Shift+K / Shift+J a hard blow (over
she goes), H a car from her right, a fall of 6 m or more (knocked over in the air ~2 m above the ground, so she braces
first). Stills `design/screens/anim/p137/8/`: `push-front-stagger`, `push-back-stagger`, `blow-front-getup-back`,
`blow-back-getup-front`, `car-guard-writhe-getup-side`, `stairs-tumble-getup` (live contact sheets, today's look: the
sandbox's), and the captured get-ups raw on the bench (`clip-getupfront`, `clip-situp`, `clip-sitstand`, `clip-getupside`).

- **Captures** (CMU, fetched 11-30 with the user's OK): 77_16 a get-up off the face (push-up, a foot under her, up into
  a ready stance), 111_07 off the back (sits up, sits — the sit cut out — then up: `situp` + `sitstand`), 77_18 off
  the side, 104_13's stumbling walk (a forward lurch and a backward reel, trimmed to their steps); 77_17 and 111_08 kept
  unused (slower, or a roll through the side that spins the root); 91_59 unused (a spin jump); 139_16 is a byte copy of
  77_16 in the BVH mirror (deleted). The pipeline's `lying` clips: the pelvis levelled from the standing frames only
  (levelled off the lying ones it turned 90°), the feet held only once the hips are off the floor.
- **The motors** (`shared/physics` `driveRagdoll`, `steerRagdoll`, `ragdollVels`): every ragdoll joint now has a
  position motor (9 Hz, critically damped; off and torque-free until driven, so today's world ragdoll is unchanged),
  driven to a pose's joint turns (`SetTargetOrientationBS`: the parts are laid on their bones, so a pose's joint is the
  motor's target as it is), as hard as a torque per joint (a grown person's: hips 260 N·m … neck 60).
- **The behaviours** (`world/chars/anim/active.ts`, `ActiveRag`): *balance* (stood when hit: a hand at the hips and the
  chest holds her weight, slows the push and turns her upright, letting go over 0.15–0.45 s — the harder, the shorter;
  her arms wheel, her feet patter the way she's going) → *fall* (the arms out the way she's going over — ahead, behind
  and out, to a side, mixed by her hips' way and her top's lean — or, hit by a car or tumbling past 7 m/s, curled with
  both hands over her head) → *down* (gone soft as she lands, a little of the brace kept) → *writhe* (as long as she's
  hurt — from how hard she hit, longer for a car: curled, knees drawn up in turn, a hand held to her chest) → *settle*
  (the get-up whose first frame lies nearest her roll about her trunk — face, back, side, either mirror — picked, her
  limbs drawn to it) → *up*: the root put where that frame has her hips and her trunk's line, and the graph's get-up
  played from there by its own motion.
- **The graph**: `down` (shown the ragdoll, bridged), `getup` (the clips in turn — face 1.1×, back 1.25× then 1.15×,
  side 1.15× — into standing or setting off), `stagger` (a push on her feet: the forward or backward reel by the push's
  way, turned onto it over 0.35 s, its motion along the push from the first step, as far as the push was hard).
- **Tests**: `active.test.ts` on the real Jolt and pack — pushed from behind she fights, goes over forward hands out
  ahead and gets up off her face; from in front, back with her hands behind, up off her back or side; a car: no fight,
  her head covered, writhes ≥ 1.5 s, gets up; fallen 6 m, hurt and up; pushed at the top of a flight she tumbles down it
  and gets up on the tread she lies on; nothing more than 5 cm into the ground anywhere; ragdoll → get-up → standing
  with no pops (the hand-over's first 0.4 s at the graph's limits, the rest at the capture's own). `graph.test.ts`: a
  push four ways, carried ≥ 0.5 m within 40° of it, no pops. `ragdoll.test.ts`: a motor bends a knee and straightens it,
  with no torque it doesn't pull. 46 animation tests and 86 physics tests pass. No world spec covers the ragdoll (the
  world runs today's `Downed` until phase 15; the motors are inert there), so none was run.

**Left for later phases:**
- She never catches herself: a blow past the stagger's always ends on the ground (no stepping balance on the ragdoll —
  Euphoria's foot placement); a stagger is the clip's, not physics'.
- The stumbles are acted (104_13 is a drunk's lurch, its arms flung): read as a reel, a little theatrical.
- The brace reads its direction from the chest's frame: head first over a stair edge it turned to "behind" as she
  pitched over.
- The get-ups end in the capture's crouched ready stance and blend to idle; the face-down one springs up fast (its
  hips ~1.6 m/s, as captured). On stairs the get-up is flat-ground motion with the feet fitted after.
- The world (cars hitting people, the dark's fights, falls) still goes limp on `Downed` till the switch (phase 15).

## Phase 9 — acts (built 2026-11-30)

**Done:** every act in `busy2`, `together2`, `emote2`, the phone (`phone2`), the mug (`hold2`) and every seat (`sit2`)
has a captured version in `world/chars/anim/acts137.ts`, taking what today's takes and giving what it gives (an `Act`),
so the world switches module at phase 15. New: leaning on a counter (`lean2`), picking something up (`pickup2`), a door
(`door2`). On `/dev/anim` ("plan 137 · graph", the `acts:` scripts: a chair, a desk typing, the phone, walking on the
phone, a mug, busy uses, together, emotes, a counter, a pick-up, a door). Stills `design/screens/anim/p137/9/`: the
bench (`sit-desk-walkphone-mug`, `phone-busy-emotes`, `together-lean-pickup-door`, `sat-on-chair-close`) and the raw
clips (`clips-*`).

- **Captures** (44 CMU takes fetched 11-30 with the user's OK): 13_04 a chair-height sit down, sat (hands on the thighs),
  the chin in a hand, up; 14_30 leant on the knees sat; 86_15 sat talking with the hands, legs crossed; 13_01 a high
  stool; 82_05 sat on the ground; subject 79/80's actor everyday acts — 80_25 a call raised to the ear and held, 79_80
  a palm pilot thumbed (the texting), 79_78 a camera held up (photo, video, selfie's body), 80_26 dialling, 79_41
  coffee sipped, 79_38 a bottle drunk, 79_15 a sandwich eaten, 79_85 a laptop typed on, 80_70 a piano, 79_31 a
  chalkboard, 80_06 paying; 26_09 a squat to pick up, 80_08 a bend; 22_18 leant on a stool with both hands; 80_01 and
  79_06 handshakes, 22_13 a soda passed; 80_43 clapping, 80_44 laughing, 79_69 cheering, 113_27 a wave, 113_16 a shrug,
  111_02 a bow, 113_24 a throw. Fetched, not used: 75_17–20 (60 fps written as 120; the sits fine but the stool's
  better), 86_09, 79_36/37, 80_40, 79_19, 79_16, 02_06, 79_25 (a pantomimed box), 80_43's other half, 13_26, 79_70.
  Subject 79 stands in a wide straddle — its acts are worn from the spine up only.
- **How they're worn:** standing acts are the capture's upper body over her stand or walk (GTA's layering — the
  phone while walking). Where today's act puts a hand ON something (keys, a game's controls, a button, the partner's
  hand, the selfie's arm), that arm is today's — its share of the capture is one less its target's weight, eased as
  the target is — and with both hands on, the trunk too (its lean is the reach). Bending or crouching uses (the vending
  tray, a pool shot) stay today's whole. One-shots played round (a sip, a payment, a clap) fold their last 0.4 s into
  their first. Sitting is whole: the sit down mapped onto `u` from where the hips leave standing height to the seat,
  the sat loop (its legs and feet held as she sat — its own slid 18 cm across its join), every 16 s a variation (the
  chin in a hand, leant on the knees) in the upper body, the stand up; each clip read against its own sat (a clip's
  root is its hips low-passed: a sit down ends behind the sat loop's), the hips landed where the seat's fit puts them
  (today's: the world places her root by it), the legs solved from these hips onto this floor — eased in with the
  descent (a straight leg out of reach snapped bent as the hips dropped). On a seat with a back, the trunk, pelvis and
  the hips' depth are today's (sat back in it; the capture sat forward on a stool); typing, the pelvis too.
- **Tests**: today's contracts run on the captured acts too (`tp/*.137.test.ts`: every seat — feet on the floor, hips
  on the cushion, knees at the front, back to its back — for three bodies; the keys sat and stood, the piano; every
  use's hands on its parts; the sip at the lips) — all pass. `acts137.test.ts`: each act moves as captured (its trunk,
  head or free arm off today's), each smooth through its time (an arm's jump only where today's own target snaps — its
  whiteboard at 6 s), sit down → sat 25 s → up on a low, a chair's and a high seat smooth with the hips onto it, the
  lean's hands on the counter, the pick-up's hand on the thing at the bottom, the door's on its handle and through.
  The pack's checks wear each clip as it's worn (the standing acts' and sat loops' legs never are). 84 tests pass
  (anim, the contracts on both, feel, motion). The world still runs today's acts (phase 15), so no world spec was run.

**Left for later phases:**
- Sitting "by approach angle" is the world's walk to the seat (today's); the captured sit down starts backed onto it
  (its own turn and step cut off). A sit-down from the side or from behind isn't its own clip.
- The together acts other than the handshake, the pass and the wave (high five, fist bump, cheers, hug, kiss), the
  heart, the question, the tape and the throw (113_24's is a weak underhand) are today's; the shrug is captured but
  barely reads.
- Doors are composed (no capture has one) over the give's reach; carrying (a box in both arms) is still today's hold.
- The pack is 11.8 MB of JSON now (phase 14's cost pass: quantize, split by group, load lazily).

## Phase 10 — people (built 2026-11-30)

**Done:** a crowd where no two walk alike. Each person gets a movement set from who they are (`world/chars/anim/
people.ts` `personSet`: gender, build, the face's age, the avatar's `gait` as persona — calm, bouncy, heavy; brisk,
tired, old), walked at the style's own speed, with their own small ways on top; moods (hurt, tired, cold, scared) are
laid over anyone's walk and stand by the graph (`GraphIn.mood`). On `/dev/anim` ("people: …": eight people, and one
walking through the four moods). Stills `design/screens/anim/p137/10/`: `crowd-eight-people`,
`moods-hurt-tired-cold-scared`, `styles-1…3` (the styles raw).

- **The styles** (100STYLE's forward walks, each the take's straightest, quickest 4 s — a fixed cut landed on the
  takes' turns: a 0.26 m "cycle" on the spot): proud, strutting, depressed, elated, old, heavyset, hands in the
  pockets, arms behind the back, stiff, swinging shoulders, pendulum hands, on heels, wiggling hips, duck-footed,
  sliding feet; the moods' limp, walking in the dark, arms folded; stands for the depressed, in the dark, the limp,
  proud, stiff. Left out: BigSteps (a lunge), TogetherStep (its cycles never joined), Rushed (its take curves — the
  cycle's hips 22 cm apart sideways at its ends), OnHeels' stand (slid its feet 11 cm).
- **Picking:** each persona has its styles, each likelier by gender, build and age (wiggling hips and on heels for
  women, swinging shoulders for men, heavyset and duck-footed for the broad, hands in the pockets for the young, arms
  behind the back for the old); past age 0.72 the old's (the shuffle, sliding feet, arms behind the back); brisk walks
  a fifth faster. The style's stand goes with it where it has one, else one of everyone's by the seed.
- **Their own ways** (`Tweak`, seeded, peaked at most people's): the trunk's lean, the head's carriage, the arms'
  swing (±30%), the elbows' bend, the hips' sway (more for women), the toes turned out, the arms carried out (broad
  wider), their pace (±8%) — laid over everything she does on her feet.
- **The graph:** a mood's walk joins the walk's blend at the same step phase by how much she feels it (scared at most
  half: its arms out ahead), its stand over hers standing; cold adds a shiver and drawn-up shoulders; eased over ~1 s.
  The set-off and stop thresholds follow the person's walk (the old shuffle is 0.25 m/s, under the 0.35 it had), and a
  walk far slower than the captured start sets off straight into itself and brakes in step (the start left her in a
  jog a moment).
- **Tests** (`people.test.ts`): 40 people of mixed traits — at least 12 styles among them, and no two of a style
  within a watcher's least difference in all of speed, cadence, lean, head, swing, elbows, sway, toes and arm width;
  the styles follow the traits (the old shuffle; broad and heavy, heavyset ≥ 40%; a young bouncy woman never the old's);
  each mood changes the walk and the stand, ramped in with no pops; each of the 40 sets off, walks at their own speed
  and stops with no pops and never a jog. 83 tests pass (anim, the acts' contracts on both, feel, motion). No world
  spec (the world switches at phase 15).

**Left for later phases:**
- One actor (100STYLE's) walks every style: the tweaks and the CMU walks keep a crowd apart, but a style's walk is the
  same man's for women and men alike (no women's capture in the free sets' styles).
- The world must ask each person for their own walk speed (`walkSpeed`) at the switch (phase 15): asked much faster,
  a slow style goes to the jog.
- Moods' runs: none (a run is everyone's CMU 104).

## Phase 11 — night (built 2026-11-30)

**Done:** the night's moves from captures in `world/chars/anim/night137.ts`, each taking what today's (`night.ts`) takes
and giving what it gives (the world switches module at phase 15): the torch held out (CMU 77_05's crouched look round
with a flashlight raised, mirrored into the left hand; more scared the more she's afraid — 79_73), struck (today's
throw from the blow, the arms up to guard as 76_03 guarded against an attacker), crawling (133_01's crawl, one cycle cut
by its hand's lifts, played by its phase), kneeling by someone (23_03 kneeling to comfort), bent over a car's engine
(22_18's lean), and the shadowed — a zombie's walk for their lurch (104_41), a shamble lurking (120_22), the attack at the
end of 76_01's backing off for the windup and the strike, 76_03's arms up when a beam's on them and its duck in the
recoil — their time still caught a beat now and then (today's glitch), their hands clawed. The scared mood (phase 10) is
now CMU 91_32's scared walk and 79_73's scared stand (100STYLE's in-the-dark groped with its arms out). The gun's aim
and reload, the fear's hunch and the shot's fall are today's (re-exported). On `/dev/anim` ("night: …"). Stills
`design/screens/anim/p137/11/`: `torch-crawl-kneel-bonnet-shadowed` (the bench), `clips-*` (raw).

- **Contracts kept** (what today's sets as a contact or a direction stays today's, the captures move the rest): the
  torch's arm along the look and the chest turned after it; the hands planted crawling; the hand on the one knelt by;
  the hands in the engine; the blow's throw by where it came from; a beam's side — that arm over the face, the body
  turned from it.
- **Tests** (`night137.test.ts`): feel.test's phase 7 and 8 checks on the captured moves (struck from ahead the trunk
  back, from behind forward, the guard up; a planted hand slides < 5 cm/s; a beam from either side covered and turned
  from) — pass; each move the capture's (off today's), finite, smooth (the glitch's catch-up frame its own). 85 tests
  pass. **The dark specs** on a production build (:3109, Metal): `dark.spec` passes; `night.spec`'s two fail at the same
  step — a player's torch never comes on through `toggleTorch()` ("her torch on", "B sees A's torch") — the world's torch
  (plan 87 made it an item lit only from the left hand), not this phase's (the world still runs today's night moves; no
  torch, room or world-server code changed). Not checked against HEAD's build.

**Left for later phases:**
- No capture of someone being hit: the throw is today's, the guard captured.
- The crawl's captured hands hover a few centimetres over the floor on our body (today's planted targets put them down).
- The lurk (120_22) is a mild shamble; the shadowed's own wrongness is still today's glitch and claw over captured
  people.
- night.spec's torch steps need bringing up to plan 87's torch (a spec fix, or the toggle).

## Phase 12 — vehicles and boards (built 2026-11-30)

**Forks asked (2026-11-30, the plan's premise didn't hold):** the skate's clips are hand-keyed in Blender (tools/art/
skate-anim — its footage only ever measured, MediaPipe's single-camera yaw too unsteady to retarget: plan 106), and no
free capture has anyone getting into a car or riding a bicycle (CMU's "driving" and "motorcycle pose" are mimed
standing). Decided: **the skate moved onto the new pack** (its clips as they are, in the new encoding, its tests kept);
**cars and bikes keep their planned geometry and limbs (the contacts), with captured life over the sat bodies, a bike
pose contract added, the faults test run.**

**Done:**
- **Skate:** `tools/art/anim/skate_pack.py` packs the skate build's 80 clips as `public/life/anim/skate.json` (version
  2: each moving channel base64 Int16 with its own scale, a still one its number, times in ms — 420 KB from 579 KB, worst
  rounding 2·10⁻⁴; Euler kept, a flip's turn unwrapped past 2π), run at the end of the skate build;
  `world/chars/anim/pack.ts` (`int16s`, `decodeSkate` — no imports: the skate's chunk doesn't take the people's) decodes
  it; `world/skate/pose.ts` plays it (live in the world now). Its tests on the new file (feet on the board within 2 cm,
  flips land level, the player whole) plus one that it holds the build's clips within the rounding; in the game,
  `skate-direction.mts` passes (body 1.4° off the nose) and `skate-poses.mts` shows push, crouch, ollie, kickflip, indy,
  manual.
- **Cars:** `world/chars/anim/vehicles137.ts` `car3` — today's seat fit with a sat person's life over it (CMU 13_04's
  sat, laid on as a change from its own mean: the trunk a little, the head more, a driver's eyes kept mostly on the
  road); the seat contract (`tp/car/seatfit.137.test.ts`: feet on the pedals and floor, the back to the seat, the wrists
  on the rim within 3 cm, the kart's feet on its pedals) passes at three moments of the life. The get-in and get-out are
  plan 100's (`carStep` re-exported); `car/getin.test.ts` — zero faults over every door of the 19 — passes.
- **Bikes:** the rider had no pose test; `world/bike/pose.test.ts` is its contract — on all 12 bikes, round the cranks in
  eighths, sat and stood, today's rider and with the sat life over it (`riderLife`): the wrists on the grips within
  3 cm, each ankle going round with its pedal (its offset from it varies < 6 cm), the hips over the saddle. It found two
  real faults in plan 101's rider, fixed in `bike/pose.ts`: stood on the pedals, a foot left its pedal by up to 19 cm at
  the bottom of the stroke (the hips now let down so each leg reaches — the stroke's bob, never below sitting), and on
  the mountain and road bikes her hands stopped 13 cm short of the bars (she now bends over till her shoulders are
  within an arm's reach, past the old cap for a racer). 100 tests pass (anim, the acts' and seats' contracts on both,
  getin, bike, skate).

**Stills** `design/screens/anim/p137/12/`: `skate-in-game-new-pack`, `bike-town|mtb|road-in-game` (the game's own pose
sheets, `e2e/bike-poses.mts`).

**Left / open:**
- (checked after, 11-30) The in-game bike sheets *looked* as if a foot hung below its pedal at the bottom of the stroke
  (crank 270°, stood). Probed in the game on a real town bike (`e2e/zz-p137-pedal.mts`: the real pedal nodes against the
  posed body's joints, and both projected onto the sheet's own camera): each ankle 12–14 cm over its pedal at every crank
  angle, sat and stood — the sole on it, for a life body in shoes — and on the picture the toe at the pedal's height. Not
  a fault: on a 17 cm crank the bottom pedal is 16 cm under the bottom bracket, ~13 cm off the ground, and the shoe hides
  the thin pedal. The sheet tool (`e2e/bike-poses.mts`) sends `mod:clear` at its start and end — every vehicle Ana has
  spawned retired, not only its own bikes; none were left after.
- The car get-in/out and the bike's tricks are today's keyed (no capture exists); the sat life is the only capture in
  them. The driver's upper body could take CMU 79_76/80_38's mimed driving (not fetched).

## Phase 13 — the face (built 2026-11-30)

**Done:**
- **Shape keys:** nine new shapes on both bs bodies from MakeHuman's expression units (already credited): `browUp`,
  `browInner`, `browDown`, `squint`, `eyesWide`, `frown`, `lipsRound`, `lipsWide`, `lipsPress` — made on the cage
  (`tools/art/life/build_person.py` SHAPES) and carried onto the bs body, its brows and lashes (`build_bs.py`; the
  brows/lashes take the five round the eyes, the cage's same-named keys removed first so the cards get no `.001` twins).
  The published GLBs weren't rebuilt whole (a bare build lacks the shoes/hats/extras life data): the shapes were
  grafted in by `tools/art/life/graft_morphs.mjs <published> <built> <out> a,b,c` — it checks the base positions match
  (meshopt decoded), copies the targets (sparse ones too), and leaves the rest byte for byte. The compare: the same
  meshes, joints, life data and wear files, only the new shapes added.
- **Their strength:** MakeHuman's units came through at about half a real face's travel (the brow raise 0.5 cm, the eyes
  widened 0.25 cm), so `life.ts` `FACE_GAIN` scales them where they're set (browUp ×2.1, browInner ×2.2, browDown ×1.5 —
  more kinks the brow cards at the inner end —, squint/eyesWide/lipsWide ×2, frown ×1.6), the same on body, brows and
  lashes so they move together.
- **The runtime:** `world/chars/anim/face.ts` `Face`, one a person, seeded: the eyes fix 0.3–2.5 s (shorter when shown a
  look, quicker afraid) and dart between as one vector at ≤ 8.7 rad/s (a saccade's ~500°/s), a new look gone to at
  once; blinks every 2–6 s by the mood's rate (afraid more, angry or surprised fewer), now and then twice, one with a
  big glance; speech in syllables of 0.16–0.28 s, each its jaw and lips (rounded, wide, or pressed for a b/m/p), phrases
  of 1.5–4 s with breaths between, the jaw by loudness when the voice is heard; the eight moods (`MOOD_FACE`: happy, sad,
  angry, scared, surprised, tired, cold, hurt) eased in over ~⅓ s, the cold's teeth chattering. `PersonModel.
  setExpression(shapes)` → `LifePerson.setShapes`. `face.test.ts` (5): blink rates and shape, fixations and saccade
  speed, syllable rate and pauses, each mood on its own shapes and gone again, two people never alike.
- **The bench:** `/dev/anim` scripts "face: the moods one after another…", "face: talking, looking about", "face: the
  eyes on their own, blinking" (their trunk and head held upright, so the idle's own looks stay off the close-up);
  `&head=1` aims the camera at the head. Close-ups by `e2e/zz-p137-face.mts`.

**Stills** `design/screens/anim/p137/13/`: `moods-man`, `moods-woman` (the eight in order), `talk-man`, `talk-woman`
(0.08 s apart), `eyes-man` (a second apart: the darts and a blink).

**Left / open:**
- Beards and garments don't follow the mood or mouth shapes (a full beard stays put as the jaw opens); the hair cards
  over the brows don't either.
- Both bodies' brow cards are ragged at their upper edge, and the woman has a stray brow strand at her right eye's outer
  corner — both in the published files before this phase.
- The teeth read dark and bluish when the mouth opens (their material, not this phase's).
- Nothing in the world drives `Face` yet — the switch (phase 15) wires look targets, speech (voice level) and moods.

## Phase 14 — cost (built 2026-11-30)

**Measured** (`apps/client/src/world/chars/anim/cost.bench.mts`: 20 people walking and stopping at 60 Hz in node, each
runtime as the world drives it — today's Motion3 with its `loco` input, i.e. plan 58's Locomotion; the new one the
person's graph and the legs solved to the clip's feet). Before this phase the new runtime was already the cheaper
(an early run compared it with Motion3's old walk cycle by mistake — it leaves `loco` out — and read ×1.5); the work
below made it cheaper still:

| | per person a frame | 20 people a frame | vs today |
|---|---|---|---|
| today (Motion3 + Locomotion) | 46.7 µs | 0.93 ms | — |
| new, every frame (all 20 near) | 7.7 µs (13.4 before) | 0.15 ms | ×0.17 |
| new, a crowd 2–40 m at its rates | 3.0 µs | 0.06 ms | ×0.06 |

The pack: 15.0 → 7.7 MB (gzip 7.5 → 3.9 MB); read and decoded 45 → 5 ms (node).

**Done:**
- **Sampling** (`mocap.ts`): no arrays made per sample (the four frames about a moment kept in module numbers; each
  joint's neighbours signed and splined in place); `sampleQuats`/`sampleClipQ` give a pose as quaternions; `sampleRoot`
  and `sampleLift` read only the root or the hips' height (the graph sampled whole poses for a speed, a turn left, the
  way moved, a jump's arc). The moving blend (`graph.ts` `sampleBlend`) blends its loops in quaternions and turns each
  joint into angles once (it went angles → quaternion → angles per loop) — half the garbage a frame.
- **Angles from turns** (`anim/euler.ts` `eulerOf`): three's `Euler.setFromQuaternion` builds a whole matrix first;
  this works the same terms out from the quaternion — bit for bit the same over 200k random turns. Used across the
  runtime (graph, mocap, layers, legs, ground, water, flow).
- **The graph's frame**: the transition offset's spring stepped in place (it made a pair per axis per joint per
  frame); the gait groups made once per set and side (three times a frame before).
- **Shared sampling**: what's shared is the pack's work, not the poses — a crowd's people are seeded apart in their
  clips' time, so two never sample one moment; each clip is decoded once for everyone the first time anyone plays it,
  and its mirror made from it then.
- **Rates by distance** (`anim/rate.ts`): every frame nearer than 10 m, 30 a second to 22 m, 15 to 40 m, then 10;
  the legs solved to the clip's feet within 25 m (past it the clip's own, a foot's centimetre under a pixel).
  `Stepper` per person: no time lost (what's skipped is stepped next), staggered by seed so a crowd's steps spread
  over the frames. `rate.test.ts`: stepped at 30, 15 or 10 Hz three people walk, stop, walk and stop through the same
  states (at 30 and 15 the same clips) as at 60, 80% of moments within 0.2 / 0.32 / 1 rad of the 60 Hz pose (a step
  later to a hand-over can start a stop at another foot's point — the same stop, shifted), no joint faster than at 60.
- **The pack lazy**: mirrors folded — 120 of the 244 clips were their twin's mirror, stored whole; `tools/art/anim/
  fold_mirrors.py` checks each (turns, hips, root, contacts, strikes, way, turn exact; feet within 1 mm — 0.7 at
  most, the rig's thighs 0.65 mm off centre), drops it and flags its clip (pack version 2; run at the end of
  build.py). `decodePack` decodes each clip the first time it's asked for and makes its mirror then (`mirrorClip`);
  checked against the old pack: every clip the same but the feet's ≤ 0.7 mm. The world fetches the pack only when
  phase 15 asks for it (`loadMocap`, nothing on the page imports it).
- Tests: 92 pass (the anim suite, the acts', seats' and car's contracts, bike, skate, motion, chars); the bench plays a
  mirrored walk from the new pack (`design/screens/anim/p137/14-mirror-walk.png`).

**Left / open:**
- Measured in node; the world's frame (in the browser, with skinning and the rest of Motion3) is phase 15's and 16's
  to measure live.
- `rate.ts` isn't wired yet: person3d steps everyone on screen every frame (and off screen every half second) —
  phase 15 puts the `Stepper` there with the switch.

## Phase 15 — the switch (built 2026-11-30; the old code's deletion waits on the sign-off, F12a)

**Done — the world on the new runtime** (`?anim=old`: plan 58's, as it was; read once from the address,
`chars/anim/switch.ts`):
- **Loading** (`locomotion.ts` `loadHero`): with the switch on, the new runtime comes in its own lazy chunks beside
  plan 58's — the people's body (`anim/world137.ts`), the pack (`loadMocap`), the acts, the night and a car seat
  from captures, laid over plan 58's modules by the same names (`sit2`, `hold2`, `phone2`, `busy2`, `together2`,
  `emote2`, `car3`; `torch2`, `hit2`, `crawl2`, `kneel2`, `bonnet2`, `shade2` — what they don't have, today's). A pack
  that won't load leaves plan 58's moves standing in. Every budget passes (the page 493.5 of 526 KB).
- **A person** (`anim/world137.ts` `World137`): their own movement set from their avatar (gender, build, gait as the
  persona) and their face's age; the graph; each foot pinned where it lands; the ground under them (near); the legs
  solved to the clip's feet on their own body (within `RATE.legs`); the face; the steps the clips put down. The
  swim's state (plan 66's code) turned into the graph's water moves one at a time (`Water137`).
- **Motion3** steps it on her feet (and sitting down or getting up), uses it for the standing and the moving, and
  hands it to Locomotion as its base: Locomotion's overlays — the torch, a reload, the fear's hunch, a sound turned to,
  the aim, a blow — moved unchanged into `upper()` / `struck()` (plan 58's own path calls them in the same order;
  its 191 tests pass), and `over137()` lays them and the gaze over the graph's body. Weapons untouched: the aim's legs
  are the body's, as they were. The face's shapes go to `PersonModel.setExpression`; the eyes are the gaze's when it
  has something to look at, else the face's darts.
- **person3d** gives it what the world knows: the speed and turn, crouched, the air (height, rise, a jump's push),
  verbs and Flowmotion, the swim and wading, the moods (hurt, cold, tired), where she is, the ground ray; the steps
  from the clips; the water's moves the graph's (plan 66's swim body skipped). **Rates by distance** (phase 14): seen,
  each person stepped at their distance's rate, staggered by seed.
- **Forks asked again for the world (2026-11-30)**, after the production build's specs: any root motion for my body
  broke specs the old runtime passes — full (starts ~1.4 s to speed): the office wall run, the hop onto a desk, the
  slide, the desk focus; stops, pivots and turns only: the desk focus and the hop (the stop carried her past the
  spot) — and the captured speeds (walk 1.3, run 3.6) left the vault off the run behind. With the capsule leading and
  plan 56's speeds the new runtime fails exactly the old runtime's three (a high five, the town's walls Flowmotion,
  the first jump test). **Decided: the capsule leads; today's speeds** (walk 1.5, run 5, sprint 8.2 — the graph
  stretches its strides past its fastest loop). The graph still starts, turns and pivots from what the stick asks
  (`walker.want137` → `PersonIn.want`); F3c's root motion (through the Jolt mover, its turn mine) and F4c's speeds
  stay in, opt-in per browser: localStorage `yutopia:root` = "on" | "stops", `yutopia:speeds` = "captured" (the e2e
  config's `YUTOPIA_ROOT`, `YUTOPIA_SPEEDS`; `YUTOPIA_ANIM=old` for plan 58's).
- **Bikes**: the rider's sat life (`riderLife`) in the world (cars.ts).
- **Fixed** — found by the first people given a way to turn: a pivot asked in a set with none (the crouch's, some
  people's own), and a stop out of the turning start in a set with no stops (the slow walkers: CMU 104's, as their
  turning start is) read an empty list. `people.test.ts` asks all 40 of the crowd to turn round, crouched and not.

**Measured in the world** (`e2e/zz-p137-world2.mts`, the dev client, Ana at the square, 27 people drawn, twice each):
the people's updates 2.04 ms a frame on `?anim=old` → 0.46 ms on the new runtime. The whole frame is the renderer's
(21–40 ms headless either way). Everyone drawn was on the new runtime. Stills: `design/screens/anim/p137/15/`.

**e2e** (production build on :3107, `YUTOPIA_GPU=1`, the dev world exported first and imported after each run):
people-3d, move, moves-seen, jump, flowmotion, down, steps, water, actions, use-things, phone, emote-wheel, car,
lock-on, npcs-alive, arms-feel, revolver-two, night, dark, first-person, third-person. On the new runtime (capsule,
today's speeds) the reds are the old runtime's own — actions' high five, flowmotion's town walls, jump's "Space
jumps", arms-feel (key 3 no longer the shotgun since plan 87's slots). lock-on and night's two went red only late in
the long batch (state left by the specs before them); run alone on the new runtime all three pass, as on the old.
277 unit tests pass (chars, anim, tp, car, bike, skate, input).

**Left / open:**
- **Sign-off, then the old deleted (F12a):** plan 58's keyed moves stay behind `?anim=old` until then. Still on them
  in the world either way: the ragdoll (plan 58's passive `Downed` and its keyed get-up — phase 8's active ragdoll
  is on `/dev/move?anim=137` only), the shadowed's death and lurk poses, a fall's `fellPose`, the stylized bodies'
  fallback (no life body: the old walk cycle), and Locomotion itself as the overlay layer (the gun holds, the torch,
  a reload, the gaze — weapons untouched, kept on purpose).
- The world's wall and deep-snow probes aren't given to the ground fit (`solid`, `deep`): a hand to a wall and the
  feet sinking in snow are the sandbox's only.
- The steps' sound now comes from the clips putting each foot down (no foot lock): heard per foot as before, not
  re-checked by ear.

### Phase 15 — the user's bugs (2026-11-30)

**Round 1 — moving** (a video: setting off, stopping, a diagonal body on the run):
1. *The legs left behind setting off* — the capsule at plan 56's pace (a run in 0.2 s) and the captured start (~1.4 s
   to speed): each planted foot pinned where it landed while the body pulled away — measured (`chars/anim/zz-pins.mts`,
   the world's capsule) up to **3.2 m** of pull. Now: the start played as fast as the ground goes by under her
   (`startRate`: the capsule's speed over the clip's own, 1–3.5×), and a pin holds a foot no more than 6 cm from its
   clip's going and stopping (20 cm turning on the spot or pivoting, as the warped turn needs) — past it the foot
   slides with her; standing still the pull eases away (`FootPins` `pull`, `PIN_EASE`). Set off: 6 cm at most, a
   planted foot still (median 0 cm/s).
2. *Stopped, then the stop played on the spot* — let go of the stick, she carries on through her stop as it plays:
   the stops, pivots and turns on the spot move my body by their own motion (through the Jolt mover), only after my
   own stick in the last 2 s (none after a walk somewhere by a click — that broke the desk focus and the hop specs);
   the stop played 1.15× (`STOP_RATE`). In the world from 5 m/s: 3.2 m in ~0.8 s, then still. `yutopia:root` = "on" /
   "off" still choose otherwise.
3. *Diagonal on the run* — the same pins: on an arc (plan 56's body turns up to 11 rad/s on the run) a held foot was
   dragged out to the side, the legs splayed crabwise; now held to 6 cm (4 cm at 3 rad/s). The loops' own drift off
   their facing is small (2–4° the jog and run; up to 11° a few styles: the zombie's, the crouch walk).

Checked: 222 unit tests; flowmotion, jump, move and actions on the production build fail only the old runtime's own
three; stills of the set-off and the stop in the world.

**Round 2 — refined** (measured per frame in the page: `e2e/zz-p137-back.mts`):
1. *Off the line, a frantic dash* — the start sped up to 3.5×. Plan 56's body is at a run in 0.2 s, quicker than any
   person, so at the world's pace (`GraphIn.quick`, the world's only) the start is her first push: played at most
   1.6×, handed to the run once the capsule's 1.25× its own speed past 0.15 s, the loops at the capsule's own speed at
   once (eased up from the start's they walked their legs at a run). Setting off accelerates as the old runtime's (1 →
   3.9 → 5 m/s in 0.3 s), a planted foot still.
2. *The stop still slow* — at the world's pace played 2.2× (`STOP_RATE`), half its own way carried (`STOP_CARRY`),
   done once its body's at rest (under 0.4 m/s, a quarter second in). From a run: 4.5 m/s to standing in 0.65 s over
   1.5 m (it was over a second, 3.2 m). The walker now shows a body its clip moved where the clip put it — the fixed
   steps' in-between showed a changing share of the move, a judder.
3. *S while running: the turn back held the stick* — the pivot was led by its clip (root motion) for its whole length.
   Now the capsule's (the root motion is the stops' and the turns on the spot's), played 1.5×, left for the run once
   she faces the way asked. Going back after 200 ms, as the old runtime.

The rates and early hand-overs are the world's pace only: the graph's tests (root motion leading) see the captures as
they were. 222 unit tests; flowmotion, jump, move and actions on the production build fail only the old runtime's
three.

**Round 3:**
1. *The stop now too quick* (round 2's 2.2× played her legs frantic) — back to round 1's pace (1.15×, the steps at
   her own cadence, its whole way), its way eased down to nothing over `STOP_LEN` 0.75 s, then she stands: about two
   steps after letting go, not three. From a run: 1.5 m in 0.6 s, slowing all the way.
2. *Standing, S turned her round slowly* — a way past what a start turns played a captured turn on the spot first, led
   by its own motion (the stick waiting). At the world's pace, pushed from standing (or a fidget, or a turn playing)
   she sets straight off — plan 56's body faces the way asked in a moment — and the turn on the spot isn't my body's
   root motion any more (only the stop is). Turned round in 150–250 ms, going after 100 ms (the old runtime 150 / 100).

**Round 4** (and the sweep while the user was away — every emote, crouched, a jump, the sprint, from in front: no
errors, nothing broken; crouch only looked stuck where the probe's click swallowed the C):
- *The wave and fire* — the wave's 2.1 s capture played round in a 3.2 s emote: the hand dropped half way and came up
  again, the head drooped aside. Both held now (`HELD_EMOTE`): the capture up to its arm raised, then its waving (the
  cheer's pump) back and forth while the emote lasts, the head today's. Fire is the captured cheer — both arms up,
  a victory pump — where the old raised one fist.
- *Landing on the move, the feet still while she slid on* — a small jump landed into its own landing for 0.3 s past
  touchdown, the capsule running on over its planted feet. At the world's pace, landing faster than 1.2 m/s she's in
  the run at touchdown; and every landing dips — the hips `LAND_DIP` 7 cm + 5 cm a metre fallen, the knees bending
  under, the chest thrown forward — over the landing and over the run it lands into.
- *The double jump the same jump* — the core sends the air jump (and a wall's kick-off) as the jump kind "flip"; the
  world never told the graph. Now it's the flow flip (phase 6's: the standing jump's tuck turned a whole somersault
  forward), turned over by 80% of its flight.
Checked: 222 unit tests; the jumps in the world (air → land → idle; air → flip → idle; air → move).

**Round 5 — jumps** (measured per frame in the page, `e2e/zz-p137-land.mts`):
1. *A landing that reads as one* — at touchdown (the core's `landed` event) her speed along the ground drops to 45%
   (less the harder she came down: 25% at the hardest) and is held back, rising to full over 0.35 s (`walker.ts`
   `LAND_KEEP`, `LAND_BACK`; the new runtime only); the run's loops follow the capsule's speed closer at the world's
   pace (τ 0.1 s, was 0.25) so the feet keep up. From a run: 5 → 2.2 m/s at touchdown, 2 for a tenth, 4.6 by 0.3 s.
2. *Half a second before she landed* — the person was in the air while the jump's own timeline lasted (its landing
   stage after the touchdown). The graph's `air.up` is now the body's own — its feet over what's under them — and
   lands the frame they touch (0–23 ms after the walker's Jolt body).
3. *The double jump only turned over, arms still* — no free capture of a front somersault in the sets used (CMU:
   backflips, side flips, front hand flips; Bandai Namco non-commercial; SFU/NUS research only). **Fork asked
   2026-11-30: Mixamo's "Front Flip"**, downloaded by the user (F1's option b, for this clip), retargeted as the CMU
   clips and credited.
   **Built:** the user's download (`~/Downloads/Mixamo/Front Flip.fbx`, 60 fps, without skin) copied to the sources
   (`yutopia-art-src/mocap/mixamo/front-flip.fbx`), FBX → BVH by `tools/art/anim/fbx2bvh.py` (headless Blender);
   `retarget.py` MAPS["mixamo"] (its `mixamorig:` bones, the chest its Spine2); `clips.py` `flipfront` (cut 0.5–1.68 s:
   its run-up's wrist flipped; `lying` so its pelvis is levelled off its upright frames only — the heading's from the
   thigh line, which a front flip turns about, so it holds). `flow.ts` `flipFront`: the flight from its take-off to
   just before its touchdown over the jump's flight, its whole body as captured, its rise taken out by a parabola
   through take-off, top and touchdown (what's left is the body's own — the hips 40 cm under the turn's centre upside
   down). Credited (`sources.json` `mocapmixamo` → credits.json). The flip's test at the world's flight (0.8 s);
   the clip held to a jump's limits, its rise exempt (never worn). 225 unit tests; in the world air → flip → idle.

**Round 6 — the user's Mixamo moves** (downloaded by the user into `~/Downloads/Mixamo`, copied to the sources and
converted by `fbx2bvh.py`; credited as one entry naming all four):
- *The sprint* (Shift held) — Mixamo's "Sprint", one 0.55 s cycle: tiled three times (`tile_bvh.py`, the root carried
  on by the cycle's travel) so the loop builder has two strikes a cycle apart (`cycle` 0.4: a sprint's is 0.53 s).
  Mixamo's rest head stands ahead of its hips — "up" off it tilted the ground over the tiled 8.6 m and lost the
  footfalls: its "up" is now Y (its files are Y up). 6.67 m/s, a 3.56 m cycle. The fastest loop in every set
  (SET_104 and people's), so the sprint's stretched from it — to 8.2 m/s by its stride more than its cadence
  (`SPRINT_RATE_CAUGHT` 1.08: quickened 1.23× its knees swung too fast).
- *The slide* (C on the run) — Mixamo's "Running Slide" (cut from 0.12 s, its run-in's toe flick), its feet not held
  (they slide: `afloat`), played over the slide's own time in `flow.ts`: down 0.6 m, along on the hip, up running.
- *Q's dodge* — Mixamo's "Sprinting Forward Roll" (the landing's roll stays 127_23's); its pelvis levelled off its
  upright frames. **The roll retimed** (KH_FEEL): 0.8 s at 5.5 m/s easing off (~4 m), was 0.35 s at 8.5 — the clip
  played from its dive to it up and running over it; `VERB_LEN.roll` 0.8 so others see it as long; i-frames
  0.1–0.4 s (the server's own 0–350 ms dodge window unchanged).
- *Found on the way*: crouching on the sprint threw (`groupFor` read a group past the crouch set's one — the sprint
  made a third); clamped, and a test.
- *Tests to the captures' own speeds* (stated in them): Mixamo's four are stylised and quicker than CMU's and
  100STYLE's — every joint held to a tumble's limits in the clip check; the sprint's swing knee snaps straight at ~38
  rad/s and its hips bounce 1.7 cm a frame (graph tests); the slide's hips drop fast in its first frames; **open**:
  the sprint rolls over its toe joint ~5 cm off our sole's ball (4.3–5.6 cm of slide without pins; the world's pins
  hold a foot down within 6 cm) — a ball point calibrated per source would fix it.

**Round 7:**
1. *W ran in the sprint* — Mixamo's sprint was the fastest of the gaits, so W's run at 5 m/s switched into it. Now a set's
   `sprint` is a loop of its own past the run's, reached only while she sprints (Shift held: `GraphIn.sprint`, the
   gait in `Player.mv`); W's run is CMU 104's run, stretched as before. In and out of it over 0.6 s (`SPRINT_SWITCH`:
   its hips ride 2 cm lower than the run's). The no-slide test back to 3 cm at every speed (the run's own again); a
   test of W's run, Shift's sprint and back.
2. *The slide still strange* — two faults. Its feet were marked down (pins held them, the ground fit set the soles
   flat, folding the lead leg under the low hips): now free. And the retarget turned it: the root's heading comes
   from the thigh line, and down on a hip and leant back the pelvis is rolled and tipped at once — the line's level
   part swung ~70° off her side, so the slide's lean back played as a lean forward and sideways, hunched over folded
   knees. Measured on Mixamo's own FBX in Blender (pelvis up at the deepest: 0.57 back, 0.65 to the side) — now
   `held_yaw` (clips.py/retarget.py: the heading held along the take's travel) and `lying` (levelled off its upright
   frames): ours 0.65 back, 0.60 to the side. Past its 0.2 s blend in, the graph plays it joint for joint as the clip.
3. *The roll a little strange* — its shape is Mixamo's own (pelvis checked against the FBX frame for frame), but it
   was played 1.4× fast: 1.1 s of capture squeezed into the 0.8 s verb, the body carried ~4 m where the capture goes
   5.8 m — a hurried tumble with the ground sliding under it. KH_FEEL roll now 1.1 s at 5.3 (rollSpeed's 1.3…0.6 burst
   = 6.9 → 3.2 m/s, the capture's 6.3 → 3.9; 5.5 m), i-frames 0.15–0.8 s through the tumble; VERB_LEN.roll 1.1.
The bench: the four Mixamo clips raw ("mocap … (Mixamo)") and a graph script "run, sprint, slide, roll (Mixamo)" at the
world's pace (scripts can now give a verb, Shift and `quick`).

**Round 8 (video):**
1. *Shift's sprint "the neck far forward"* — Mixamo's Sprint itself is hunched: measured on its FBX (Blender, mean over the
   take, from vertical toward the way it runs) the trunk 33°, the chest 40°, the neck 50°, the head 20°. A sprinter's
   trunk is 15–20° with the head over it. The graph straightens it by its weight in the loops (`SPRINT_UPRIGHT`: spine
   −0.12, chest −0.14, neck −0.35, head +0.26 rad — trunk back 15°, neck 20°, the head level), and no longer lays the
   stretched run's `SPRINT_LEAN` over a captured sprint (it hunched it 9° more).
2. *Q's roll "slow, and its back never on the ground"* — the jump code that takes a capture's own rise out of a flight
   (the core carries the body) ran on every verb: a roll's feet are off the floor all through its tumble, so its dip
   to the floor became a straight ramp — upside down with her trunk 0.4–0.6 m up. Now only the vault's. On the bench
   (e2e/zz-p137-rolllow.mts, each trunk joint's height through it): shoulder, chest 0.09 m, spine 0.18, hips 0.14 —
   along the floor as Mixamo's does. Quicker: KH_FEEL roll 0.9 s over 6.8 (the capture's 5.8 m, 1.22× its time: the
   ground with it, nothing sliding), i-frames 0.12–0.65 s; VERB_LEN.roll 0.9.
3. *Shift's sprint still strange: "the backside sinks, the shoulders low"* — Mixamo's sprint is run on bent knees: our
   hips at 0.76 of a stand through it (the run's 0.95), bobbing 17 cm a stride (a sprinter's 5–8). Not the retarget
   (checked: its ankle 21 cm over the toe joint is its rig's own, its legs bent as much as ours). The graph's
   `sprintTall`, by the sprint's weight in the loops: the hips raised 0.13 m toward a sprinter's and the bob halved
   about its middle, never past the reach of a foot down under or ahead of the hip — the least room over the last
   stride, eased (frame by frame, the hips sprang up between steps: a 35 cm bob); a foot pushing off ≥ 0.42 m behind
   isn't a limit (its leg straight, the foot leaving). Now 0.88 of a stand, a 9 cm bob — the legs solved straighter
   to the same feet, the shoulders up with them.

**Round 9 (video — "the arm going back strange, the char necky"):** measured against the run's (whose arms and head
read right), graph output at 8.2 m/s vs at 5:
- *Necky* — round 8's neck −20°/head +15° left the neck leant ahead of the chest and the chin 23° up on the run's (head
  pitch −6° vs 17°). Now the neck sits back of the chest as the run's does (−0.45 rad) and the head is brought down to
  the run's (+0.75 rad over Mixamo's look up): head 18° (run 17°), the neck −25° off the chest (run −27°).
- *The arm going back* — not a flare (its abduction is the run's), its elbow: bent 110–120° all the way back, the
  forearm level and the hand up by the waist as the elbow went behind (the run's opens to ~70°, the hand by the hip).
  `sprintArms`: the elbow's bend scaled down by how far behind the arm's gone (0.7 rad per rad, no less than 66°) — now
  71–87° at the back; its throw ahead (76°, the run's 13°) eased past 50° by half — 64°.

**Round 10 — "she stops but the animation keeps stepping":** measured in node with the world's pins (each sole's ball and
heel in the scene): the stop's way was eased to nothing over STOP_LEN 0.75 s while its steps went on, then cut to
standing — the body still at 0.65 s, the feet moving till 1.1; and the idle's stance blended in under held feet slid
them 15–28 cm. Now:
- the stop carries the body with its own root to its end (no ease), and stands once both feet have been down
  `STOP_PLANTED` 0.12 s after its steps and one would lift again (the capture's shuffle), or its root is at rest
  (`STOP_REST` 0.08 m/s): from a walk 2 steps (1.37 s, 1.4 m), from a run 4 braking steps and a settle over planted
  feet (1.5 s, 3 m);
- standing (World137 pull 0.5 in idle/fidget) the feet stay as they came down — place and turn (`turnFoot`: the
  ankle turned back to the pin's heading); a foot over 18 cm from the idle's stance takes one settling step (0.32 s,
  lifted 6 cm, once per stand, after 0.25 s still); under 4 cm eases in; between, she stands as she landed;
- off again, a held foot goes back to the walk's 6 cm pull at most 1.2 m/s (cut at once, it jumped).
Balls 0.9 cm of drift after standing (were 15–28 cm); heels only as they come down off the ball.

**Round 11 — "running on W she wiggles her hips":** measured at 5 m/s (graph output, her space): CMU 104's pelvis rolled
over 23° a stride, its middle 11° to one side (a runner's ±5°), the trunk leant 4° and the head 6° to one side; its
side-to-side (3.4 cm) and turn (±11°) are a runner's. `levelRolls`, eased in and out with moving (0.2 s — switched at
once every start and stop popped): the pelvis, the trunk (at the spine) and the head (at the neck) each rolled about her
way ahead toward level — its running middle (0.8 s) taken out, 40 / 60 / 30 % of its swing about it kept — the legs
keeping their own turn under the pelvis (only the hip joints move; rolled with it, a planted ball slid 3 cm). Laid after
the sprint's own posture. Now at 5 m/s pelvis ±5°, trunk ±3°, head ±1°; the walk and jog alike; the sprint's trunk
±10° (was a 33° range), head ±2°.

**Round 12 — "stopping from a run takes 5 steps — make it 2":** CMU 104's run stop is a gentle brake (5 footfalls,
3.1 m from 5 m/s); entered two steps from its plant with her speed carried, the feet skid ~80 cm — it has no stop that
hard. So:
- Mixamo "Run To Stop" (the user's download; `stoprunmx`, `root_sigma` 0.06 — over 0.25 s its braking root blurred to
  half its speed): from ~2.8 m/s its left plants 0.18 s in and brakes her to a stand by 0.6, the right closing. The run
  stop at the world's pace below 6.5 m/s (`STOP_HARD_MAX`); its trunk's 30° braking bend past standing kept to 40%
  (`braceStop`: a runner braces upright), the head nearly as it was.
- stops entered at that foot's strike with N−1 to come before the plant (`plantAt`: both down 0.2 s — a run's braking
  has both down 0.13 s between strides), of the take and its mirror the one landing exactly N: Mixamo's 2, CMU's 3
  (`STOP_STEPS`); what's carried over the clip's speed fades over 0.1 s on these (`STOP_CARRY_SHORT`). A walk's stop
  stays as round 10 left it.
Measured (node, world pins): walk 3 footfalls 1.3 m (as was); jog 2, 1.2 m, 4 cm skid; W run **2, 0.83 m, stands at
0.51 s, 9 cm**; sprint (CMU, cut to 3) 1.7 m, 31 cm. Credited (sources.json mocapmixamo).
- then (user: Mixamo's stop "stops at once — one more step first"): let go of a run headed for the hard stop, the loop
  takes its own next step slowing with her (`stepFirst`), and the stop comes on the one after — chosen by the speed let
  go at (read after the step, she'd slowed to a walk's). First tried in the move state: there the capsule isn't led —
  the walker stopped it at once and the loop crept a second to its strike ("he just stops, a second, then Mixamo's").
  Now the step is the stop state's (braking at the loop's stride, STEP_BRAKE 4 m/s², the body carried by it, as a
  stop's root is). From 5 m/s the body 4.8 → 4.6 → 4.8 through the step, then braked to a stand at 0.66 s, 1.48 m,
  5 cm of skid.

**Round 13 — Shift's sprint on Mixamo's "Fast Run"** (the user's download): measured on the FBX, the trunk 24° over to
Sprint's 33°, the hips 0.92 of a stand to 0.86. One 0.52 s cycle (31 frames — `cycle` is the cutter's least cycle:
0.52 refused it, 0.5), tiled ×5 (×3 left no strike with room to fade into before it); kept as `sprintmx` (its id in
graph/people/tests), 5.41 m/s captured, 2.79 m a cycle. Its arms (elbow 65–70° back) and bob (4 cm) need nothing; the
sprint's trunk eased back 10° (was 15, for Sprint's hunch) and the head brought to the run's (16°, +0.62). Graph at
8.2 m/s: chest 22° (the run's 8), head 16 (16), hips 0.89, bob 3 cm. Credits: "Fast Run" for "Sprint".
- then (user): sprinting, the hands closed — `SPRINT_FISTS` (rig HANDS.fist) by the sprint's weight in the loops, in the
  pose the next hand-over blends from. Whatever she holds closes the fingers on itself after (the view tells the model
  what each hand holds: drinks, the phone, guns, the torch), so empty hands only; the W run's stay as captured.

**Round 15 — a player's smart idle on Mixamo's idles** (the user's mixamo/idle/: Idle, Neutral, Offensive, Sad,
Warrior; forks asked one by one 11-30: players only — the cast keep their own ways of standing —; Sad when tired or
hurt; the warm-ups both after action and in a long wait). As they come out: Idle a relaxed stand (the base, sided by
seed); Neutral softer knees, a slow weight shift; Offensive a knee raised high and set down, a foot dragged; Sad head
down, a toe scuffing the floor; Warrior the arms swung out wide — a warm-up. Built still loops (Sad least 1.5 s); Sad
and Offensive `afloat` (no foot held: the world's pins planted the scuff and the knee). `Traits.player` (the view: not
an `npc:` avatar) → personSet's `mxidle` stand, no 100STYLE variations, `MoveSet.smart`. The graph's `smartIdle`:
- out of action (`GraphIn.action`: struck < 3 s, or aiming; or sprinting 3 s lately) and stood 0.6 s, once the action's
  over: a warm-up (alternating), once per stand;
- tired or hurt ≥ 0.5: the sad one, soon (1.5 s), again every 6–12 s, twice round;
- still ≥ 30 s: the warm-ups (never two running), every 12–20 s; else the weight shift held 4–6 s every 8–15 s;
- cut short by action; the moods' stands eased out (0.3 s) while one plays.
Test (people.test.ts) over 75 s: shifts only before 30 s, a warm-up bored, one 0.6 s after a sprint, sad when tired.
Bench "graph: a player standing — Mixamo's smart idle". Credited.
Double-checked (user): a review and the real game (e2e/zz-p137-idle.mts — Ana at spawn, stood, sprinted, stopped):
- the warm-ups swung the arms through a gun, a drink, the phone, the torch — `GraphIn.hands` (the view: gun, held,
  phone, busy, torch, flare): none while the hands are full (cut short if something comes into them); the weight
  shift and the sad one still. Test: 75 s hands full, no warm-up.
- in the world after a sprint the shift came instead of the shake-off — its timer ran out while she stood before and
  fired the moment she stopped: a shake-off due waits its turn (nothing else meanwhile), and no variation in her first
  3 s stood (`SMART_SETTLE`). In the world now: stop, stood, the warrior 0.5 s later.
- seen, not this round's: sprinting into something (spawn's path, x 12) she ran on the spot at 8.2 m/s for 2.6 s, the
  capsule still — person3d never sent `GraphIn.blocked`. Fixed (user: "Fix"): the view times `stuck` — my stick asking
  > 0.5 m/s, the body < 0.3 m/s — and past 0.25 s (on the ground, no verb/flow/swim) sends `blocked`; at the world's
  pace the move and the start then go straight to standing (`BLOCKED_HALF` 0.2 s) — a stop's steps carried her into it
  —, and she stays stood while still pushed. In the world: hit a wall, stood 0.3 s later, W still held. Test.

**Round 15 — "the shirt's hem shakes" (video, standing):** measured in the world (e2e/zz-p137-hem.mts — the live
cloth's displacement, simulated less skinned, per point frame to frame): not the step (fixed 1/60 the same), not the
body (the skin's jerk 0.08 mm/frame², smoother than the old stand's 0.13), the cloth itself — 3× the old stand's at the
hem, its worst points the flanks (±17–19 cm, mid-torso and by the hem) at 40–50 mm/frame² against a median of 0.9:
Mixamo's stands hang the arms tight to the flanks (its body slimmer than ours) and the cloth's arm capsules sat inside
the shirt's sides. Thinner limb capsules, more damping, more iterations (worse: 5.7) didn't settle it. A player's
Mixamo stand and fidgets now carry each arm out 0.11 rad (`ARMS_OUT`, eased with the state): the flanks gone from the
worst, the median 0.13–0.25 mm. Left: the straps' tops by the armpits quiver ~24 mm/frame² at their worst. Seen: the
cast's old "arms by the side" stand shakes its flanks harder still (127 mm/frame²) — not a player's.
- then (user: fix the cast's flanks and the straps too) — in the cloth, for everyone (cloth-live.ts), measured per point
  in the world: not the capsules' kinematic speed (placed outright, the same). A sandwich: (1) an arm hung against the
  body put its capsule within the cloth's width of the torso's and the thighs' — the side and the hem between pushed
  out by one and in by the other each iteration. An arm's capsule nearer the body's than `ARM_ROOM` 6 cm (surface to
  surface; back past 7 cm) is now out of the system, parked 500 m down (put there, not moved: its speed flung the
  cloth). Moved out instead it needed 6–8 cm and would bulge sleeves; parked, the drawn cloth never goes in along its
  normal anyway. (2) the straps: the chest's slabs, as deep as its middle, stood out of the body toward the armpits
  with a strap at rest inside — each slab's radius now no deeper than the garment at rest (`SLAB_CLEAR` 3 mm, never
  under half): chest slabs 10.8→8.0, 8.7→4.6 cm, the rest unchanged. Worst point now: the player's stand 1.6
  mm/frame² (were 24 at the straps, 50 at the flanks), the cast's arms-by-side 8.6 (were 127). The player's `ARMS_OUT`
  kept (looks right on our broader bodies).

**Round 16 — the crouch on Mixamo's** (the user's mixamo/crouch/: Crouching Idle, Crouched Walking, Crouching, Crouch To
Stand), for everyone (SET_CROUCH, SET_104.crouch): `mxcrouch-idle` (a deep squat on the balls of the feet, hips 0.51 of a
stand; still loop 2 s), `mxcrouch-walk` (a hunched sneak, hips ~0.85, 1.32 m/s; one 1.03 s cycle tiled ×5, cycle 0.9),
`mxcrouch-down` (Crouching cut 0.9–2.7: stood, down), `mxcrouch-up` (Crouch To Stand 0.25–2.0). No start of its own:
she sets off into the walk and brakes in step (starts/stops []). The walk stands far higher than the squat — setting off
and stopping crouched she rises and drops. Braked to a stand crouched over 0.35 s (`CROUCH_STOP_HALF`). Found doing it:
round 11's `levelRolls` and round 15's `ARMS_OUT` were laid on before what the next hand-over blends from — through a
blend, twice (crouched walk to stand, the spine 0.13 rad in a frame): both now after it, with the springs. Tests:
the crouch sequence (no start), setting off crouched straight into the walk (the old "start turned toward it" — no
start, and in the world the capsule turns her), Mixamo's down held to a landing's hips. Credited. The old 100STYLE
crouch clips stay in the pack, unused.

**Round 17 — the crouch's neck, leg and height** (the user's video: "a long neck in every crouch", "pressing C the left
leg turns back", "walking crouched stands her up — walk as low as she squats").
- Neck: Mixamo's crouches hunch the chest flat (its top 80–96° over) with the neck run out level and the head 26° down;
  phase 5's head lift (neck −0.22, head −0.28 — 100STYLE's subject watched its feet) raised the head level on the end
  of it: a turtle's neck. Now `CROUCH_HEAD`: chest −0.2, neck −0.5, head +0.39 — measured on the bench, the neck's
  line 80–84° → 52–58° off upright, the look 8–11° below ahead. None through the up (`mxcrouch-up` carries its own
  head; kept on it she looked at the ceiling rising).
- The leg: Mixamo's Crouching steps back into a kneel and from 1.9 s slides its left leg out a metre to the side; cut
  before that, the kneeling leg folded backward blending into the squat; Crouch To Stand backwards swung a leg as
  wide. No clip down (`crouch.down: ""`): the stand blends straight into the squat over `CROUCH_HALF`, GTA's way —
  feet planted. `mxcrouch-down` dropped from the pack, the bench, the credits ("Crouching").
- The height: `crouchDrop()` lowers the crouched set's walk in the loops' own sample (`sampleBlend`, so a hand-over's
  offset sees it — lowered after, setting off dipped the hips to 0.22) by the walk's mean hips less the squat's:
  hips 0.41–0.48 walking against 0.45 squatting, the feet where the walk puts them and the knees bent deeper. Test:
  the sneak's hips within 6 cm of the squat's.
- Also: `life-budget` person 3.2 → 3.3 MB (the man's body 3.21 MB since plan 137's rig, 11-30).

**Round 18 — the man's shoulders** (the user's still: "the body wants more shoulder"). Measured on his rest body: the
top line falls 31–38° from the neck to the shoulder (a man's ~20°), the acromion 10–12 cm out from the neck's side,
and no deltoid cap; the width itself was ordinary (51.6 cm, 2.6 heads). In `build_bs.py` after the pose onto
MakeHuman's rest: each arm carried out `SHOULDER_WIDEN` 2.5 cm and up `SHOULDER_LIFT` 1.2 cm — the arm whole by its
heat weights, the trunk's top stretched to it from nothing at the neck's side (6.5 cm out) to all of it at the shoulder
joint, from 16 cm under the joint to 6 cm over — and the deltoid's cap pushed out from the upper arm's line by up to
`DELTOID` 8 mm, the arm's own skin on its outer side only (round the front of the pit it swelled the chest's edge).
The arm's joints go with it, so the cage, the rig and everything worn follow. Now 58.1 cm (3 heads), the line from
the neck flatter. The man only (the woman's 0). Rebuilt with everything on him: the 111 carried garments, the long
hair's strands, every groom, shoes, hats, extras and the 40 sewn garments (`sew.py`, one by one), packed; the person
file's wear table checked against the old one (89 of 89). Found doing it: `extras.py`'s fanny pack called a
`ring_cast` that no longer existed (now `ring_round`), so `all` stopped there; the tank's armhole fold 0.008 → 0.014
(on the broader shoulder its inner edge left a slit at the armhole's front, the skin through it). `sew.py` takes
`SEW_SPEC` (JSON spec overrides) and `SEW_TUCK`/`SEW_TUCK_RINGS` for trials.
