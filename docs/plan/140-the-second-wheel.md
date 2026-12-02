# Plan 140 — the second wheel (RDR2's): clothes and things

2026-12-01. The user: "do you know the action wheel on Tab? Add a option there to switch the clothes" — then: "Leave the
first wheel as it is, create a option to switch to a second wheel like red dead 2!"

## Today

- **Tab held** (desktop, on foot) opens GTA's weapon wheel (plan 125 F4a — `components/hud/lamp/LampWheel.tsx`,
  `world/ctl/input.ts`): eight kinds round the middle (left hand, pistol, shotgun, rifle, heavy, throwable, melee,
  unarmed), the mouse points, Tab let go takes it; keys 1–8 the same without it; Tab tapped cycles the focus.
- **Outfits** (plan 138 F6a): up to five, named, each the clothes and accessories (`OUTFIT_KEYS`: top, outer, bottom,
  shoes, accessory = hats, eyewear, extra — with colours and patterns); body, face and hair are the person's. Worn only at
  a wardrobe ("Vestir…" → `OutfitsPicker` → `yutopia.saveAvatar(look, {outfits, outfit})` + the room's `avatar`
  message; the spin and sparkles others see, plan 138 F7a). Plan 138's rule: *the look is changed only at a wardrobe* —
  this plan relaxes it for **outfits already made** (making and editing them stays at the wardrobe).

## Red Dead 2's way (the reference)

Tab held is the weapon wheel; while it's open **R** turns to the next wheel (items, horse…), **Q/E** step within a
slot; the wheel greys the world and slows nothing online. Our weapon wheel stays as it is: R turns it to the second
wheel and back; the hint row says so (`R  Clothes` / `R  Weapons`).

## Decided so far (2026-12-01, asked one by one)

- **Not a clothes wheel: RDR2's second wheel** — clothes and more. Its layout: **sectors, Q/E cycling within one**
  (RDR2's item wheel; the weapon wheel's hint row already says "Q/E Cycle").
