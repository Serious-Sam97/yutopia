# Plan 138 — The Armário (a Create-a-Sim at the wardrobe)

Asked 2026-12-01, after plan 137:

> Tela de Edição e customização de personagem
>
> Vamos nos inspirar totalmente em The sims 2 e 3 nisso, vamos criar um movel chamado Armario, pode ter algumas
> variantes, o char vai interagir e uma tela de customização bem the sims vai aparecer com diversos menus, zoom e
> focos nas partes, mouse livre para uso etc...
>
> Hoje podemos fazer isso em qualquer lugar usando o Change my look, mas ta horrivel de layout e vamos deixar somente
> no armario agora
> Nao use nada do Change my look

Your look is changed only at a wardrobe (the **Armário**). Using one walks you up to it, opens its doors, and hands
you a full-screen editor after The Sims 2 and 3's Create-a-Sim: its own camera that frames the part you're editing,
the mouse free, menus by part, colours and patterns as Create a Style. "Change my look" and everything it's made of
are deleted, not reused (the user: *não use nada do Change my look*).

Status: **planned 2026-12-01; forks decided 2026-12-01, asked one by one; ALL PHASES BUILT 2026-12-01 straight through
(F14b), uncommitted — the user tests it. What was built is under "Built" at the end.**
- **F1a** The Sims 3's own look: pale glassy blue, build mode's Glass family (picked outright, no mocks);
- **F2c** six wardrobes remade in Blender (oak two doors, cream with a mirror, walnut mid-century, sliding mirror
  doors, rustic armoire, modern white), doors that open, hangers and clothes inside, **plus a walk-in closet** (a
  small room kit) for big houses;
- **F3a** a Sims-style studio stage: the world fades out, its own lights;
- **F4a** the wardrobe edits everything (body, face, hair, clothes, accessories);
- **F5c** weight + firmness sliders **and height**, ±8% (man ~1.61–1.89 m, woman ~1.56–1.84 m): bones scaled, the
  rig, seats, cars, doors, aim and the Jolt capsule follow;
- **F6a** up to 5 named outfits (clothes + accessories), body/face/hair shared, a quick *Vestir…* act;
- **F7a** the Sims spin in a puff of sparkles, seen by everyone;
- **F8a** option pictures baked offline in the game's renderer, per body, as sprite sheets;
- **F9a** a new player gets the same screen on the stage after sign-up, then into town;
- **F10a** the admin NPC editor opens the new screen;
- **F11a** any reachable wardrobe, plus one by default in your room and the lobby's locker room;
- **F12a** its own CC-BY music (credited, plan 75) and sounds;
- **F13b desktop only**: phones can't change their look;
- **F14b no sign-offs**: built straight through, shown at the end.

## What there is today (2026-12-01)

### "Change my look" (all of it goes)

- **Entry points** (each sets `hud.panel = {kind:"avatar"}`): Settings → Me (`SettingsPanel.tsx:243`), the pause
  menu's face (`lamp/LampPause.tsx:150`), the top bar's face menu (`TopBar.tsx:225,259`), the self act `look`
  (`ctl/menu.ts:87,240`, `world/actions.ts:345`), and the page `/avatar` (`app/avatar/page.tsx`), where sign-up
  sends a new player (`register/page.tsx:52`).
- **The editor** `components/AvatarEditor.tsx` (648 lines) in `hud/AvatarPanel.tsx` (37): seven text tabs (body,
  face, hair, top, bottom, shoes, extras), rows of chips with a local EN/PT `NAMES` map, a 150 px turntable
  (`AvatarCanvas.tsx`, a 2D canvas fed by the offscreen `pictures()` renderer at ~30 fps), option pictures rendered
  live two a frame (`pictures().thumb`), Shuffle and Save. No camera of its own, no zoom, no focus, no undo.
- **The admin NPC editor** (`app/admin/npcs/editor.tsx:16,170`) reuses `AvatarEditor` for the cast's looks (plan 120).
- **Kept** (not part of the editor): `AvatarCanvas` (the person card), `pictures()` (portraits), `useChars`,
  `flatFigure`, the room message `"avatar"`, `GET/PUT /api/avatar`, and `avatar.spec.ts`'s second test (the
  focus resync).

### The look's data

- `AvatarLayers` (`packages/shared/src/avatar.ts:165`), **31 string fields**: body (slim/regular/broad), skin, hair,
  hairColor, beard, top/outer/bottom with colour, pattern and second colour, shoes + two colours, accessory (hats),
  eyewear, extra, gait, stance, gender, `face` (24 numbers: 22 face axes, age, firmness; `""` = from the name).
- **Options:** hair 33, beard 8, top 19, outer 8, bottom 14, shoes 11, hats 14, eyewear 8, extras 15, patterns 7;
  palettes skin 6, hair 8, cloth 12 (+ a free colour input). Every one is a Blender-made GLB per body
  (`public/life/wear-{man,woman}-bs/`, plans 131–136).
- **The body** has `slim` and `broad` as morph targets on every part, clothes included (`life-person.ts:101`), so a
  continuous build is cheap; height was never done (plan 131 `:448`).
