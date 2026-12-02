# Plan 147 — Criminoso: hold-ups, robberies, car theft, heists

Asked 2026-12-02 (with plan 144): "Criminoso".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one.** Needs plan 144 (money) and plan 146 (the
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

Nothing built yet.
