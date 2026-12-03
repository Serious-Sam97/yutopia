# Plan 147 — Criminoso: hold-ups, robberies, car theft, heists

Asked 2026-12-02 (with plan 144): "Criminoso".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one; built 2026-12-02 (Progress).** Needs plan 144 (money) and plan 146 (the
law: crimes, witnesses, stars, arrest). Built after 146.
- **F1b (not a): three now** — hold-ups, store robbery, car theft to order. **Burglary and heists are a later
  plan** (phases 6–7 below wait for it);
  - for that later plan, **F2c: players' homes can be burgled always**, owner online or not (the user's pick; what
    may be taken — chests/boots vs furniture — to be asked there);
  - F5 (heists) not asked: it goes with that plan;
- **F3a** a hold-up takes cash on hand only, up to §500; the bank safe;
- **F4a** a contact NPC in the Bar's back room, jobs on a burner screen;
- **F6a** the lockpick minigame + hotwiring;
- **F7 — the user: "This will be an isolated plan, hand combat with hands and knife etc."** Melee (fists, knife,
  bat…) is **its own plan**, not this one. Hold-ups here are at gunpoint; plan 146's **baton moves to that plan**
  too (the taser stays in 146);
- **F8a** no drugs: contraband, stolen goods, cash;
- **F9a** straight through, the user tests at the end.

## Where we are, from the code

- Everything in plan 146's "Where we are": guns everywhere, PvP at half damage, the down state, no melee in the
  world, NPCs unhittable today (146 F8 decides), jacking NPC drivers (plan 143), unlocked cars and boots open to all.
- **Locks**: a player's own car can be locked (`cars.ts:447`, the alarm on a stranger); town cars have no owner
  (`car/own.ts:52`). Homes on lots have owners and roommates (`homes.ts:88`); doors don't lock.
- **Tills and counters**: NPC cashiers/clerks at tills (`npc/mind.ts:88`) in the Market, Bakery, Hardware, Gas
  station, Diner, Bar. No till holds money.