- **Saving:** API `PUT /api/avatar` (`WorldController.php:24`, all 31 keys validated), then the room message
  `"avatar"` (`WorldRoom.ts:1141`, once per 2 s) sets `Player.avatar` (a JSON string) and everyone redraws you.
  `Avatars::DEFAULT` mirrors the shared default.

### The wardrobe that exists

- Kind `wardrobe` (`shared/fam/town.ts:36`, plan 113): 2×1, 2.02 m, three code-built looks (oak two doors, painted
  cream with a mirror, walnut mid-century; `furn/fam/town.ts:116`). **No `interact`**: nothing can be done with it.
- Placed in the farmhouse bedrooms (`furnish-layouts.ts:227,233`) and as lockers in Strike Park's armory (`:296`);
  in the shop under Storage → Cabinets and Bedroom (`shop.ts:510,735`).

### What we have to build it from

- **Acts:** `CatalogEntry.interact` → `objectActions()` (`shared/actions.ts:58`) → the menu, E on focus
  (`ctl/focus.ts:340`), the walk-up queue (`world/actions.ts` `frontOf`, `perform`).
- **A camera taking over:** the `gameCam` chain (`tp/view.ts:1698`, filled in `controller.ts:1727`) with `showMe`
  and `lens`; the selfie camera aims at your own face (`ctl/photo.ts:72`); chess (plan 70) holds you, opens a panel
  and stands you up when it closes; build mode (plan 124) has a free camera and hides the HUD.
- **The mouse:** any open panel frees the pointer (`focus.ts:92` `pointerWanted`) and gives it back after.
- **Others seeing you busy:** `Player.busy` from `"use"` (`USES`, `protocol.ts:1136`) — no new Player field needed
  (62 of 64 used).
- **No HUD-off flag** for a panel yet (only build, God, the phone camera and racing hide it).

## The Sims 2 and 3 reference

- **Where it's opened.** The Sims 2: the dresser's *Plan Outfit* / *Change Appearance*, the mirror for make-up and
  hair. The Sims 3: the dresser/wardrobe's *Plan Outfit*, the mirror's *Change Appearance*; the full Create a Sim
  only from the edit-town screen. The Sim walks up, opens the doors, rummages, and the screen cuts to CAS; back in the
  world the Sim **spins** into the new clothes in a puff of sparkles.
- **The stage.** CAS isn't the room: the Sim stands on a lit stage with a soft backdrop (The Sims 2: a bright
  room with a window; The Sims 3: a clean studio with a floor light), idling, looking around, reacting to a new
  outfit with a pose.
- **The layout (The Sims 3).** A tall panel on the left: big icon tabs down its edge — **Basics** (age, gender, skin,
  build: weight and fitness sliders), **Hair** (style, colour, brows, facial hair), **Facial Features** (head, eyes,
  brows, nose, mouth, jaw, ears — premades per region, then sliders), **Clothing**, **Personality**. Clothing has
  the **outfit categories** across its top (Everyday, Formal, Sleepwear, Athletic, Swimwear) and part tabs (Tops,
  Bottoms, Outfits, Shoes, Accessories). A grid of big pictures; the picked one opens **Create a Style** (each
  channel's colour from a palette or a wheel, a pattern from a library). The Sims 2 has the same parts as icon tabs
  in a bottom-left panel with pages of pictures.
- **The camera.** It frames the part of the tab: the face tabs zoom in to the head, shoes to the feet, clothing to
  the whole body. Zoom +/− and turn ⟲ ⟳ buttons bottom-right; drag on the Sim to turn them; the wheel zooms.
- **Everywhere:** the dice (randomize the page, or all), undo/redo, Done (✓) and Cancel, a confirm when you leave
  with changes, its own music (*Create a Sim* themes), soft click sounds.

What we take is the **layout, the camera and the feel**. None of its art, music or icons.

## The proposal (before the forks)

1. **The Armário.** The wardrobe kind gets `interact: "wardrobe"` and the act **Mudar visual / Change my look** in
   its menu (E, or the action menu). Several looks (F2), doors that open on hinges (or slide) while it's used.
2. **The act in the world.** You walk to its front (`frontOf`), face it, the doors open, you reach in (a plan-137
   clip). Others see you there, busy `"wardrobe"`, doors open. While the editor is up you stand still; nobody else
   can use that wardrobe (`props` on the object, as chess does).
3. **The Create-a-Sim screen** (full screen, HUD hidden, mouse free):
   - **Left:** the tall panel with big icon tabs — **Corpo** (gender, build, skin, age, firmness, gait, stance),
     **Rosto** (premade faces, then the 22 axes grouped as Head · Eyes · Brows · Nose · Mouth · Jaw · Ears, each
     region with its own premades), **Cabelo** (style, colour, beard), **Roupa** (top, outer, bottom, shoes; F6's
     outfits across the top), **Acessórios** (hats, glasses, extras).
   - **The grid:** big pictures of every option on your own body; hover shows the name, click wears it at once.
   - **Create a Style:** the picked garment's colours (palette + wheel + recent) and pattern + second colour.
   - **Bottom right:** zoom +/−, turn ⟲ ⟳, a reset view; **top right:** undo/redo, the dice (this page / all),
     Cancel and Done.
   - **Click on the body** to jump to that part's tab (head → Rosto/Cabelo, chest → tops, legs → bottoms, feet →
     shoes).