- **F2 a** a change of outfit: the Sims' spin + sparkles (plan 138 F7a), others see and hear it.
- **F3 a** anywhere on foot — not in a car, on a bike or board, swimming, down, or in a Strike Park match.
- **F4 a** R while Tab is held turns to the second wheel and back (RDR2's "next wheel"); it opens on weapons each time.
- **Its things** — existing ones made quick: **outfits + hat/glasses/coat toggles, eat & drink, first aid, umbrella,
  skateboard**; new ones to create: **binoculars, photo mode, snowballs, lantern, sled, campfire, sit/rest anywhere,
  journal**.

## The second wheel (proposal)

The weapon wheel's frame and look (plan 125), eight sectors, Q/E within one, the middle its pointed thing's name and
picture, R back to weapons:

| # | Sector | Q/E through | Exists? |
|---|---|---|---|
| 1 | **Clothes** | your outfits (1–5), the worn one marked; let go: the spin | outfits: yes (plan 138) |
| 2 | **Wear** | hat · glasses · coat — on/off | the slots: yes |
| 3 | **Eat & drink** | the food you carry (bread, apple, cooked meat, egg, milk…) | `USABLE`/`EATEN`: yes |
| 4 | **Heal** | first aid (later: tonics, a hot drink) | `aid`: yes |
| 5 | **Gear** | umbrella · lantern · binoculars | umbrella: yes; lantern, binoculars: new |
| 6 | **Ride** | your skateboards · the sled | boards: yes (plan 103); sled: new |
| 7 | **Outdoors** | campfire · snowballs · sit / rest | all new |
| 8 | **Memories** | photo mode · journal | both new |

A sector with nothing in it (no food carried, no boards) is dimmed, as the weapon wheel's empty kinds are.

## The rest decided (2026-12-01)

- **Sectors as listed** (1 Clothes · 2 Wear · 3 Eat & drink · 4 Heal · 5 Gear · 6 Ride · 7 Outdoors · 8 Memories).
- **Split**: plan 140 is the second wheel with what exists working — clothes, wear, eat & drink, first aid, umbrella,
  skateboards; the new things are in their sectors as "soon" (dimmed, a line saying so). Then **one plan each**
  (141+, planned and its forks asked, as the guns were): binoculars, photo mode, snowballs, lantern, sled, campfire,
  sit/rest, journal.
- **Pictures**: you in each outfit, rendered when first opened, cached till the outfit changes.
- **Toggles**: off changes only what you wear now; the outfit keeps its piece, "on" puts it back from it.
- **No mock**: built straight through, shown at the end.

## Phases

0. **The page**: `LampWheel` gets a page (weapons / things); R while it's held turns it (never a reload then); the hint
   row (`R Things` / `R Weapons`, `Q/E Cycle`, `Tab Let go to take`); opens on weapons each time.
1. **The things wheel**: eight sectors in the weapon wheel's look, each its kind's white picture, the pointed one lit;
   Q/E (and the mouse wheel) through a sector's entries; the middle its entry's name and picture; empty sectors dimmed;
   the "soon" ones dimmed with their line. Keys 1–8 inside it point at a sector.
2. **Clothes**: the outfits (from the API's avatar, kept fresh with the world's `avatar`), the worn one marked; let go on
   one: the look worn → `saveAvatar(look, {outfits, outfit})` → the room's `avatar` message → the spin, sparkles and
   shimmer (person3d/steps.ts: for a change away from a wardrobe too). Rules (F3): on foot, not in a car / on a board or
   bike / swimming / down / in Strike's match — the client refuses with a toast, the server's avatar message too.
3. **Wear**: hat, glasses, coat toggled — the worn look only; "on" from the worn outfit's own piece.
4. **Eat & drink, Heal**: what's carried (`USABLE`/`EATEN`, `aid`) through the pack's own use path (as the pack does);
   their counts in the sector.
5. **Gear: umbrella; Ride: boards**: the umbrella opened/closed as from the pack; a board put down and stepped on (plan
   103's walker mode) — Q/E which board.
6. **Pictures** of you in each outfit (the HUD's picture renderer, a frame at a time — the readback trap), cached by the
   outfit's look.
7. **Checks**: units (the page, the cycling, the toggles' memory, the rules), an e2e spec (Tab held, R, an outfit taken,
   another browser sees the spin; a toggle; food eaten), stills of the wheel; budgets.

## Built (2026-12-01, all phases)

- **The page** — `hud.lamp.wheelPage` ("weapons" | "things"), `thingSel`, `thingIx`; R while the wheel's open turns it
  (never a reload), opens on weapons each time; keys 1–8 point at a sector; Q/E and the mouse wheel cycle; Tab let go
  does the pointed entry (`world/ctl/input.ts`). `LampWheel` hides on the things page and shows `R Things`.
- **The model** — `lib/things.ts`, pure: the eight sectors from what's carried (`hud.lamp.counts`, the hand), the worn
  look and the outfits; `entryAt` wraps, `startIx` starts Clothes on the outfit worn, `sectorLive` dims empty / "soon".
- **The wheel** — `components/hud/lamp/ThingsWheel.tsx`, lazy (`React.lazy` in `LampHud`): the weapon wheel's frame,
  a white picture a sector, the item's own picture or the outfit's, `i | n` counts, the middle the entry's name,
  state and note.
- **The doings** — `world/things.ts`, lazy (imported the first time R turns to it): the outfits fetched afresh
  (`yutopia.avatar()`), pictured on you one a frame (`thumb(look, "outfit")`, a new head-to-hips framing: 0.74 h, 1.2 h back), kept while
  an outfit's look is the same. An outfit: busy `"dress"` 1.6 s (new in `USES`; person3d spins and steps.ts shimmers
  for it as for the wardrobe; no motion of its own) → `saveAvatar(look, {outfits, outfit})` → the room's `avatar`.
  A toggle: the worn look only, put back from the worn outfit's piece and colour. Eat / aid / umbrella / board through
  `walker.wheelUse` → `dark/index.ts wheelUse` (the pack's own `dark:use`, `quickUse("aid")`, `dark:move` to and from
  the left hand; a board taken is stepped on once it's in the hand).
- **Rules** (F3) held on the client, as the rest ([no anticheat for now]): not in a car, on a board/bike, swimming,
  down, in a Strike match, or busy — a toast says why.
- **Server** — the room's `avatar` message, rate-limited to one a 2 s, now keeps the latest and applies it when the
  window opens (a toggle right after an outfit change was dropped before).

### Checks

- Units: `lib/things.test.ts` (6: order, Clothes, Wear, Eat, Heal/Gear/Ride, Q/E wrap); `uses3d` / `motion` with the
  new busy pass.
- e2e: `e2e/things-wheel.spec.ts` on a production build (:3109, GPU) — Tab, R, Clothes, E, let go → busy `dress`, the
  hoodie, outfit 1 saved; the hat off (the outfit keeps it) and back; R twice back to weapons. Passed (39 s).
  `THINGS_SHOT=dir` takes stills (in `140-shots/`).
- Budgets: the page 526.2 KB (raised to 527), `yutopia-input` 18.8 (raised to 19). `yutopia-chars`, `-acts` and
  `-night` were already over from plan 137's moves — not this plan's.

### Double check (2026-12-01)

Fixed:
- The umbrella or a board taken while the left hand holds something that can't swap back to where it came from (a
  torch to a quick slot) did nothing: the hand's thing goes to a free pocket first ("No room in your pockets" if none).
- A Q/E in Clothes while the outfits were being fetched was undone when they arrived: kept now.
- The outfit worn, taken again after a hat or coat was toggled off, did nothing: it's put back whole now.
- The pack's entries taken in a car said nothing: "Not in a car — on foot".

Checked: Q/E/R key-ups land nowhere (their downs never reached the use or the walker); mouse pointing resets with the
page; the dark's keys are silent under the wheel; `moveSlot` swaps; busy "dress" has no pose. A second e2e test —
milk drunk, first aid used, the umbrella to the hand and back, a board ridden, then the hat refused on the board
("Not on a board") — passes with the first (2 tests, 1.1 min, :3109, GPU). Ana's pack is given to by `mod:give`, so the
caller backs up her `survivors` row and puts it back once the room's closed (it saves her over a restore made before).

### Gaps closed (2026-12-01)

- **The room's word** (phase 2's rule on the server): the wheel's `avatar` carries `from: "wheel"`, and the room refuses
  it in a car or on a bike (`drive:`/`ride:`), busy at anything but `dress`, on a board (`sk`), down, in deep water, or
  in a Strike match (`strike.claims`) — "Not now — on foot only." Untagged ones (the wardrobe, `syncLook` on join)
  as before. world-server `world.test.ts`: the trailing look (the latest of three kept) and the refusal while busy,
  taken at `dress` — 16/16.
- **Seen by another**: the e2e's first test brings Bia beside Ana; Ana's person on Bia's screen spins (`spinAt`).
- **A torch in the hand**: the second test puts the umbrella in a quick slot and a torch in the hand — the wheel's
  umbrella lands in the hand, the torch in a pocket. Both tests pass (2.0 min, :3109, GPU); world, Ana's pack and
  look put back.

### The wheel's header (2026-12-01, the user's ask)

R's hint left the bottom row of both wheels for a header over the wheel (`components/hud/lamp/WheelHeader.tsx`):
the page's name in gold (WEAPONS / THINGS), its dots and "1/2", and R down the right diagonal with the next page's
name and ›. Q/E stay the second wheel's cycle (asked: R alone changes the wheel). The wheel and its header are drawn
scaled to the window's height (`wheelScale`: 1 at 900 high, ~0.82 at 720 — the wheel used to run off a 720 screen);
the keys' rows below stay full size. Page 526.3 KB of 527. Stills: e2e/zz-wheel-header.mts.

### The first R after a reload (2026-12-01, the user's report)

A fresh page's first R blanked the wheel ~2 s: the weapon wheel hid at once while the second wheel's lazy chunk came
in (`fallback={null}`), then the first outfit picture froze ~0.5 s more (the people's code, the pictures' renderer).
Now (LampHud `SecondWheel`): the chunk is fetched 4 s into the game and whenever the wheel opens; while it's not in,
`<LampWheel keep />` stays up; at the same 4 s `things.warm()` fetches the outfits and pictures them, and the pictures
are kept in localStorage (`yutopia:outfitPics`, by the whole look, 12 at most) so a reload draws none.
Measured (e2e/zz-wheel-first-r.mts, :3109): no frame without a wheel, every frame ~16 ms after R — fresh and reloaded.
