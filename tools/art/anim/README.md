# tools/art/anim — plan 137: captured motion onto the game's rig

Real motion capture (F1a: CMU's database and 100STYLE) retargeted onto our people and packed for the client
(`apps/client/public/life/anim/mocap.json`, played by `apps/client/src/world/chars/anim/mocap.ts`). GTA V is the
reference for how it should look; nothing of its is used.

```sh
# the sources, once (../yutopia-art-src/mocap, not committed)
#   100STYLE: zenodo.org record 8127870, 100STYLE.zip (CC BY 4.0, 1.47 GB) → mocap/100style/100STYLE/<Style>/*.bvh
#   CMU: single takes from github.com/meshula/cmu-mocap (Bruce Hahne's BVH), data/<subject>/<take>.bvh → mocap/cmu/
# the pack: every clip in clips.py (or --only some), with each one's feet report
blender -b --factory-startup -P tools/art/anim/build.py -- [--only walk-cmu39]
# the client's checks of the pack (it decodes, samples finite, loops join, a planted ball stays put)
cd apps/client && npx tsx --test src/world/chars/anim/mocap.test.ts
# whole-body filmstrips on /dev/anim (the clips are in "plan 137 · captured")
node --experimental-strip-types apps/client/e2e/zz-p137-strip.mts out.png "mocap walk (CMU 39, 1.5 m/s)" 0 1.05 0.075 "view=side&look=life&zoom=0.7"
python3 tools/credits.py   # (sources.json's kind "motion" → the Credits page)
```

- `bvh.py` — a BVH read in mathutils: joints, offsets, each frame's world turns and places.
- `target.py` — the game's rig: the new body's joints (`person-<who>-bs.glb`, the arms turned straight down as
  `life.ts` does), the rig's legs (`moves.ts` THIGH, SHIN, ANKLE, BALL), the skate's leg IK.
- `retarget.py` — the work:
  1. the source's frame → ours (its left, up, ahead), scaled by our leg over its own;
  2. each of our joints takes its source bone's world turn (the trunk and head as they are; each arm turned from
     our straight-down rest to the source's T-pose line);
  3. the root under the hips, place and heading low-passed (σ 0.25 s): root motion;
  4. the feet in our foot's shape: each foot's *flat* found from its own flat-on-the-floor frames (CMU's sits
     23–29° off its T-pose), its heading held while planted, each step's floor found per spell (CMU's floor drifts
     ~5 cm over a take), the body shifted with it; the shoe's sole heel and ball pinned where they land (SOLE 2.1 cm
     under the rig's foot: the life body stands on its shoe), eased in and out in the air, a 1.2 cm clearance and a
     glide guard so a foot only meets the floor where it lands; the hips lowered (smoothly) where a leg can't reach;
  5. a loop: the best cycle between two left strikes (poses, hips, the other foot's step phase alike), its way the
     planted foot's spot to spot, its last 0.25 s cross-faded into the frames that lead into its start;
  6. the legs solved by IK to the pins (the solved foot's turn fed back twice), the mirror made by swapping sides —
     checked and folded back into its clip's `mirror` flag at the end (`fold_mirrors.py`, pack version 2: the player
     makes `<id>-m` when it's first asked for; every clip is decoded only then too).
- `build.py` — the pack at 60 fps: quaternions (Int16), the hips' lift, each foot's ankle track (the legs are solved
  to it per body at play: `fitFeet`, `chars/anim/legs.ts`), the root, the contacts and the strikes (sync markers).
- `clips.py` — the clips: source file, frames, loop, mirror, credit.

**Traps (phase 0):** CMU's frame 0 is a T-pose (start at 1); its units are ~5.6 cm (scale from the leg); its takes
hold one or two cycles (a loop needs frames before its start to fade into); 100STYLE's walks are slow (~0.8 m/s)
and turn a lot; a pin on the rig's foot instead of the shoe's sole slid 2–4 cm on the body; 30 fps played at 120 Hz
reads as pops (60 fps + Catmull-Rom in the player).

**Traps (phase 3, moving):** CMU 143 (and likely 141) were captured at 60 fps and written at 120 — check a walk's
cadence before trusting a take's speed (`fps` in clips.py); CMU's running feet flip 2–6 rad in a frame (`unflip`);
a run's contact needs `still_v`, its pins a short `ease` (else the hips sink to reach a rising foot), `held=0` and
`air=6`; low-passes that hold their edges slow a one-shot's ends (`_gauss_trend`); a loop's root is made even and
its heading one (the surge and wobble left in the hips) and baked in its facing's frame (`way`), or its feet slide
against the game's steady capsule; a backward walk lands on the ball and leaves on the heel (the cut prefers the same
point of the right foot at both ends, else the left's spot gives the way).

**Traps (phase 4, the heel strike):** a moving walk's hips are raised (`RAISE`, 4 cm) then let down where a leg can't
reach, after a held foot's own reach (`_foot_reach`: heel up on a ball, flatter on a heel) — running clips and idles
excluded (`walking` in build.py); a foot easing off the floor pulls the hips by its hold's weight, on its ball alone at
`BALL_PULL`; `P137_NEED=1` prints each frame's reach need per leg. The pack's `rig.hips` is the man's rest hips: solve
on it, not a guess.