4. **The camera.** Its own: framed on the tab's part (body → full, face → head close-up, hair → head ¾, top →
   chest, bottom → hips to knees, shoes → feet low), eased between; LMB/RMB drag on the body turns you, wheel zooms
   within that frame's range, double-click recentres.
5. **The stage** (F3): where the editor shows you.
6. **The person on show.** An idle from plan 137's runtime with looks around, a short reaction when you change a
   piece (look down at the shoes, tug the jacket, touch the hair), a "walk" preview of the gait.
7. **Leaving.** Done saves (API, then the room message); Cancel restores. Back in the world (F7) you appear in the new
   look, the doors close, the HUD comes back, the mouse locks again.
8. **"Change my look" deleted** everywhere: the editor, its panel, the `/avatar` page, the four entry points, the
   self act, its i18n keys, its colours baseline entry and its spec; the admin NPC editor and the new player's first
   look moved onto the new screen (F9, F10).

## The forks

Each lists its options; ⭐ is the one recommended.

- **F1 — the look.**
  - a The Sims 3's own: pale glassy blue, the same family as build mode's Glass (plan 124 C).
  - b Our game's look F (plan 125): dark, grain, gold, GTA type.
  - c ⭐ Mock three (Sims 3 glass, Sims 2's brighter rounded panels, look F); you pick.
- **F2 — the wardrobes.**
  - a ⭐ Remade in Blender (like plans 110/130): six looks — oak two doors, painted cream with a mirror, walnut
    mid-century, sliding mirror doors, a rustic armoire, a modern white one — with doors on hinges/rails that open,
    hangers and clothes inside.
  - b Keep the three code-built looks, add three more in code, doors that open.
  - c a, plus a walk-in closet (a small room kit) for big houses.
- **F3 — the stage (where you're shown).**
  - a ⭐ A Sims-style studio: the world fades out, you stand on a lit stage with a soft backdrop and floor light,
    its own lights for skin and cloth; no walls in the way in small bedrooms.
  - b In the room itself: the camera turns round you in front of the wardrobe, the room behind (walls and furniture
    get in the way; the room's own light).
  - c The room blurred behind you, with the stage's lights on you.
- **F4 — what the wardrobe edits.**
  - a ⭐ Everything (body, face, hair, clothes, accessories), as the user asked.
  - b The Sims way: the wardrobe only clothes; a new mirror kind for hair and face; body changes nowhere (a
    surgeon later).
- **F5 — the body.**
  - a ⭐ Two Sims 3 sliders, **weight** (slim ↔ broad, already morphs on every part) and **firmness**, instead of
    three builds; age stays.
  - b Keep the three builds (slim/regular/broad) as now.
  - c a, plus **height** (the bones scaled; plan 131 left it out; touches the rig, cars, seats, Jolt capsule).
- **F6 — outfits.**
  - a ⭐ Several saved outfits (up to 5, named — Dia a dia, Social, Esporte…): clothes and accessories per outfit,
    body/face/hair shared; a quick act at any wardrobe *Vestir…* swaps outfit without the editor.
  - b One look, as now.
  - c The Sims' fixed categories (Everyday, Formal, Sleepwear, Athletic, Swimwear) — sleep and swim clothes don't
    exist yet: new garments through plan 134's pipeline (a plan of its own).
- **F7 — back in the world.**
  - a ⭐ The Sims spin: you turn on the spot in a puff of sparkles and come out changed (others see it).
  - b Realistic (GTA): the doors close and you step back in the new look, no effect.
- **F8 — the option pictures.**
  - a ⭐ Baked offline by a script in the game's own renderer, per body (man/woman), in neutral colours, as sprite
    sheets: the grid fills at once, no frames lost.
  - b Rendered live on your own body as today (slow to fill, costs frames, but shows your colours).
  - c a for the grid, with your colours/pattern drawn live on the hovered/picked one only.
- **F9 — a new player's first look.**
  - a ⭐ The same screen before entering the world (The Sims' "Create a Sim" before moving in), on the stage, after
    sign-up; then into town.
  - b You start from your name's random look and go find a wardrobe.
- **F10 — the admin NPC editor (plan 120)** uses `AvatarEditor`, which goes.
  - a ⭐ It opens the new screen (no wardrobe, the NPC on the stage, Save writes the cast).
  - b A small new form of its own for admins only.
- **F11 — whose wardrobes.**
  - a ⭐ Any wardrobe you can reach, plus one placed by default wherever you can stash (your own room, the lobby's
    locker room); build mode places more.
  - b Only wardrobes in rooms you own, plus public changing rooms in town.
- **F12 — music and sound.**
  - a ⭐ Its own music (CC-BY, credited through plan 75) under the editor, soft UI clicks, the camera's whoosh, the
    doors' creak, the spin's sparkle.
  - b Sounds only.
- **F13 — phones.**
  - a ⭐ Desktop first; the screen also lays out for phones (tabs along the bottom, drag turns, pinch zooms), since
    the old editor goes and phones would have no other way.
  - b Desktop only; phones can't change their look.
- **F14 — sign-offs.**
  - a ⭐ Mocks first (F1's looks + the stage + the wardrobes' stills), you pick, then built straight through, tested
    at the end.
  - b No sign-offs: built straight through.

## Phases (after the forks)

No mocks and no sign-offs (F1a picked outright, F14b): built straight through, shown at the end.

0. **Height first (F5c)**, since it touches the most: a `height` on the look (±8%), the skeleton scaled from the
   hips' root with the capsule, eye height, seats/beds/cars/bikes/skate attach points, door clearances, gun aim and
   the ragdoll following; plan 137's clips played on a scaled rig (feet planted, stride by leg length). A crowd still
   at both ends of the range, and the acts' specs near it (sit, cars get-in, guns).
1. **The wardrobes (F2c).** Six looks in Blender (`tools/art/furniture/wardrobe.py` → a GLB loaded lazily with the
   code stand-in, as plan 130's ornate pieces), doors on hinges/rails as named nodes swung by the act, hangers and
   clothes inside; the walk-in closet as a small room kit (walls, rails, shelves, a long mirror, a bench) that build
   mode places like a room. The `interact`, catalog/shop tags, default places (F11a), Jolt shapes checked, tris
   budget.
2. **The act.** `objectActions` → *Mudar visual* (+ *Vestir…* per F6); walk-up, doors open, reach-in clip; busy
   `"wardrobe"` in `USES`; one person per wardrobe (object props, server-checked); stand-still and leave on Esc.
3. **The screen's shell.** A new panel kind (not `"avatar"`), HUD hidden, mouse free, the layout grid, tabs, the dice,
   undo/redo (a history of looks), Cancel/Done with a confirm, i18n (EN/PT) for every option name (out of the old
   `NAMES`, written anew into shared i18n), keyboard (Esc, Ctrl+Z).
4. **The camera and the stage.** The stage set (F3) and its lights; the camera per tab with eased framing, drag
   turn, wheel zoom, double-click reset, click-a-part → tab (a pick on the body's bones).
5. **The pages.** Corpo (F5), Rosto (regions, premades per region, sliders), Cabelo, Roupa (+ F6 outfits), Acessórios,
   Create a Style (palette, wheel, recent, pattern).
6. **The pictures** (F8): the bake script, sprite sheets, the grid.
7. **The person on show.** Idle, looks, reactions per part, the gait preview (plan 137 runtime clips).
8. **Saving and the world.** Done → API (new fields: F5's weight, F6's outfits; `WorldController` rules,
   `Avatars::DEFAULT`, `parseAvatar`, NPC `LOOK`), the room message; back in the world (F7); sounds and music (F12).
9. **The first look and the admin** (F9, F10): sign-up → the screen on the stage; the NPC editor on it.
10. **"Change my look" deleted.** `AvatarEditor.tsx`, `AvatarPanel.tsx`, `app/avatar/`, the `"avatar"` panel kind,
    the Me/pause/top-bar entries, the self act `look`, its i18n keys, `colours-baseline.json`'s entry,
    `avatar.spec.ts` test 1 and `people-3d.spec.ts:51` rewritten for the wardrobe; ad-hoc `zz-` scripts that drive
    `/avatar` dropped.
11. **Phones** (F13b): desktop only — the wardrobe's act isn't offered on phones; nothing else changes there.
12. **Checks.** A new `wardrobe.spec.ts` (walk up, open, change, Done, the other browser sees it; Cancel restores;
    two people, one wardrobe); shared tests (outfits, weight, parse); the API rules (not run against the dev DB: Pest there
    wipes it); stills of every tab, day and night; frame time with the editor up; the page budget (the
    editor a lazy chunk).

## Built (2026-12-01, straight through — F14b)

### 0 · Height, weight (F5c)
- `AvatarLayers` gains `weight` (−10…10) and `height` (−8…8 %), both `""` = their own (`parseAvatar` clamps them;
  `weightOf`, `heightScale`, `bodyOfWeight` in shared `avatar.ts`; tests in `avatar.test.ts`). The API validates them
  (`WorldController`), defaults them (`Avatars::DEFAULT`), the cast keeps them (`Npc::LOOK`); `WorldTest` covers them.
- **Weight**: the slim/broad joints and morphs by how far (`life-people.ts lifeBody`); `body` follows the slider
  (slim < −3, broad > 3) so the movement sets and old readers keep working.
- **Height**: the person's model root is scaled from the feet (`PersonModel.root.scale`, `scaleH`). Everything posed
  stays in the root's own space; world metres are divided on the way in: `sitDrop` (seats), plan 137's runtime
  (`World137.step`: speeds, the ground, where they stand), the clip's root motion multiplied on the way out
  (`person3d.ts` root137), the vehicles' `carFit` (the root's scale was already the car's — sitDrop no longer
  divides twice), the kart, the ragdoll's bones and radii and its read-back, the first-person eye height.
  The Jolt capsule is unchanged (±8 % fits under every door; a decision, not an oversight).

### 1 · The wardrobes (F2c)
- `tools/art/furniture/wardrobe.py` → `public/life/furn/wardrobes.glb` (1.5 MB): six wardrobes (oak raised panels,
  cream with a mirror and a crest, walnut mid-century on splayed legs, sliding mirror doors on tracks, a rustic pine
  armoire with strap hinges, modern white with chrome pulls), each with a rail of hung clothes, folded piles, a hat box
  and shoes inside; and the **walk-in closet** (3 × 2): a back run (a double hang, a tower of shelves and drawers, a long
  hang), a shoe run, a run of shelves ending in a long mirror, a padded bench on a round rug. 9–12k triangles each, the
  closet 27k.
- Doors are nodes at their hinge (`swing`) or rail (`slide`) → live parts with a new `door` animation
  (`liveparts.ts`), eased open over 0.7 s while the wardrobe's `u` is set (`furn/wardrobes.ts`, `tp/build.ts`; `u` is a
  quiet prop: nothing is redrawn).
- Loaded like plan 130's ornate pieces: the code stand-in until the GLB is in, the floor drawn again then. Trap: three's
  loader strips dots from node names (`wardrobe.0` → `wardrobe0`).
- Catalog: `wardrobe` 6 looks + `interact: "wardrobe"`, `walkin_closet` new (shapes, stand, shop tags, NEW badge).
  The farmhouse's two bedroom wardrobes and Strike Park's armory rows are now usable. (A default one by the gatehouse
  locker broke the layout rules — glass on three sides — so it was left out; build mode places more.)

### 2 · The act
- Menu: *Mudar visual* / *Vestir…* (`changeLook`, `wearOutfit`; desktop only — F13b). E on the focus uses it.
- Server `features/wardrobe.ts`: `wardrobe:use` (near, free or its holder gone) → `u` = the session, busy
  `"wardrobe"`, `wardrobe:ok`; else `wardrobe:no` (busy / far). Let go on `wardrobe:leave`, leaving, walking 4 tiles off,
  or the wardrobe taken away; a saved `u` is cleared at start.
- The client lets go when the screen closes (`controller.syncBusy`; not in the screen's cleanup — React's dev remount
  ran it at once).
- The walk-in closet is stood in: `frontOf` puts you just short of its middle, between the back run and the bench.

### 3–5 · The screen (`components/cas/`, `world/cas/studio.ts`)
- Full screen in build mode's glass (`.gl` classes): the tall panel left with big icon tabs (Body, Face, Hair,
  Clothing, Accessories), sub-tabs, the grid of pictures, **Style it** (colour palette + any colour + recent, pattern
  tiles drawn in the piece's colours, second colour or sole); undo/redo (one step per slider drag), the dice (this page /
  everything), Cancel (asks first when changed) and Done top right; the camera's buttons bottom right (turn, zoom,
  reset, walk on the spot); the outfits strip beside the panel.
- Body: man/woman, weight, fitness, height, age; skin (six tones + any colour); gait (with the walk preview) and stance.
- Face: the six premades + "from my name"; seven regions (head, eyes, brows, nose, mouth, jaw, ears) each with its
  own presets and its sliders.
- The stage: its own WebGL renderer on the screen's canvas — a gradient cyclorama, a round white stage with a glowing
  rim, a warm key that casts, a cool rim, a fill, an environment — the person idling on plan 137's runtime. The camera
  frames the tab's part (body, face, hair, head, top, bottom, feet), eased; drag turns the person, the wheel zooms,
  double-click resets; a click on the body opens that part's page (joints projected to the screen).
- The world isn't drawn under it (`ThirdPersonView.casHold`); the HUD is hidden; keys stay out of the world.
- Every option named anew (EN/PT) in `catalog.ts`; nothing of the old editor's code or words reused.

### 6 · Pictures (F8a)
- `/dev/cas-thumbs` renders every option on a plain man and woman in the game's own renderer; `e2e/cas-thumbs.mts`
  writes 20 sheets + `index.json` to `public/life/cas` (~0.6 MB). Tiles show their cell by percentage sizing.

### 7 · The person on show
- Idle on the new runtime; a change makes them look at it (down at shoes, at the legs, at the top, up for hair) and
  smile; a gender or outfit change spins them round on the stage.

### 8 · Saving, outfits, the spin, sound
- Done: API (look + outfits) then the room's `avatar`. Outfits (F6a): up to 5 named, clothes and accessories only,
  `outfits`/`outfit` stored in the avatar's JSON (a save without them keeps them); new / rename (double-click) /
  delete; the quick *Vestir…* picker puts one on without the screen.
- The spin (F7a): a person whose look changes within 4 s of being busy at a wardrobe spins twice in a puff of
  sparkles, for everyone (`person3d.ts`, `tp/sparkles.ts`).
- Sound (F12a): soft pops and ticks; the music is build mode's Kevin MacLeod set (CC BY, already credited) — no new
  track was downloaded.

### 9 · First look, NPCs
- Sign-up goes to `/create`: the screen on its stage (Done: "Into town").
- The admin NPC editor's Look tab opens the same screen over the page (Done sets their look).

### 10 · "Change my look" deleted
- `AvatarEditor.tsx`, `AvatarPanel.tsx`, `app/avatar/`, the `"avatar"` panel kind, the Settings → Me button, the
  pause menu's face button, the top bar's "My look", the self act `look`, 26 i18n keys, its colours-baseline entry.
  `avatar.spec.ts` keeps its resync test; `people-3d.spec.ts` checks the stage's canvas.

### 12 · Checks (2026-12-01)
- Shared: 966 pass (1 red on main before this: "City-pop… Ligne claire"). Client units near the change: 465 pass
  (2 reds on main before this: the colours guard over the lamp files, the shoe-family steps test).
- Probes: `e2e/zz-cas138.mts` (the screen, every tab, a change saved, the spin), `e2e/zz-cas138w.mts` (each wardrobe
  shut and open in the world, the closet walked into).
- New spec `e2e/wardrobe.spec.ts` (held, others see it, Bia refused, Done saved and seen, let go; Cancel asks and
  restores). On a production build (`.next-prod2`, :3109) with `zz-metal.config.ts`: wardrobe ×2, `avatar.spec`'s
  resync and `people-3d.spec` — **4 passed (3.2 min)**; the dev world backed up before and put back after (1121
  objects, the layout the same).
- Budget (`tools/budget.mjs` on `.next-prod2`): the world page 525.6 / 526 KB (in, just); the look screen is its own
  lazy chunk. Over before this plan's work and not raised here: `yutopia-chars` 113.4/72, `-acts` 22.2/15, `-night`
  25.1/15, `-input` 18.8/18 (plan 137's runtime).
- Not done at first (since done, below): a busy pose at the wardrobe; the doors in their materials.

### 13 · Double-checked (2026-12-01, four fresh reviews + fixes)
- **The screen.** Undo/redo kept in refs, each step its look *and* the outfit it was worn in (an undo across an outfit
  switch used to write the old look into the new outfit); deleting the worn outfit no longer overwrites the next one
  (and clears the history, whose outfit places it changes); adding, renaming, deleting or switching outfits counts as a
  change Cancel asks about; Esc in the outfit's name field only puts the field down; the screen's own controls get
  their keys (a slider's arrows, now one undo step) and the world doesn't; Cancel and Leave are off while saving; the
  done sound only when saved; the stage's WebGL context given back on close (`forceContextLoss`, the set disposed); the
  loading screen keeps the world's keys out; the Vestir… picker says when it couldn't save.
- **/create.** Only for a player with no look of their own yet (`GET /api/avatar` → `saved`); anyone else goes on into
  town, a lapsed sign-in to /login.
- **The server.** *Vestir…* takes the wardrobe too (`wardrobe:use` `open: "outfits"`: busy, its doors, the spin); the
  server tells the client when it lets go (`wardrobe:off`: walked off, the wardrobe taken away) and the screen closes; a
  dropped connection lets go at once; a wardrobe isn't taken over another busy (a car's mend, God mode…); a builder's
  edit of a wardrobe in use keeps its `u` (never sent by a client, never saved); a phone's tap on one does nothing (F13b).
- **The API.** Saved outfits are only ever their owner's: the session's look, the phone's contacts and the admin's list
  go through `Avatars::shown` (no `outfits`); `WorldTest` checks five outfits pass and a sixth is refused by the count.
- **Height.** Fixed where the world's metres met the body's own: the bike's rider (saddle, pedals — `riderAct` over
  `hk`), the kart's fit and helmet, the swim's water line, the name tag, a hand in the world (pads, the flash), a seat's
  fit (where along it, the footrest, the footwell), the keys typed on, the snow cap, the ragdoll's foot, the portrait,
  the look screen's camera and its click-on-a-part, the seated first-person eye, a car stage's fallback drop (was
  divided twice), the swaying clothes' stand-ins made again when the height changes.
- **The wardrobes.** Doors drawn in their own kit material in the world (the wood's grain, the mirror's polish —
  `LivePart.mat`); doors at rest no longer posed every frame or counted in the live budget; the model's load waited on
  once per world, not by one let go meanwhile; the walk-in closet's bench 0.8 m (0.58 m past each end for the body's
  0.5 m capsule) and you stand in the aisle facing the clothes; sparkles let go with a person removed mid-spin.
- **Added.** A busy pose for others: going along the hangers, one held up to look at (`acts.ts` busy2 "wardrobe"); the
  doors' creak and soft shut and the spin's shimmer, heard where they are and as loud as they're near (`steps.ts`
  `cabinet`/`shimmer`, replacing a full-volume blip for any spin in view).
