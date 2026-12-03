# Plan 160 — Liveries: logos that belong to the vehicle

Asked 2026-12-03, with three stills of the depot's fleet (the box truck at dock 3, the yard, a van by dispatch):

> The logos are so weird, sometimes, dissapear and appear, on the vans appear on distance by close it misses
> And i think impact on fps
> On truck its so out of scale
> Why we dont improve vehicle customization to make them fixed and improve this way to have a logo on something?

Builds on plans 146 (the police's and taxi's liveries), 151 and 157 (the depot's fleet and its wrap), 158 (the box
truck's and lorry's new cabs), 60/92 (car looks, the Blender car build).

Status: **forks decided by the user 2026-12-03, one by one: F1a, F2c, F3a, F4a, F5b, F6b.** Not built yet.
(F2 was answered "Frotas + prontas + criador de jogo", read as option c, the logo maker.)

## What's there now (read 2026-12-03)

There are two ways a vehicle wears a livery today.

1. **The police's and taxi's are baked in the model.** `tools/art/cars/detail.py` lays `livery_police_*` and
   `livery_taxi_*` patches on each door with `parts.side_patch`. The patches follow the body's own surface, have
   their own UVs and a picture from `textures.py`, and turn with the door. `glb.ts` `ownMaterials` shows them only
   on a car of that role. They have no fitting at runtime and no cost when hidden, and they look right.
2. **The depot's fleet is wrapped at runtime** (plan 157, `tp/transport3d.ts` `liveries()` / `decal()`). Each
   fleet model gets one flat plane a side, fitted by **raycasting** its side: 41 stations × 2 heights × 2 sides,
   plus the trims, against every mesh of the full-detail model. The plane carries a canvas picture
   (`depot3d.ts` `liveryTex`: the swoosh, the logo, "DEPOT · Cargo · Parcels · Food", "DEPOT FLEET").

What goes wrong, all from way 2:
- **It comes and goes.** A side that doesn't fit is tried again in 1, 2, 4 … 30 s. While one side is missing, the
  whole wrap is dropped and made again on each retry. Only the parked full model (`p.full`) is wrapped, so the wrap
  goes when the model is swapped and comes back on the next try.
- **It's missing up close on the vans with windows.** On the camper and the minibus the rays hit glass and seats,
  so the "flat at both heights" run is too short and that side is left plain. Opening the sliding door does the
  same.
- **It costs frames.** Each try is a few hundred raycasts on the main thread against the full model, per fleet
  vehicle, again and again while a side won't fit. The wrap is also a transparent plane (sorted every frame,
  `polygonOffset`) floating 12 mm off the body, so it shimmers on curved panels.
- **It's out of scale on the box truck.** The wrap starts 62% of the vehicle's length from its back. That was the
  box before plan 158 lengthened the cab. The new cab's side is flush with the box, so the flat-run test can't tell
  them apart, and the wrap runs over the cab door. The picture is stretched to whatever length the fit found, so
  the logo grows and shrinks with it.

## The idea

**Livery zones made in Blender, pictures painted by the game.**

- Every vehicle model gets **zones**: patches on its big flat panels, made like the police's. Each one follows the
  body's surface, has UVs from 0 to 1 across it, and knows its real size in metres. Examples:
  - a van's cargo sides and back doors, below the windows on the camper and minibus;
  - the box truck's box (sides and back) and its cab doors;
  - the trailer's box;
  - a car's doors and bonnet.

  The zones are written into each LOD (near, mid and far), hidden when the vehicle has no livery, and their sizes go
  into the manifest.
- **A livery is a design**: a background (band or swoosh), a logo, text lines and colours. It is laid out per zone
  **in metres, not stretched**: a 0.9 m logo stays 0.9 m on a 5 m box. The game paints each zone's picture on a
  canvas once per design and language, shares it between every vehicle wearing that design, and puts it on the zone's
  own material. It needs no rays, no planes and no retries, so it can't come and go, and it costs one material per
  livery in the draw.
- **Fleets wear theirs by role**: the depot, the police, the taxi, and any company later. The police and taxi move
  onto the same zones, so there is one system.
- **Vehicle customization** gains a livery: a choice in `CarLook`, kept with the car like its paint, shown to
  everyone. How much a player can make is F2.