- **No bank building** in the town (plan 144 adds the bank's counter + ATMs).
- **Motors** sells cars (`DealerPanel.tsx`); no garage takes stolen ones.

## What we take from the games

- **GTA V**: the store hold-up (aim at the clerk, they fill the bag, the longer you stay the more — and the police
  are coming); the stolen car "to order" (Simeon's list: a model and colour, delivered undamaged to the docks); the
  lockpick/hotwire; Lester's heists — a setup, a crew, roles, an approach, the score split.
- **GTA SA**: burglary at night (Burglary job: a van, stealth, the noise meter, items carried to the van, sold at
  the lock-up).
- **RDR2**: hold-ups on the road (hands up, take their cash), the fence for stolen goods, the bounty that follows you.
- **Thief / Dishonored**: light and noise make you seen.

## The idea

A **contact** (F4): an NPC in the Bar's back room who hires you (plan 144 F5a) and sends jobs to your phone
(a burner in the Jobs app). Crimes pay cash (not the bank: plan 144 F2), the law (plan 146) chases. Ranks unlock
bigger jobs. Five kinds:

1. **Hold-ups** (rank 1): aim a gun (or fists/bat, F7) at an NPC or a player → their hands go up → take their cash
   on hand (F3). NPCs may run, fight back or have a gun (by temper).
2. **Store robbery** (rank 1): aim at a till's clerk; they fill a bag over seconds (the till's cash refills daily);
   the witness clock starts (plan 146) — stay longer for more.
3. **Car theft to order** (rank 2): the contact's list (a kind, a colour, somewhere in town); lockpick or jack it,
   drive it **undamaged** to the chop shop (a new garage at the farm's back); pay by condition.
4. **Burglary** (rank 3, at night): break into the town's buildings (and players' homes, F2) — lockpick a door
   (F6), a noise meter, things to carry out (carry kind from plan 145), sold at the **fence**.
5. **Heists** (rank 4–5, F5): the bank (plan 144's) and the Motors' showroom: a crew of 2–4 players, a setup job or
   two (steal the van, get the drill), roles (driver, hacker, gunman), the vault's drill or the safe's code, the
   getaway; the score split by the leader.

**Getting away** (plan 146's circle): out of sight, change car, change outfit at a wardrobe or a safehouse (your
home), lose the stars. **Hiding loot**: stolen goods and a bag of cash are marked — a fence or the contact turns
them into clean cash.

## Forks

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | The kinds | **a** all five: hold-ups, store robbery, car theft to order, burglary, heists, by rank · **b** hold-ups, robbery, car theft now; burglary and heists later |
| F2 | Players' homes | **a** burgled only while their owner (or a roommate) is online, and only what's in a chest/boot, never their furniture or lot · **b** never: town buildings only · **c** always |
| F3 | Robbing players | **a** a hold-up takes cash on hand only (the bank's safe), a cap of §500 a hold-up · **b** players can't be robbed, NPCs only |
| F4 | Who hires you | **a** a contact NPC in the Bar's back room; jobs on a burner screen in the Jobs app · **b** a board in the back room, no NPC |
| F5 | Heists | **a** the bank + the Motors' showroom: setup jobs, 2–4 players, roles, the split · **b** solo-sized only (no crew) |
| F6 | Locks | **a** a small lockpick game (turn the pick, feel the pins: Skyrim/Fallout-like) + hotwiring a car with no key · **b** a timed hold (5 s) |
| F7 | Melee | **a** fists, a bat and a knife in the world (the Strike knife's swing; a hold-up with fists/bat on NPCs only) · **b** guns only |
| F8 | No drugs | **a** "goods" — contraband crates, stolen things, cash — never drugs · **b** drugs as a kind (the user's call) |
| F9 | How it's built | **a** straight through, the user tests at the end · **b** a sign-off after hold-ups + robbery (phases 0–3) |

## Guardrails

- **Crimes are plan 146's**: every crime here goes through the law's hooks (witnesses, stars), never a side path.
- **The player robbed** sees who and what was taken in their Bank app's log; nothing beyond the cap.
- **Players' homes** (F2): never the lot's structure or furniture; never while nobody's there to defend it.
- **No drugs** unless F8b.
- **Server-side**: the till's cash, the vault, the loot's marks are server state; the client draws.
- **Strike Park** never counts. Admins `unhurt` can't be held up.
- **Tests**: world-server tests per crime; a two-player e2e for a hold-up and a heist step.

## The phases

0. **The contact and the burner.** The back room, the contact NPC (hiring desk), the burner screen; ranks; the
   fence (an NPC at the farm's back) and the chop shop's garage.
1. **Hands up**: aiming a gun at someone → their hands up (NPCs by temper: comply, run, fight, draw). Melee is its
   own plan (F7).
2. **Hold-ups** (F3): take cash on hand; the cap; NPC wallets.
3. **Store robbery**: tills with daily cash; the bag-filling act; the clock and the witnesses.
4. **Locks** (F6): the lockpick game, hotwiring; locked doors at night on town buildings.
5. **Car theft to order**: the list, the condition, the chop shop's delivery.
6. ~~Burglary~~ — a later plan (F1b).
7. ~~Heists~~ — a later plan (F1b).
8. **Getting away**: marked loot, clean cash at the fence, the safehouse change.
9. **Checks.** World-server tests; localized e2e: a hold-up on an NPC, a store robbery → stars → caught by plan 146's
   NPC officer; a car to order; a two-player heist setup.

## Progress

**Built 2026-12-02, straight through (F9a); not committed.** Phases 0–5 and 8; 6–7 (burglary, heists) wait for their
plan (F1b); locked town doors at night (phase 4's last line) wait with burglary — they'd only shut shops on everyone.

- **Shared** (`packages/shared/src/crime.ts`, subpath `@yutopia/shared/crime`): the contact (CONTACT, upstairs in the Bar
  — its function room is the back room; `JOBS.criminal.place` is `space:bar:1`: `jobLevel` now reads a storey,
  levels.ts `spaceStoreyOf`), the fence (by the chop shop's door), `aimedAt`, tempers (comply 65%, run 25%, draw 10%,
  by the NPC's key), wallets and tills by the day, the bag's rate, the lockpick's pins and sweet spot by rank, the
  hotwire, the orders (kinds, colours' names, pay by `condition` of the car's damage), the fence's cut (15%), XP. The
  chop shop: grounds.ts `CHOP_SHOP`, a salvage yard's shut shed cut into the woods east of the farm's
  pasture (`chopshop`, anchored; first placed inside the cow pen's fence, moved out in the live check), its yard, a
  "Salvage track" on from the farm lane between the paddock and the pasture (Grounds hashes updated). Bank log: `robbed`, `fence`.
- **Server** (`apps/world-server/src/features/crime.ts`): a gun out and aimed at someone 0.7 s — a player is told
  (`crime:aimed`; H puts their hands up, the law's own), a townsperson reacts by temper (hands up 20 s; runs; or draws
  and fires three shots, `crime:npcshot`, then runs). `crime:take` near one with hands up: a player's cash on hand up
  to §500 (their Bank log: "Held up", by whom), an NPC's wallet of the day once. A clerk at work at a till (cashier,
  clerk, bartender, cook, barista; not the law's, the clinic's, the HQ's, the hall's) held up: the bag fills §30 a
  second while you stay within 7 m, up to 40 s or the till's cash of the day. Hold-ups and robberies go through the
  law (plan 146) with the victim's own `alarm`: their report once let go (a clerk's alarm 8 s on) — a witness the thief
  beside them can't stop. Takings are **hot** (room memory): booked or downed, gone; the fence (Dino) makes them clean
  cash less 15%. Cars to order (rank 2): three on the contact's list (`crime:board`), the town's own cars with a home,
  no role, nobody's; taken one at a time, 20 min; locked to all till picked (`crime:locked` → the lockpick game →
  `crime:pick`, a break-in for the law), hotwired (`crime:wire`); stopped in the chop shop's yard at the wheel: paid in
  cash by condition (under a third: nothing), the car chopped — home again, made new (cars.ts `carSeat.chop`).
  `jobs.done` takes `cash` now (crimes pay cash in hand, plan 144 F2). NPC acts: `hands`, `fill`, `draw`. The
  contact (Nico) and the fence (Dino) are the plan's own NPCs. `Npc.level` is int16 now (town storeys run past 127).
- **Client** (a background agent): `world/crime.ts` (messages, the E prompts — take their cash, clean at the fence),
  `crime-math.ts` (+ test), `lockpick.ts` (+ test) and `LockpickPanel.tsx` (pins by rank; mouse or A/D, hold Space to
  turn; three picks; Esc), `crime-keys.ts` (hold F to hotwire: no throttle till then), `LampCrime.tsx` (the gun-on-you
  card, the bag meter, "§ HOT" under the money, the order card, the hotwire ring), the burner in the Jobs app
  (`screens/crime.tsx`: hot cash, the orders, the contact, the fence), NPC poses (hands up, filling the bag with a
  sack on the counter, a revolver drawn) and their shots (flash, tracer, sound).
- **Tests:** `apps/world-server/src/crime.test.ts` (5: a player held up and fenced; a townsperson held up, their call,
  caught; one who draws; a till's bag; a car to order end to end).

- **Live check** (12-02, as Bia on the prod build): hired at Nico upstairs in the Bar; the shed, its roll-up door and
  Dino render in the clearing; a revolver on Inês and on Ben (comply): hands up, "E Take their cash · Ben" → §142 hot
  ("§142 HOT" under the money), Ben's call once his hands came down (★★★ on the board); cleaned at Dino: §121 (15%
  kept); the burner in the Jobs app (hot cash, the fence's way, orders from rank 2, the contact). Fixed in the check:
  - the chop shop stood **inside the farm's cow pasture** (its pen, animals/habitat.ts `FARM_PENS`, isn't in the
    Grounds): moved into the woods east of it (x 514–530), the track rerouted between the paddock and the pasture;
  - the shades downed Bia at the yard at dusk: the shed and yard are now kept clear of nests (dark/nests.ts
    `nearChop`, 24 m, campus and far nests both);
  - **the aim missed by 26°**: a body aiming stands bladed (Player.yaw = look + AIM_BLADE, shared beam.ts) — the
    server's aim test now takes the blade off (the tests had sent an unbladed yaw, so they passed);
  - the lamp's help box named the nearest person ("Ben · E Talk") over the take prompt E actually does: prompts E
    takes first (law, load, crime, lockpick, ATM, job desk) are named over the things in reach (LampPrompt `own`).
  Not checked live: a till robbery's bag, the lockpick and hotwire, a car to order (all in crime.test). Seen, plan 146's:
  officers on Main Street cuff a hold-up within seconds of the aim (they witness it); the Jobs app shows the police
  board to everyone (146's choice). Bia ends with §69 cash (the fenced §121 less two downs' drops), no job, no stars.

### Double-check, 2026-12-02 (after 149)
- Fixed: a player's cash taken only with a gun out, by no officer, once a pair in 30 min; the aim test sees walls
  (room.sight) and skips on-duty officers; the "draw" temper is a hold-up crime too; `crime:wire` only for one's own
  order's car; a dropped or lapsed order forgets its picked/wired car; the car-order toast says what was paid.
- Left: dead code (crime:rob, TAKE_MS, CrimeHooks.hot); the order's `where` English only.