- Checked again on a production build (`.next-prod2`, :3109): `wardrobe.spec` ×3 (the new one: Vestir… takes the
  wardrobe, it taken away closes the screen), `avatar.spec`'s resync, `people-3d` — all pass; client units 347/349 (the
  two reds on main before), shared all but the City-pop red (on main before). The world page 525.7 / 526 KB;
  `yutopia-steps` 16.1 KB (the doors' and the shimmer's sounds) — its budget raised 15.5 → 16.5. Trap met: the world
  server's watcher kept the old message field after a rename (`docker restart yutopia-world`).
- Left as they are: the pool cue's hold isn't scaled by height (a centimetre or two); guns and held things scale with
  the hand (8 % bigger at +8); the closet's long mirror faces the room, not the one inside; the room's look message
  takes one change every 2 s (an outfit put on within 2 s of a Done is the API's, the room's on the next).

## 14 · Quality pass on the wardrobes and the closet (2026-12-01)

The user: "O armario ta com a textura estranha, melhore e melhore a qualidade, do closet tambem". Their picture was a
wardrobe open (a probe of ours, signed in as Ana, was using it — its doors at 106° read as gone): a flat matte inside
smeared like a stain, clothes as sticks (boards 3 cm thin hung sideways, 7.5 cm apart).

