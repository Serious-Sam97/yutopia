# Plan 165 — behind the buildings: what the town hides isn't drawn

**Status:** planned 2026-12-05, nothing built. Forks decided one by one 2026-12-05: **F1 a** (the horizon on the
CPU), **F2 a** (the glass exact), **F3 a** (hidden people not drawn, still posed), **F4 b** (what hides, by the
measure), **F5 a** (≥ 46 fps both ways on Main Street on the M1's proxy), **F6 a** (no sign-offs: stills at the end).

Plan 164 ended on a count: standing on Main Street, **more than half of the frame's draws put no pixel on screen** —
they're behind the buildings. The game leaves out what's outside the camera's view, what's past the view distance and,
from inside a floor, what its walls hide (`tp/below-cull.ts`). **Outdoors nothing leaves out what a building hides.**
This plan does: the same picture, with only what can be seen sent to the GPU.

## What was measured (2026-12-05, prod build of e8e03a59 on :3110, the M1's proxy on Low)

**The bound** — `TRY=occluded` in `e2e/frame-budget.mts` (added with this plan): two frames with a samples-passed
count round every one of the view's draws; what put no pixel on screen in either is then not drawn for the view
(still drawn for the shadow pass), and the same still is timed again. This is what perfect occlusion would give at
that eye; no cull on the CPU reaches all of it.

| Main Street, standing | draws | fps | main thread | of it the main pass | GPU |
|---|---|---|---|---|---|
| Facing south-west (the bench's view), as it is | 562 | 37.3–39.0 | 23.3–24.3 ms | 13.1–14.2 | 12.4 ms |
| — the hidden left out | **240** | **52.2** | **17.2** | 7.8 | 8.8 |
| Facing north-east, as it is | 342 | 42.8–44.3 | 20.5–21.0 | 10.2–10.7 | 10.2 |
| — the hidden left out | **216** | **51.1** | **17.6** | 7.7 | 9.2 |

- **322 of 562 draws hidden: 6.5 ms of the main thread and 3.6 ms of the GPU**, ~20 µs a draw on the proxy. Plan
  164's phases 9 and 10 took 80 such draws for under a millisecond; this is four times that in one rule.
- Both ways the frame lands at **~17.5 ms, 51–52 fps**: what's left is what's seen (7.8 ms), the matrices (2.9), the
  people's poses (1.4) and ~4 ms the laps don't name. **Plan 164's F5 wanted ≥ 55 on Main Street: hiding alone
  doesn't reach it.**
- A first run with a cold cache had **1,112 draws** at the same still, 12 s after arriving, and stayed there for the
  20 s of its rows (29.8 fps); with the hidden left out, 204 draws and 47.7 fps. The warm runs have 562. What the
  550 were isn't known (the same count hid them: 908 of the 1,112 put no pixel on screen) — phase 0 finds out.

**Out of town the same count** (one run, the bench's view):

| | draws | fps | main thread |
|---|---|---|---|
| The lot, as it is → the hidden left out | 446 → 234 | 51.9 → 59.6 | 17.4 → 14.7 ms |
| The lawn | 358 → 225 | 58.2 → 60 | 15.4 → 12.8 |
| The woods | 355 → 152 | 50.1 → 60.2 | 17.6 → 12.4 |

A third to a half of the draws are hidden there too, 2.6–5 ms — by the headquarters, the land's own rises or the
trees; which isn't split yet (phase 0). No town building stands there: F4.

**What is hidden** (a count by owner in the page, the south-west view: 357 of 572 draws, eye at 3.7 m):

| Whose | hidden / drawn | how far |
|---|---|---|
| The streamed land's pieces (its blocks, tree squares, road pieces) | 88 / 122 | ~420 m |
| The statics' far cells and pieces | 73 / 116 | ~460–620 m |
| The Kart Park (all of it, behind the bank) | 75 / 75 | ~440–570 m |
| The transport depot | 22 / 28 | ~290 m |
| Other buildings' insides (their storeys, stairs) | 21 / 67 | ~40 m |
| The far fleets (one instanced draw a model) and far cars | ~20 / ~21 | — |
| Parked cars near | 13 / 49 | 30–60 m |
| The builders' site, home lots, the land's far form, a group not named yet | 24 / 35 | 240 m + |
| People | 6 / 34 | ~21 m |

Nearly all of it is **far and low**: a 7 m shop front 20 m away hides everything behind it that stands under ~70 m at
400 m. The occluders are few and simple.

**The occluders** (`BUILDINGS`, shared `building-kit.ts` layouts): 57 buildings, 38 within 250 m of Main Street. Each
kit building's layout already has what's solid of it as **masses** — boxes on its plot with their eaves' height, in the
world's own coordinates — 39 masses for those 38 buildings. Their walls are there too: 177 walls with 637 openings
(each a span along its wall and a height).

**The catch: every one of them is walked into, and its glass is see-through** (plan 111 F1b, plan 112). A storey
above the ground has a room's box behind each window (opaque); **the ground storey shows its real inside, and through
it, out of a window on the far side, the world behind.** A building is not a solid box at eye height. F2 is about that.

## The idea

A town of boxes standing on the ground is the easy case for hiding: seen from above it's a plan, and a box hides
whatever is past it and under the line from my eye over its far top edge. No picture of the scene is needed, no
reading the GPU back, nothing a frame late.

1. **A horizon round the eye.** Each frame, for my own view's camera: the round split into ~1,024 directions; for each,
   the few masses a ray that way crosses — how far the ray leaves each (in plan) and the slope of the line from the eye
   over its far top edge. A mass counts for a direction only where it fills all of that direction's wedge. 39 masses,
   each a few directions wide: microseconds.
2. **A test for a box.** The arc of directions a thing's box spans, its nearest point in plan, its highest slope.
   **Hidden when in every direction of its arc some mass stands nearer than it and higher than its top.** The same
   shape as `BelowCull.hidesFar` (the window portal), with heights. Conservative: when it isn't sure, it draws.
3. **The glass** (F2). A direction through a mass is open, not solid, where the ray goes in by an opening and out by
   an opening of the storey I can see through — the walls' own spans say so. Everywhere else the mass is solid.
4. **Hung on the hooks that exist.** What's hidden is hidden as what's outside the view is: off for my view's render
   through `Culling.viewHid`, on again for the shadow pass (a hidden car's shadow still falls into the street) and
   after the frame. One more test beside `f.intersectsBox(b) || beyond(b) || below3.hidesFar(b)` in `cullIn`; the
   same in the parked cars' loop; new loops for the streamed land's pieces and the storeys.
5. **Only what's really there hides.** A mass counts only while its building is drawn whole: not a God mode draft, not
   one past the view distance, not one whose model hasn't arrived, not one I'm inside of, not the open kinds (the gas
   station's canopy, the shelters, a garage's decks). God mode's edits move the masses with the buildings.

What it won't catch, and stays drawn as today: what's half hidden; what a hill, the trees or a car hide; one instance
of an instanced draw (the far fleets, a tree square is all or nothing); the headquarters, the Strike Park and the
skate hall as occluders (F4).

## Forks (decided 2026-12-05: **F1 a · F2 a · F3 a · F4 b · F5 a · F6 a**)

- **F1 How it's known that a thing is hidden.**
  - (a) **The horizon on the CPU** (the idea above): exact for boxes on the ground, nothing late, nothing popping at a
    corner, no reading back. Catches what the buildings hide and nothing else.
  - (b) Occlusion queries on the GPU: each thing's box drawn with a samples count against the frame's depth, the
    answer read a frame or two later. Catches everything (hills, trees, cars) — but a thing coming out from behind a
    corner is drawn a frame or two late (a pop when you turn fast), and each test is a draw of its own on the thread
    that's short of time.
  - (c) Baked: for each 16 m square of the town, the list of what can be seen from it, made off the frame. The
    cheapest frame; every God mode edit bakes again, and what moves (cars, people) isn't in it.
- **F2 The glass: what a ground storey's windows let through.**
  - (a) **Exact**: a direction that goes in by one opening and out by another stays open; a thing seen through two
    panes is drawn. The same pixels as today; some of the gain goes where buildings are glassy on both sides (how
    much, phase 0 counts).
  - (b) Solid from afar: a building I'm more than ~25 m from counts as solid. Through two panes of a far building you
    see the land and the sky but not the car parked behind it. More of the gain, not the same picture.
  - (c) Always solid.
- **F3 People behind buildings.**
  - (a) **Not drawn, posed as today**: their pieces and their far figure off for the view (6 of 34 draws at this
    still; a crowd round a corner, all of it).
  - (b) Not drawn and not posed: their steps, IK, faces and springs wait too. More time back where many are hidden;
    springs and cloth must settle without a jump when they come out.
  - (c) People left as they are: still things only.
- **F4 What hides.**
  - (a) The town's kit buildings only (their masses).
  - (b) **By the measure**: the town's buildings first; phase 0 splits what hides at the lot, the lawn and the woods
    (the headquarters' shell, the big halls, the land's rises); each is added as a phase of its own if it's worth
    ≥ 2 ms on the proxy there, and left with its number if not.
  - (c) All of them now: the headquarters' shell, the skate hall and the Strike Park's roof as masses, and the land's
    heights as a horizon of their own.
- **F5 The number on the M1's proxy, standing on Main Street.**
  - (a) **≥ 46 fps both ways** (today 37–39 and 43–44; the bound is 51–52): what the buildings give, taken.
  - (b) Hold plan 164's ≥ 55: the plan then also takes on the matrices' 2.9 ms (9,350 objects walked a frame) and the
    ~4 ms no lap names — more phases, their gain not measured yet.
- **F6 Sign-offs.**
  - (a) **None**: every phase straight through; at the end the proof (below), stills old beside new and the bench.
  - (b) One after the first hook (the Grounds' pieces and the Kart Park), with its stills and numbers, before the rest.

## Phases (draft)

0. **The measure, kept.** `TRY=occluded` and `YAW` in the bench (done). In the page, the horizon tried in a probe
   before any of it is in the game: of the 357 hidden draws, how many the masses catch — solid, and with F2's glass —
   at Main Street both ways, a corner, the square, and from the hotel's door. The cold run's 1,112 draws found.
   **What hides at the lot, the lawn and the woods split** (F4 b): the headquarters' shell, the halls, the land's
   rises, the trees — each with the milliseconds it would give.
   The plan's numbers set from it.
1. **`tp/horizon.ts`** — no three in it but `Box3`: the directions, a mass laid into them (its wedge, where the ray
   leaves it, the slope over its far top edge; the eye above a roof; the eye inside a mass: not counted), the test of
   a box (its arc across ±π, an arc of half the round or more: not hidden), nothing allocated a frame. Unit tests for
   each of those, and one against brute force: random boxes and eyes, every "hidden" checked by rays.
2. **The glass** (F2 a): a wall's openings as spans of directions, which storey they're of; a direction open where it
   goes in and comes out by openings. Tests: two windows in line, a door ajar, a room's box behind an upper window.
3. **The occluders**: the masses of the buildings drawn (`grounds-stream.ts` beside `fillBoxes`), filled again with
   God mode's edits; the rules of the idea's point 5.
4. **The Grounds' still pieces and the Kart Park** (`cullIn`, `kartFar`): the park's own box first — hidden whole, none
   of its 75 looked at. `?occl=off` the old; `?occl=show` the hidden things' boxes drawn as lines, for the checks.
5. **The streamed land**: its blocks, tree squares, road pieces and the statics' far cells, by the bounds they have.
6. **What stands on it**: parked cars and bikes (the loop that's there), the depots, the builders' sites, home lots.
7. **Other buildings' insides**: a storey's root and its stairs by their box; my own building's and the one whose door
   I'm at, never.
8. **People** (F3 a): a person's pieces and far figure off for the view by their own bounds; posed as today.
8b. **What hides out of town** (F4 b): each of the headquarters' shell, the big halls' roofs and the land's rises that
   phase 0 found worth ≥ 2 ms on the proxy at the lot, the lawn or the woods — a phase each, its masses or its
   horizon into the same directions; the others left with their numbers.
9. **The proof**: `e2e/occlusion.mts` — a tour of eyes (Main Street four ways, corners, a doorway, a roof, the
   square, driving the street, God mode's camera up high); at each, what the cull hid drawn again with a samples
   count: **none may put a pixel on screen.** Run on the prod build; in the nightly.
10. **Checks and numbers**: the unit tests, type-check, the localized specs that touch culling (the redraw spec, the
    kart park's, God mode's), memcheck (5 cycles), the bench twice a side against the build before, stills old beside
    new at the tour's eyes, the docs.

## Checks

- **The same picture**: phase 9's count is the proof — a hidden thing that would have drawn a pixel fails it.
- Nothing allocated in the frame by the horizon or its tests (typed arrays kept).
- The horizon and its tests under 0.3 ms a frame on the M1's proxy at Main Street.
- F5 a: ≥ 46 fps standing on Main Street on the M1's proxy, both ways (the bench twice a side).
- No more memory: nothing copied, nothing built.

## Not in this plan

- Trees and cars as occluders (leaves and glass: not solid).
- The matrices and the objects walked a frame (unless F5 b).
- One instance of an instanced draw.
