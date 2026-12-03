# Plan 144 — the jobs: money, hiring, the city

Asked 2026-12-02:

> Next big feature were gonna work on!
>
> JOBS
>
> Lets think on some cool jobs that will give the player some money
>
> I have some in mind
>
> * Transport (A lot of kinds, food or even transport cargo on car)
> * Policia
> * Criminoso
> * Construtor (Poder quebrar madeira e construir casas)
> * Detetive (Unico que irá usar o office, nesse aqui vamos mudar o spawn padrao para a cidade)
>
> For each job, its own plan

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one.** As recommended except F4 and F6:
- **F1a** §;
- **F2a** cash + bank (pay into the bank; cash on you; ATMs + the bank's counter);
- **F3a** going down drops 25% of the cash on you as a pickup; the bank safe;
- **F4b (not a): any number of jobs at once.**
  - **F4.1b: on duty in all of them together** — every held job's tasks are open at the same time;
  - **F4.2a: not Police and Criminal both** — hired as one, the other won't hire you; quit one to take the other;
- **F5a** hired at each job's place; quit from the phone;
- **F6 — the user: "It will on the future! but not right now."** Nothing costs money yet: no prices on lots, cars,
  the catalog, food, repairs or ammo in this plan. Money is earned and kept; spending comes in a later plan. (So no
  start sum for now either.)
- **F7a** the town square; a home lot's owner arrives at home; your own picked spot first;
- **F8a** wake at a clinic placed on Main Street, **free for now** (a fee comes with prices);
- **F9a** 5 ranks a job, XP, a bonus and a perk at each;
- **F10a** straight through, the user tests at the end.
- **Added from plan 148 F2 (the user): "We will add all these options about costs and money on the admin panel so I
  have control."** → a new phase 3b: the admin panel's **Economy** page — every job's pay rates, rank bonuses, and
  every cost/price (build materials, § per piece, fines, the clinic fee, later the shop prices), each with an on/off,
  **all costs off by default**. Settings kept in the API, read by the server live (no restart).

This plan is the ground the five jobs stand on: **money**, **how a job is taken**, **pay and ranks**, **what money
buys** and **the city as the place you arrive**. Each job is its own plan after it:

| Plan | Job | Needs |
|---|---|---|
| 144 | **the jobs** (this one): money, hiring, pay, ranks, prices, the city spawn | — |
| 145 | **Transport**: food, parcels, cargo, taxi, the bus | 144 |
| 146 | **Polícia**: the law (crimes, wanted stars, arrest, jail) and the police job | 144 |
| 147 | **Criminoso**: hold-ups, robberies, car theft, heists | 144, 146 |
| 148 | **Construtor**: wood from the trees, building and breaking houses on contract | 144 |
| 149 | **Detetive**: mysteries and monsters (the dark, Vortex), the HQ as the agency | 144 |
| later | **Melee** (the user, 147 F7): hand combat — fists, knife, bat, the police baton | — |
| later | **Burglary and heists** (147 F1b) | 146, 147 |

The order to build: 144 first, then 145 (it stands alone and proves pay), 146 → 147 (they need each other: crime
needs police to matter, police need crime to chase), 148, 149.

## Where we are, from the code

- **No money anywhere.** `catalog.ts:75` `price?: number` — "none yet — the town has no money"; `car/repair.ts:8`
  "the garage's is free"; the build view's shop (`hud/build/shop.ts:792`, `Catalog.tsx`) already draws `§{price}`
  when an entry has one (plan 124 F7 "price-ready"). Home lots are claimed free at their For Sale sign
  (`features/homes.ts:94`). Strike Park has its own round money (`strike/match.ts`), local to a match.
- **The API** keeps a person's things in `Survivor` (`STACKS`, 16 pack places, weapons) and their arrival in `Spawn`
  / `LastSpot`; no balance column anywhere.
- **The Player schema** is at its limit (62–64 of 64 by two counts; `schema.test.ts`). A job, a rank, on-duty and a
  balance can't each be a field: they're folded into one, or kept server-side and sent privately (as Vortex's tape
  is, `vortex.ts:199`).
- **Arrival.** `WorldRoom.ts:850-878`: where you left (`LastSpot`), else your own picked spot (`features/arrival.ts`,
  `Spawn`), else `homeSpot()` = the studio map's `spawn` (6.5, 28.5) — **the HQ's Lobby**. Being downed and not
  revived wakes you "at the office arrival point" too (`survival.ts:881`).
- **The town** (`grounds.ts:765-805`): Gas station, Diner, Market, Bar, Hardware, Motors (the car dealer,
  `DealerPanel.tsx`), Post office, Hotel, Bakery, Town hall, Laundromat, Bookshop, Church, the farm, the square
  (`PLAZA`). Plan 110's kinds that God mode can place but the town doesn't have: office, school, **police**, fire,
  **clinic**, library, garage, cornershop, apartments (insides furnished by plan 112: police has counters, desks, a
  cell, lockers; the clinic a counter, chairs, exam beds).
- **NPCs already work** (`npc/mind.ts:67-93`, `npc/places.ts:16-26`): barista, bartender, cook, waiter, cashier,
  clerk, librarian, cleaner, guard, at counters, tills and desks, on shifts. A player's job reuses that vocabulary.
- **The phone** (`phone/screens/home.tsx`): phone, messages, camera, gallery, contacts, vortex, store, maps,
  settings; store apps in `PhoneSettings.installed`. No wallet, no jobs.

## What we take from the games

- **GTA Online**: cash on you and money in the bank; cash can be lost (dropped when you go down, taken in a
  hold-up), the bank can't. ATMs. The money counter fades in top-right when it changes (`+§120`). Jobs pay on
  completion with a breakdown.
- **GTA San Andreas**: job levels — taxi, paramedic, vigilante, firefighter each have levels; reaching one pays a
  bonus and unlocks a perk (taxi level 50: nitro on taxis).
- **The Sims 3**: a career is a building you go to and a level ladder with a title and a wage per level; you're
  hired at the place (or by phone/newspaper) and can quit any time.
- **RDR2**: the honour of what you do follows you — a lawman who shoots innocents loses the badge.

## The idea

1. **Money (§).** Every person has a **wallet** (cash on you) and a **bank** account, kept by the API, changed only
   by the server. Pay goes to the bank; shops take cash or card. Going down drops a part of your cash as a pickup
   others can take (F3). The HUD shows the money GTA-style when it changes; the phone gets a **Bank** app.
2. **Taking a job.** Any number of jobs at once, all on duty together (F4b) — except Police and Criminal on the
   same person (F4.2a). You're hired **at the job's own place** (F5): the police station's desk, the depot, the
   sawmill/yard, the HQ for detectives, a contact in the bar's back room for crime. There you go **on duty** (a
   locker puts on the uniform, when the job has one) and **off duty**. Quit any time from the phone.