- **Clothes** (tools/art/furniture/wardrobe.py `loft`, `sleeve`, `garment`): rounded bodies lofted from rings — shirts,
  knits, coats with collars, dresses, trousers folded over the bar — tapered sleeves, a ripple down the hem, each a
  little turned; a garment every 6 cm (the closet's rails 18/17 long).
- **Baked shade**: big flat faces cut to ~10 cm, Cycles ambient occlusion of each piece alone (its doors away; each door
  alone) into a corner colour "ao", blurred along each flat run (by facing: no inside bleeds outside), exported as
  COLOR_0. furn/wardrobes.ts keeps it as "ao"; furn/kit.ts `shadeBy` darkens a part's colour by it (AO_K 0.85, never
  below AO_MIN 0.3 — door grooves baked black read as drawn lines) and drops it (merged parts share their attributes).
  Any model with an "ao" attribute gets it; the rest are untouched.
- **Inside**: the look's own material — birch in the oak look (its oak read as stripes up close), walnut, pine, the
  paint in the painted ones — not the matte.
- **Grain** (PartOpts `grain`): oak, pine and ash 0.45×, birch 0.6× on wardrobes — the library's 1 m tile read as
  close stripes on tall boards.
- **Mirrors**: a silvered tone (0xaab3b9) and two soft diagonal glints 2 mm in front (role "glint"; nearer they
  flickered) — the game can't show the room in them.
