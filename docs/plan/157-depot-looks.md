# Plan 157 — The depot, made to look like a real place

Asked 2026-12-03, looking at the depot's yard in the game: "Esse patio, placas, detalhes etc... estao absurdamente
feios, vamos montar um plano para melhorar a qualidade de tudo". Builds on plans 145, 151 and 156 (the depot is a God
mode kit now: everything here is laid out in the kit's frame, so every depot — the town's and God mode's — gets it).

Status: **forks decided by the user 2026-12-03: F1a–F9a as recommended, F10b (straight through, stills at the end).**
**Built 2026-12-03, all phases; uncommitted.**

## What's wrong, from the user's screenshot and the code

- **The yard is bare snow.** No paving, no edge, no gate, no way in from the street: the depot sits in a field. The
  bay lines are thin white sticks floating on the snow (`transport3d.ts` boxes 0.1 m wide), with no numbers.
- **The "dispatcher's window" doesn't exist.** The dispatcher stands against a blank corrugated wall; the hiring spot
  is a point on the snow. There's no hatch, no counter, no glass, no light.
- **The loads board is cut off** ("OOD · PARCELS · CARG"): `textTex` scales the font by the line count only, never by
  the width; a flat unlit plane with no frame, nailed to the wall.
- **Props are placeholder boxes**: roll cages of thin sticks with cubes, pallets of flat slats, a tiny unreadable sign
  board by the cages, the back-in guide a bare stick with a box, the yard light a grey cylinder.
- **The shed is generic**: plan 110's `steel-warehouse` style with one grey roll-up door and two random windows; no dock
  face (bumpers, seals, dock lights), no office, no logo, no entrance sign.
- **The dock's yellow bay** is a thin outline painted on snow in front of the door, unrelated to the yard's bays.
- **Nothing says it's a depot from the street**: no pylon sign, no fence, no gate, no name.
- **Night**: one emissive box and a sprite glow; the yard is otherwise dark.

## Forks (decided by the user 2026-12-03)