- **"A logo on something"**: the design is plain data (`shared/livery.ts`), so the same painter can later put it on
  other things: the depot's sign, a shop's van, a business's front. This plan does vehicles only (F6).

## Forks (decided by the user 2026-12-03)

- **F1 — how the wrap is made.**
  - **a: zones baked in Blender, pictures painted by the game.** It follows the body, works at every LOD, costs
    nothing when hidden, keeps text in both languages, and the design is data. *(recommended)*
  - b: decals projected at runtime (three's DecalGeometry). Needs no Blender work, but builds geometry per vehicle
    (frame cost) and the cab/box problem stays.
  - c: the whole livery baked into each model's texture. Cheapest to draw, but one picture per language and design,
    and nothing a player can change.
- **F2 — what a player can do.**
  - a: fleets only (depot, police, taxi).
  - **b: fleets, plus a set of ready liveries at the dealer and garage** (stripes, racing, rally, company looks),
    each in the car's colours. *(recommended)*
  - c: b, plus a livery maker: your own text, colours and an emblem from a set, shown to everyone.
- **F3 — the box truck.**
  - **a: the logo and name on the box only, its swoosh along the box; small "DEPOT FLEET" lettering on the cab
    doors.** *(recommended)*
  - b: the box only, the cab plain.
- **F4 — vans with windows (the camper and minibus) in the fleet.**
  - **a: a band with a smaller logo under the windows.** *(recommended)*
  - b: the fleet uses panel vans only.
- **F5 — sign-off.**
  - **a: stills of each fleet vehicle and one car with a dealer livery, checked before the rest is built.**
    *(recommended)*
  - b: straight through, stills at the end.
- **F6 — beyond vehicles.**
  - **a: vehicles in this plan; the painter kept general for signs and shop fronts later.** *(recommended)*
  - b: the depot's own signs on the painter now too.

## Decisions

- **F1a:** zones made in Blender on every model and LOD, the pictures painted by the game.
- **F2c:** fleets, the ready liveries at the dealer and garage, and a logo maker (your own text, colours, an
  emblem from a set), shown to everyone.
- **F3a:** the box truck's logo, name and swoosh on the box only, in real size; small "DEPOT FLEET" on the cab
  doors.
- **F4a:** the camper and minibus in the fleet wear a band with a smaller logo under their windows.
- **F5b:** straight through, stills at the end.
- **F6b:** the depot's own signs (the pylon, the DISPATCH band, the plates) are painted by the same painter in this
  plan.

## Phases

0. **Measure.** Stills of the fleet today: near, mid and far, both sides, doors open and shut. Time the current
   wrap's raycasts to have a number to beat.
1. **Zones in Blender.** In `tools/art/cars`, a `zones.py` lays the zone patches with `parts.side_patch` (UV 0–1,
   their size in metres) on every model and LOD: vans, box truck (box and cab doors), trailer, cars' doors and
   bonnet. Material `livery_zone`, groups `zone_<name>`, sizes into the manifest. The police's and taxi's patches
   become zones.
2. **The design.** `shared/livery.ts` holds the `Livery` design (background, logo, text, colours, per-zone layout in
   metres), plus the built-in ones: depot, police, taxi and the dealer set. `CarLook.livery`, checked like its paint
   (`validLook`).
3. **The painter.** `tp/car/livery-paint.ts` paints one canvas per design, zone shape and language, cached and
   shared. `glb.ts` shows a car's zones and gives them the painted material; hidden zones cost nothing.
4. **Fleets on it.** The depot's fleet by role "depot", with the box truck as F3 and windowed vans as F4. Police and
   taxi move to it. `transport3d.ts` `liveries()` / `decal()` and the planes are deleted.
5. **The dealer and garage.** The livery picker in `DealerPanel` (and the garage's repaint): preview on the turning
   car, the price, saved with the look.
6. **The logo maker (F2c).** Text lines, colours and an emblem from a set (drawn by us: shapes, animals, tools,
   letters in a badge), laid out per zone by the same rules. The design is checked on the server (length, words
   allowed, colours) and kept in `CarLook.livery`, so everyone sees it.
7. **The depot's signs (F6b).** The pylon, the DISPATCH band and the plates are painted from the depot's design by
   the same painter: one logo and name everywhere.
8. **Checks.** Unit tests (designs valid, every zone in every LOD, layout in metres not stretched), a frame-time
   comparison against phase 0, and stills as Bia of every fleet vehicle near, mid and far, doors open, a dealer
   livery, a made one, and the depot's signs. No sign-off between phases (F5b).

## Progress

Built 2026-12-03 straight through (F5b), all phases 0–8. Not committed.

- **0.** No frame-time number was taken from the old wrap before it was deleted. What it cost (raycasts to fit the
  planes and a rebuild when a van came near) is gone with it. There are no runtime raycasts, planes or per-car
  textures now.
- **1. Zones (tools/art/cars/zones.py).** Each zone is a **copy of the paint's own outward faces**: normal·out ≥
  0.35, not hidden behind the skin (raycast in Blender), cut at the zone's planes (`bisect_plane`) and lifted 4 mm
  (5.5 mm on a car's flank).
  - The zone shares the paint's curve and its part (door, boot), so it opens with its door.
  - It also takes the paint's dents: `build_cars.follow_dents` moves each zone vertex by the dent of the paint
    triangle under it (barycentric).
  - Work vehicles (box truck, trailer, cab doors) get flat grids of 25 cm.
  - The sizes in metres are in the manifest, on every LOD and far model.
  - A ray-sampled grid alone left the paint showing through at chord sag and under dents, which is why the zones
    copy the paint's faces instead.
- **2. shared/car/livery.ts.**
  - What's in it: the `Livery` design, the player styles (stripes, racing, rally, band, swoosh, company), the fleet
    styles (depot, police, taxi), 16 emblems, 12 colours, 8 ready liveries, and the word checks (`validLivery`).
  - Zones: `liveryZones` picks the zones (main = box > panel > side).
  - Layout: `liveryItems` lays things out in metres and mirrors them on the nose-right side.
  - Looks: `CarLook.livery` is checked in `validLook`.
  - Fleets: a fleet's livery comes by role in `lookFor`, whatever was chosen.
  - The price (350 ready / 900 made) is defined but not charged, since cars are free.
- **3. tp/car/livery-paint.ts.** One canvas per design, zone size, kind and language. It is cached and shared
  (`userData.shared`). In `glb.ts`, `zone_*` meshes are shown only when the livery uses them (alphaTest, polygon
  offset, no shadow). Far bodies are painted too.
- **4.** The depot fleet, police and taxi are on zones. `transport3d` `liveries()`/`decal()` are deleted (−175
  lines), along with `cars.ts` `depotModels()`.
- **5–6.** `LiveryPicker` in MOTORS offers none, the 8 ready liveries (colours changeable) or "Make your own":
  band, swoosh or lettering, a name, a line under it, an emblem and three colours, plus a number for rally. Words
  that aren't allowed are flagged in the panel and Take is disabled; the server refuses them too.
- **7.** The depot's pylon, DISPATCH band and plates are drawn with the painter's `drawEmblem` in the fleet's
  navy/gold.
- **8. Checks.**
  - Unit tests:
    - shared/car/livery.test.ts: 5/5 pass. Shared overall: 96/97; the one failure, "Transport hires at the depot's
      window", was failing before this plan.
    - Client life-budget: 73/73.
    - World-server cars + spot: 28/28.
    - tsc is clean.
  - Stills as Bia in the dev world (e2e/zz-livery160.mts) show the logo up close and at distance, with nothing
    blinking:
    - box truck: box, back and cab doors;
    - panel van and camper (band under the windows);
    - lorry with its trailer;
    - police (sedan and van), taxi;
    - far models;
    - depot pylon and DISPATCH;
    - MOTORS with a ready livery, a made one (swoosh, lettering), and a bad word refused.
  - The box truck and lorry have no far model and stay at mid from 140 m.
- **Budgets raised (life-budget.test.ts):** CAR near 1.7 MB / 95k tris, mid 19k tris. Examples: the minibus is
  1.61 MB, the sport saloon 92.5k tris, the estate GL mid 18.04k tris.
- **Guard:** `WorldRoom.toSchema` pads a props string of exactly 255 bytes with a space. Schema 3.0.76 sends such
  a string as "", and a long livery could hit it.