- **Flicker**: the carcass's top and bottom between the sides, the closet's plinths and tops between its end panels
  (in one plane with them they z-fought: the dark blotches at the closet's corners).
- Size: wardrobes.glb 1.5 → 3.8 MB (loaded on the first wardrobe drawn); a wardrobe ~17k triangles (10k), the closet
  57k (27k). Checked in the world in first person (e2e/zz-wshot139.mts: every look shut and opened on screen, the
  closet), client tests 572/574 (the two reds from before), world page 526.0/526 KB.

### 14.1 · Double-checked (2026-12-01)

Two reviews (the kit's shade code; wardrobe.py built and measured) and every look shot again in the world:

- **Shade curve**: the clamp left most of the inside one flat dim tone (the bake bottoms out inside a 60 cm box) —
  now mapped, floor + (1 − floor)·√ao, floor 0.4 (0.6 on paint: plain white showed its shade as dirt; PartOpts
  `shadeFloor`); the classic look averages it a triangle (it draws a triangle in its first corner's colour).
- **Bake**: a door baked as one (its pull shades its slab — each part had been baked alone, all 1.0); a mirror's glints
  out of every bake (they shaded the glass, a halo); long smooth things (the rails) cut along their length; the blur keyed
  by vertex on smooth faces (by facing it split curves into patches — the bun feet); the exporter's render colour set.
- **Clothes**: narrowed across to the depth there is (they went through the back board, 128–680 points a wardrobe),
  thinner coats and knits, the hanger's ends inside the shoulders, the trousers' fold joined to the legs.
- **Plan 138's own**: the shelf was under the rail (hangers and tops through it) — the rail at top − 0.42, the shelf
  14 cm over it; knobs, bars and pulls were at the hinge — now at the meeting edge; a knob's stem stayed on the carcass
  when its door opened — it goes with the door; a failed load of the wardrobes is tried again (30 s apart).
- **Flicker**: the closet's uprights, backboard, side runs and end panels each off the others' planes; the cream look's
  apron off its feet's front.
- Checks: furniture tests 84/84, client 572/574 (the two from before), world page 526.0/526 KB, wardrobe.spec 3/3 on a
  production build (GPU), the dev world backed up and put back (1121 objects, none missing or extra). wardrobes.glb 3.2 MB.
- Left: the cornices' corners overlap 1.5 × 3 cm at 2 m up (their mitre); rails stay darkish (they're among the hooks).

## The wardrobe's fixes (2026-12-01, the user's four)

1–2. **Sliders froze** (Body: weight, fitness, height, age; Face: every part's): each step made the whole look again —
   ~290 ms. Measured with e2e/zz-cas-feel.mts (Bia at the farmhouse's wardrobe, 30 steps, every frame's time):
   - 575 shader programs linked in 25 steps: the old look's materials were disposed before the new one drew, and
     three drops a program with its last material. `LifeLook.dispose` now frees its GPU side 1.5 s later — the new
     look takes the same programs (also every change of clothes in the world). 575 → 4.
   - `underLayer` (plan 135's armpit cloth) was made again for every look, never disposed: cached by body, lifts
     and tucks. `pointsAt`'s grid keyed by number, not string (~3×).
   - Height isn't in the life look's key: a height step only scales the root.
   - Now: no frame over 50 ms on any Body or Face slider (worst 38–50 ms).
3. **Long hair flew**: the hair spring's tip hangs a third of a metre under the crown — inside the chest's ball, so
   it was pushed out and the whole hair swung a quarter turn off the body. `model.step`: a ball the hang itself is
   in is skipped for that spring, and a spring hangs toward its own rest way (the body's turn on it), not straight
   down (long hair was swung a tenth of a turn forward standing still). Springs off vs on compared in the studio.
4. **Accessories into the body / out of place**:
   - extras.py: the tie, the lanyard, the bags' straps and buckles, the backpack's metal weighted by the torso's
     bones only (`"torso"`: the skin's nearest, but hips, spine, chest, neck, shoulders) — the tie was 56% the head's,
     straps took an elbow's and a thigh's. The mittens' shell and thumb rigid on the wrist (they stretched with the
     fingers' curl into spikes). Rebuilt for both bodies from plan 139's debug blends.
   - `overWorn` (life-people.ts): an extra's points still under the worn cloth (top and coat) lifted to lie 3 mm over
     it — every top stands 13–32 mm off the skin (measured), the necklace was inside the tee, the tie's blade and the
     straps through it. With its own `coat` shape in first (extras.py's, for thick clothes: not lifted twice); only
     cloth facing out from the body counts (a sleeve's or a hood's inside bent a strap); out from the body's upright
     axis, not along the cloth's normals (they turn at seams — a strap folded); the amounts spread to neighbours and
     evened (a ramp at the cloth's edge), at most 2.5 cm. Measured offline (tools in the scratch, the GLBs): a strap's
     worst step between neighbouring points 28 → 8 mm over a tee. Cached on the base. A tie (`tieOver`) hangs from its knot as a flat
     blade: its own shape moved straight forward a 1 cm band at a time to lie 3 mm in front of the front-most cloth
     facing forward across it, out from the first band that must and falling straight under it (back in ≤ 3 mm/cm, the
     bands above brought out ≤ 1.5 cm/cm), its `coat` shape undone in its points — under a woman's bust every coat is
     12–17 cm in front of her breastbone (measured: parka, coat, puffer, raincoat), and searched 7 cm deep, then pushed
     along the skin's own way out, her tie had gaps and then zigzagged. Checked on both bodies over a tee, a hoodie and
     the four coats, front and side. Its blade and its stitching share one hang (`tieHang`, kept on the base per
     cloth): fitted apart, the stitching saw only the middle's cloth and could sink behind the blade. A lanyard's card, photo and clip as one piece — and in extras.py its `coat` shape
     moves them whole, as a bag's (point by point the card crumpled over a hoodie).
   - The bags (on the `pack` spring) settle at rest with the spring fix.
   Stills of every "More" extra, front and side, on both bodies: e2e/zz-cas-look.mts.
   The studio is `window.__cas` for the checks.
   Double check: the spring's hang turns with the body's facing only (lying down, hair still falls by gravity).
   Second double check: `LifeLook.dispose` runs once (its outfits' shared pieces would be let go twice); the fit's first
   run measured on the real files — a necklace's 9,800 points over a tee 16 ms, over a parka 13 ms, cached after.
   The satchel (the user's, 12-01: "should be at the back"): its bag moved from the left hip to the lower back, a
   little to that side, its flap and buckles facing out, its width round the body along the skin; the strap from its
   top corner nearest the side, round it to the front and over the right shoulder. Rebuilt for both bodies; checked
   front, side and back over a tee and a parka.
   Double check (12-01): the satchel's bag rigid on the hips (on the pack's spring — the backpack's pivot, high on the
   back — it stood off the back as they leant into a walk); its strap from the bag's top edge on the body's side, round
   the flank to the front (`cross_strap(flank=True)`, laid on the trunk's skin alone — `on_trunk`, `trunk_out` — at a
   narrow waist the hanging arm's was the nearest and it zigzagged). And every coated extra's `coat` shape (scarf, tie,
   lanyard, backpack, satchel, crossbody, tote, fanny pack, walkman, necklace) now out from the trunk's own way out,
   evened along the piece — from each point's nearest skin, a strap's two edges at the flank went opposite ways, 117 mm
   apart over a parka (measured); now 12–31 mm. `overWorn` skips sleeves and armholes (any cloth the arm carries 15%).
   The flank's jag, fixed (12-01): the strap clipped at the bag's two top corners (one clip for both runs, they met in
   a fold); the bag centred more (its corner was past a woman's waist); the run down the back from the shoulder
   straight to its clip (the side bag's back point, left of the spine, made it go right, left, right); round the waist
   to the front low on that side and diagonally up to the other shoulder (to the chest's middle it went up under the
   armpit, between the arm and the trunk); one strap laid on the trunk's skin below the chest on that side and on the
   skin elsewhere. And `overWorn` never fitted it: at load pieces sharing a material are merged into "-made" + a letter
   (the strap with its buckles' straps) — its rules now take those; straps search 7 cm deep, lift up to 6 cm, the
   search's cells as far as that.