Picks: F1a Blender kit · F2a asphalt · F3a office annex · F4a dock face at grade · F5a live board · F6a all signs,
fence, gate, the way in · F7a full yard · F8a faked night light · F9a fleet livery in this plan · F10b no sign-off
(stills at the end).

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | How the props are made | **a** Blender, one `depot.glb` kit (as plan 151's cargo.glb / plan 110's bkit): real geometry, bevels, PBR → life look; the procedural ones stay as far/fallback · b better procedural three.js geometry |
| F2 | The yard's ground | **a** asphalt (the Grounds' surface) with ploughed snow banks along its edges, worn painted lines, bay numbers and hatching as one decal texture · b concrete slabs · c snow, better lines |
| F3 | The dispatcher's window | **a** an office annex on the shed's front: a glazed sliding hatch with a counter, a canopy, a lit "DESPACHO / DISPATCH" box sign; she stands inside behind the glass · b a freestanding porta-cabin by the gate · c a hatch cut in the wall |
| F4 | The shed's dock | **a** dock face at grade: 3 roll-up doors with bumpers, door seals, a dock light and a red/green signal each; the vehicles back up to them (the dock's stop unchanged) · b a raised loading dock (1.2 m platform, trucks back to it — changes walking and the back-in) · c shed unchanged |
| F5 | The loads board | **a** live: a lit LED board listing the loads waiting now (kind, where to, pay), refreshed from the board the server keeps · b static lettering, well made |
| F6 | Signs and the way in | **a** all: a lit pylon sign at the entrance (the depot's name), a gate and chain-link fence round the yard, a mouth onto the nearest street, bay number plates, "speed 10", "drivers report to dispatch" — PT/EN by the player's language · b only the pylon and the gate |
| F7 | Props | **a** a full yard: wrapped pallet loads, roll cages with mesh and parcels, dumpsters, a diesel tank with its pump, bollards, wheel stops, snow piles, a smokers' bench, a time clock, cones · b a lean set (pallets, cages, bollards) |
| F8 | Night | **a** floodlight heads emissive + a light pool decal on the asphalt (no real lights: plan 89's cost of lights) · b one real light per depot |
| F9 | The fleet's look | **a** in this plan: the livery redone as a proper wrap (texture on the van, box truck, lorry and scooters' boxes: band, logo, the depot's name) · b its own plan later |
| F10 | Sign-off | **a** a stills sheet of the kit (day and night) before it goes in the game, then the rest straight through · b straight through, stills at the end |

## Phases (to the picks)

0. **Look references + stills sheet** of the current state from 4 angles (day/night) — the "before".
1. **depot.py** (tools/art/depot) → `apps/client/public/life/depot.glb`: office annex + hatch + counter + canopy + sign
   box, loads board frame, dock door set (bumpers, seals, dock light, signal), roll cage, pallet, wrapped pallet, pallet
   stack, dumpster, diesel tank + pump, bollard, wheel stop, cone, bench, time clock, floodlight pole, pylon sign,
   gate + fence panel, bay plate, back-in guide (a proper wall-mounted distance sign). Stills kept for the end (F10b).
2. **The yard's ground**: asphalt under the kit's yard (+ its mouth to the street), ploughed banks, the decal (lines,
   numbers, hatching, worn), the dock bays' paint in the same texture.
3. **The shed**: a `depot` building style in plan 110's kit (dock face, annex wall, logo panel, gutters), the window
   hatch where the kit's window is (shared depots.ts DEPOT_WINDOW: the hiring spot unchanged).
4. **The board** (F5): canvas-drawn live list on the board's screen, sized to fit (fixes the cut-off), PT/EN.
5. **Props in the yard** laid in the kit's frame (transport3d.ts), merged per depot; far LOD stays procedural.
6. **Signs, fence, gate, the way in**; God mode's depots get theirs from the kit (the mouth to the nearest way).
7. **Night** (F8).
8. **The fleet's livery** (F9).
9. **Checks**: life-budget (tris/size for depot.glb), frame time at the depot (prod build, Medium/High), physics (the
   new solids: bollards, fence, dumpsters on Jolt as the furniture's are), every depot turned four ways, stills
   before/after.

## Progress

Built 2026-12-03, straight through (F10b):

- **Kit** (`tools/art/depot/depot.py` → `public/life/depot.glb`, 0.93 MB, 17.8k tris; `blender -b --factory-startup -P
  tools/art/depot/depot.py`): annex (hatch, sliding panes, counter, canopy on brackets, fascia sign band, door, time
  clock, AC, her desk/chair/shelves inside), board frame, dock door + big door frame (seals, bumpers, guides, head box,
  dock light, signal, wall flood), cage, pallet / load / stack, dumpster, bench, tank + pump, bollard, cone, wheel stop,
  flood pole, pylon, gate. Faces left as recesses; the client paints them.
- **Shared** (`depots.ts`): DEPOT_ANNEX / DESK / DOCKS / DOORS / GATEWAY / PROPS / FENCE / GATE / PYLON, all in the kit's
  frame. The window moved out to the hatch (local −4.15, 9.75; Transport's place 302.85, −429.25); the dispatcher stands
  at DEPOT_DESK inside. `grounds.ts`: `depotMouth(k)` (asphalt to the nearest way, ≤ 2.5 m), `depotPavedAt` →
  surface "asphalt" over each span and mouth; trees cleared round the mouth and the pylon. `shapes/grounds.ts`:
  `depotSolids` (annex, solid props, fence, gate, pylon) for both physics.
- **Client** (`tp/depot3d.ts`): the look from the GLB merged by bucket; one paving picture (lines, numbers, LORRY bay,
  hatched dock aprons, zebra walkway, arrows, "10", worn, snow dust); the mouth; fence with chain-link; snow banks;
  lit faces (DISPATCH band, pylon with the depot's name, board), plates (docks, limit, "drivers report"), poster; the
  live board (`sayOnBoard`, redrawn only on change); night: glow up, additive pools under the canopy, docks and floods.
  `transport3d.ts` uses it once the GLB is in (the old procedural yard is the fallback) and wraps the fleet: one
  livery plane a side, fitted by rays to the longest flat run of the body's side at two heights (the box truck's box,
  not its cab), sat on its outermost trim.
- **Fixes on the way:** the "DESPACHO" box on the annex's roof hid the board from anyone at the hatch, so it became the
  fascia's band; the in-yard pylon spot for a depot with no street hit the lorry's trailer, so the pylon now always
  stands outside by the way in.
- **Checks:** shared depots/grounds/footing/homes-god (golden hashes: surfaces and solids moved by the asphalt and the
  new solids; the town fixture's chunk 10,−13 by the mouth), client job-offer/transport-bed/life-* (+ a depot.glb
  budget test), world-server money/transport/transport-care/godmode: all green. Fleet bays checked against the new
  solids: clear. Turned depots (face e with a mouth, face n without) drawn right in the page. Cost at the town depot:
  31 draws, 45.5k tris (~0.6% of the frame's draws there). Not run: a prod-build frame time.

### Double-check (2026-12-03)

An independent read of the code plus live checks as Bia. Fixed:

- **The look dropped past 220 m** (the models were only asked while a depot was near, and their rev was in the sig):
  asked while any depot's built, so the look holds out to NEAR + 80 like the old one.
- **The look's sig** now has the mouth's length (a street God mode moves), and the land under the plot is checked on
  each edits version (`groundKey`, 30 samples): raised or lowered, the look is made again, as the solids are.
- **The livery** gave up never (rays every 15 frames on a side that can't fit) — now retried at 1, 2, 4… s, every
  30 s at most; one side done is refitted till both are (a van parked with its sliding door open stays plain till it's
  shut). Its materials are one a picture (they piled up a model), its planes disposed when the model goes. God mode
  depots' fleets (`GOD_FLEET_ID`) are wrapped too (only `depot-N` was).
- **A depot's dirty area** (grounds.ts sigs) covers its mouth's farthest reach and the pylon: moving one no longer
  leaves stale asphalt or cleared trees.
- **The pylon on a street**: a depot right on one (its mouth short) had it on the pavement; `depotPylon(k)` puts it past
  the west fence then (`DEPOT_PYLON.outX/outZ`), solids, look and clearing alike.
- **The hatch's counter** is solid now (bodies walked into it to the wall); you stop at it, the prompt still on.
- **The gateway**: the gate leaf 6 → 5 m (it ran past the fence's corner and into the gateway); the limit post off the
  flood's footing; the "drivers report" post inside the gateway, clear of the gate; no snow bank over the pylon's plinth
  or the gate's end. Teardown drops the looks (their board textures).
- Mouth and pylon caches are by kit (WeakMap): no key string in the surface's and trees' hot paths.

Checked fine: rotations for every face, solid sizes against depot.py, `dropDepotLook`, a GLB that fails, text fits,
the walk to the hatch (and the prompt there), the dispatcher (posed, not walked), no depot solid on a road or pavement.
Tests green again (shared 116, client 107, world-server 27; solids hash for the counter and gate).