3. **The Jobs app** on the phone: your job, rank, the next rank's progress, today's pay, your tasks (each job plan
   fills its own screen), and every job's place on the map for those not hired yet.
4. **Pay and ranks.** Paid per task done, by the server, with a breakdown (base, time, condition, tip). A job's XP
   raises its **rank** (5 per job, SA/Sims-style): more pay a task, a bonus on reaching it, perks each job plan names.
5. **What money buys** (F6): **nothing yet** — the user: prices come in the future, not now. Everything free today
   stays free; the catalog's `price` stays unset.
6. **The city is where you arrive** (F7). The default arrival moves from the HQ Lobby to the town. The HQ becomes
   the detectives' (plan 149).
7. **Where you wake** (F8) when downed and not revived: the town's clinic, free for now.

## Forks

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | The money's name | **a** § (the build catalog already draws it; "simoleons"-like, a game's own money) · **b** R$ · **c** $ |
| F2 | Cash and bank | **a** both (GTA Online): pay into the bank, cash on you for hold-ups and drops, ATMs + the bank's counter to move it · **b** one balance, nothing to lose |
| F3 | Going down | **a** a part of the cash on you (25%) dropped as a pickup anyone can take; the bank safe · **b** nothing lost |
| F4 | How many jobs | **a** one at a time; switching keeps your ranks in the old one · **b** any number at once |
| F5 | Where you're hired | **a** at each job's place (Sims 3 / SA: walk in, talk to the desk); on/off duty there; quit from the phone · **b** a job centre at the town hall for all of them · **c** anywhere from the phone |
| F6 | What money buys | **a** prices on lots, cars, the build catalog, food/drink, repairs, ammo/guns; everyone starts with §5,000 (tunable); owned things stay · **b** only new things cost (jobs' gear), the rest stays free · **c** nothing yet: money is a score |
| F7 | The new arrival | **a** the town square; a home lot's owner arrives at home; your own picked spot still wins · **b** the town square for all · **c** at your job's place when on duty, else the square |
| F8 | Downed, not revived | **a** wake at the town's clinic (a clinic placed on Main Street, plan 110 kind), a small fee (§100 or what you have) · **b** wake at the town square, free |
| F9 | Ranks | **a** 5 a job, XP per task, a bonus and a perk at each · **b** no ranks: flat pay |
| F10 | How it's built | **a** straight through, no sign-offs, the user tests at the end · **b** a sign-off after money + HUD (phases 0–3) |

## Guardrails

- **The server pays.** No client message says "pay me"; every § moved is a server decision from what the server
  checked (a task's steps, a sale), logged (`money_log`: who, how much, why) so a bad payout can be undone.
  **No anticheat** still stands (2026-10-28): moves are taken as sent, so a teleporting cheat could finish a
  delivery early — accepted for friends; the log shows it.
- **The schema stays ≤ 64 fields.** What others must see (job + on duty + rank, for a uniform or a name tag) folds
  into one short string field (or an existing one); money is private and sent to its owner only.
- **255-byte strings** (`colyseus-255-byte-strings`).
- **New items** go in `Survivor::STACKS` too (`api-item-whitelist`), or saves drop them.
- **Admins** (Ana) get `mod:pay` / `mod:money` in the admin panel; admin powers gated by `Player.admin` (plan 48).
- **Strike Park's money stays its own.**
- **Tests**: Pest for the wallet (concurrent pays, no negative balance, the log); localized e2e only, on a prod build;
  back up the world snapshot before any spec using `enter()`.

## The phases

0. **The wallet in the API.** `wallets` (user, cash, bank) + `money_log`; internal routes `pay`, `charge`, `move`
   (cash ⇄ bank), atomic, never below zero; the start sum (F6) on first read. Pest tests.
1. **The server's money.** `features/money.ts`: `pay(uid, §, why)`, `charge`, `drop` (F3), the private `money`
   message to its owner; the admin's `mod:pay`.
2. **The HUD and the Bank app.** The GTA counter top-right (cash, bank on hover/Tab), `+§` / `−§` lines; the phone's
   Bank app (balance, last 30 moves); ATMs (a new catalog interactable) and the bank's counter.
3. **Jobs core.** `shared/jobs.ts`: the job list, ranks, XP, perks as data; hire / quit / on duty / off duty;
   `features/jobs.ts` holding each person's job server-side (API `job_ranks`), the folded schema field; the hiring
   desk act on an NPC clerk (or a desk with nobody) at a job's place; lockers that put a job's outfit on (plan 138
   outfits).
3b. **The Economy page** (admin only, plan 48): pay rates and rank bonuses per job; every cost (build materials and
   § per piece, jail fines, the clinic fee, shop prices) with an on/off, all off by default; kept in the API
   (`economy_settings`), pushed to the server on save.
4. **The Jobs app.** Your job, rank, progress, today's pay, the job plan's task screen; not hired: every job's place,
   a waypoint (the gold line).
5. ~~Prices~~ — not now (F6, the user). A later plan.
6. **The city arrival** (F7): `homeSpot()` moves to the town square on the land (not the studio map); home lots
   first; the bots too; the HQ's old arrival only for detectives on duty (plan 149).
7. **The clinic** (F8): a clinic placed on Main Street (plan 110 kind, plan 112 inside), the wake there, free.
8. **Checks.** Pest + world-server tests for every pay path and the drop; a localized e2e: hired into two jobs, on
   duty in both, paid, downed → cash dropped → picked up by another, woke at the clinic; police + criminal refused;
   the money log reads true.

## Progress

**2026-12-02 — built straight through (F10a), not committed; the user tests.**

- **0. The wallet in the API.** `wallets`, `money_logs` (every move: what, after, why, detail, by whom), `job_ranks`;
  `Services/Money` (one transaction, row-locked, refused whole when it would go below zero — 422), `Services/Economy`.
  Internal: `GET /internal/money/{user}` (wallet + jobs), `POST /internal/money`, `PUT /internal/jobs/{user}` (police +
  criminal both refused). Player: `GET /money` (the statement). Admin: `GET/PUT /admin/economy`, `GET /admin/money`
  (everyone, the log), `POST /admin/money/pay` (logged as an admin action, pushed to the world). Pest: MoneyTest, 5.
  No start sum: everyone starts at §0 (F6: nothing costs yet).
- **1. The server's money** — `features/money.ts`: a copy of each wallet while they're in, every change one at a time
  per person through the API (offline: in memory); `money` to its owner; going down drops 25% of the cash (the
  Economy's share) as a Drop of `cash` where they lie, its sum kept by the room, gone after 30 min or a restart;
  picked up with Use (`dark:pick`, Take all) into the picker's cash; the ATM (`money:atm`, within 2.2 m of one);
  `mod:pay` for admins.
- **2. The HUD and the Bank app.** The counter under the clock (green cash, the bank, `+§`/`−§` what moved) for 6 s
  on each move and while the wheel's open; the phone's **Bank** app (cash, bank, the ATM's buttons when at one, the
  statement); three ATMs on Main Street's pavement (by the Market, the Hotel, the clinic — a street thing, God mode
  can move them), their prompt opens the Bank.
- **3. Jobs core** — `shared/jobs.ts` (the five, their ranks' titles en/pt, XP 0/100/300/700/1500, bonuses
  §250/500/1000/2500, pay +10% a rank, the Economy's shape and its safe reader) and `features/jobs.ts`: hire only at
  the job's place (on duty at once), on duty only there, off duty and quit anywhere (the rank kept), police and
  criminal never both; `Player.jobs` (63rd field) is what everyone sees; `room.jobs.done(p, job, base, xp)` is what
  each job's plan calls — pay into the bank by rank and the Economy's scale, a rank reached pays its bonus and shows
  GTA's big PROMOTED. Only the Detective has a place yet (the HQ reception, plan 149's agency); the others say "not
  hiring yet" till their plans build theirs. Job lockers/outfits: with each job's plan.
- **3b. The Economy page** — `/admin/economy`: each job's pay (×), rank bonuses (×), the drop (on, share), every
  cost with its own on/off — building (materials, § a piece, the builder's discount), jail fines, the clinic's fee,
  shop prices — all off; Save pushes it to the world at once. Everyone's money (richest first), the log (anyone's or
  one person's), Pay someone (a minus takes a bad payout back). Also: a Money card on the in-world admin People panel
  and the `pay <amount> [who]` command.
- **4. The Jobs app.** My jobs (rank, progress bar, on/off duty, quit), the town's (each one's place, Get hired at
  it, "not hiring yet", "not with the police job"), a waypoint for a place out on the land.
- **6. The city arrival.** Arriving (no picked spot of their own): in front of their home lot if they own one, else
  the town square (420, −393) on the land, at the ground's height. Bots still come in at the HQ. "Go to the arrival
  point" (`teleport spawn`) is still the HQ's — e2e's `enter()` uses it. The world-server's tests keep the HQ arrival
  (`YUTOPIA_ARRIVAL=home` in its test script). Left for plan 149: detectives on duty arriving at the HQ (their jobs
  are read after the arrival).
- **7. The clinic.** A brick clinic on Main Street's north side (x 478–498), walked into; someone downed and not got
  up wakes out of its door — free, unless an admin turns its fee on.
- **8. Checks.** world-server `money.test.ts` (5: town arrival on the ground, pay/ATM/never below zero, the drop
  picked up by another + waking at the clinic, hire/duty/done/rank bonus/quit, police+criminal); shared
  `jobs.test.ts` (4); schema, down, admin, survival suites green (one survival test timed out only when four files ran
  at once; alone it passes); the Grounds' hashes updated for the clinic and ATMs. Typecheck + Biome clean.
  Live on a prod build (apps/client/e2e/zz-money144.mts, no world swap, as Ana): paid → the counter; at the Market's
  ATM → its prompt → the Bank → §100 out; at the HQ reception → its prompt → the Jobs app → hired, on duty,
  `Player.jobs` "detective"; the Economy page with everyone and the log. Ana put back after (§0, not hired).

### Double-check, 2026-12-02 (after 149)
- Fixed: the Economy's build costs (scale, prices, refund) kept by the API's rules/clean (they were dropped on save); a
  wallet made race-safe (insertOrIgnore); the join's money read retried with backoff; `jobs.done` returns what was
  really paid (0 if the change failed) and callers tell that; job saves queued per person in order (a later save never
  lands first; a newer copy kept over a re-read); ATM "all" capped at ATM_MAX; the lamp's bank label in Portuguese.
- Left: no bank counter (the GTA counter shows cash only); `money:get`/`jobs:get` and `JobPlace.objectId` unused.
