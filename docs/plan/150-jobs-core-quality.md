# Plan 150 — Money and jobs, done well: safe money, ranks worth having, places with people

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". The first of plans 150–155 (one per job; this one is the shared core of
plan 144). Its phase 0 (Portuguese toasts) is what every later plan uses.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through.

## Where we are, from the code (audit 2026-12-02)

- **A lost API answer can pay twice**: `Money::change` has no operation id; a timeout after the commit returns null,
  a cash pickup puts the bundle back (`money.ts`), `jobs.done` reports 0 though paid.
- **Ranks are flat**: +10% a rank, rank 5 = ×1.4; F9a's "a perk at each" never made (`JobDef` has titles only).
- **`done()` saves + sends every call**: a builder's busy build PUTs the jobs per piece.
- **Duty rules disagree**: `done()` pays hired-but-off-duty, detective paid off duty, others need duty; duty
  survives a logout (arrive at the square on duty as police).
- **Quit is one tap** (with police's fired cooldown); the rank bonus result unchecked (banner shows it anyway);
  dropped cash that expires or is lost in a restart is gone, owner never told; no pay/XP breakdown, no "today's pay";
  zero-pay XP (felling, sawing, crime) gives no feedback.
- **Objects**: the ATM is ten vertex-coloured boxes (`tp/town3d.ts`); the cash bundle two boxes (`tp/items3d.ts`);
  the clinic isn't in `FURNISHED` — generic boxes; no hiring sign/board at any job place; no bank counter (F2a
  promised one).
- **UI**: every server toast English (jobs.ts, money.ts — and every job's feature); promotion shown twice (English
  toast + PROMOTED banner); wake text says "the office" (`dark/strings.ts`) and the clinic fee is silent; the
  statement shows raw codes (`build`, `build:back`, `shop:*`, `builder:post*`, `case:<id>`, `arrest:<name>`, "from
  X"); the money counter sums cash+bank (an ATM move shows nothing), deltas overwrite, no reason, no count-up; no
  route to the HQ; PT "Sair" for quit next to "Sair de serviço"; Jobs app thin (no XP numbers, next rank, pay
  today); nobody sees who's on duty; the Economy page has multipliers only.
- **Sound/acts**: none — pay, ATM, cash pickup, promotion, hire; no ATM act; waking is a 1.8 s overlay.
- **NPCs**: no dispatcher at the depot window, nobody at the station's front desk, nobody at the clinic, no teller.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Duty after a logout | **a** off duty on leaving for good · b kept |
| F2 | What the ATM opens | **a** its own screen at the machine · b the phone's Bank |
| F3 | Pay by rank | **a** +0/15/30/50/80% · b +10% a rank |
| F4 | The bank's counter | **a** a teller window in the Town hall with a teller NPC · b drop it |
| F5 | Dropped cash nobody took | **a** back to the owner's bank on expiry or restart, logged · b gone |
| F6 | Portuguese for server messages | **a** a shared toast `{text, pt}` (the client picks) used by every job · b a client table of keys |

## Guardrails

- API money: the op id is unique in `money_logs`; a repeat returns the first result; Pest in-memory sqlite only
  (`api-tests-dev-db`).
- Player is at 64/64 Colyseus fields: a duty glyph reads `Player.jobs`, no new field.
- New sounds CC0, listed in `sources.json` (plan 75).
- New furniture native at true scale (plan 67); the clinic layout like `STATION_LAYOUT`.

## The phases

0. **Portuguese for the server's words (F6a).** `toast` takes `pt?`; a `say(p, en, pt)` helper per feature; jobs.ts
   and money.ts toasts in both; the double promotion toast dropped; `whyName` names every why (and a test that every
   literal why passed to change/charge has a name); details localized; the wake text names the clinic and the fee;
   "Pedir demissão".
1. **Money safety.** Op ids end to end (world → API, unique index, repeat → first result); the bonus result
   checked; job saves batched (~2 s, flushed on leave); F5a expired/lost cash back to the owner's bank, told.
2. **Duty and ranks.** F1a off duty on leaving; one rule: pay needs duty (detective too); F3a curve; perks per rank
   (`perks: [en,pt][]` per job, from each job's plan); confirm on quit.
3. **The HUD and the Jobs app.** The counter: per-side deltas stacked in the window, a short reason, a count-up; XP
   chips for zero-pay XP; the Jobs app: XP numbers, next rank + perk, today's and lifetime pay; the HQ waypoint;
   a duty glyph on name tags.
4. **Things.** The ATM (bezel, lit screen, keypad, backlit top) and the cash wad as native pieces; the clinic layout
   (reception, chairs, first-aid cabinet, water cooler + new exam bed, curtain screen, medicine cabinet); hiring
   signs/boards at each job place.
5. **The ATM (F2a).** Its own screen at the machine (face it, type, notes out); beeps and the note dispenser.
6. **People at the places.** Default cast placements: the depot's dispatcher, the station's desk sergeant, the
   clinic's receptionist and nurse (a new role), the teller (F4a: a teller window in the Town hall); hiring by
   talking to them.
7. **Sound and acts.** CC0: pay chime, cash pickup, promotion sting, hire stamp, clinic monitor on waking; waking:
   step out of the clinic's door.
8. **The Economy page.** Base rates per job and a money-flow summary (paid per job today, in circulation).
9. **Checks.** Pest: op id repeat, concurrent pays, `Economy::clean` = shared defaults; world-server: a multi-rank
   jump pays the summed bonus, fired cooldown, two tabs, bundle expiry → bank, batched saves; client: the counter
   stacks deltas.

## Progress

Built 2026-12-02, all phases, straight through (forks all recommended). Not committed.

- **0 Portuguese.** jobs.ts + money.ts toasts `bi(en, pt)`; the promotion toast gone (the PROMOTED banner only, its
  bonus the one paid); `whyName` names every why (shared `jobs.ts` WHYS: admin, atm, drop, drop:back, found, clinic,
  robbed, fence, build, build:back, builder:post(:back), shop:/pay:/rank:) + `detailName` (case:, arrest:, "from X",
  "§n hot"); `apps/world-server/src/whys.test.ts` reads every literal why passed to change/charge in features/ and
  checks it has a name. Wake text names the clinic + its fee (`dark/strings.ts`, `dark:awake {fee}` from
  survival.ts — what they had of it). "Pedir demissão" (`i18n-phone.ts`).
- **1 Money safety.** Op ids end to end: `money.ts` gives each change a UUID, retries network errors twice with the
  same op (`YUTOPIA_MONEY_RETRY_MS`); API `money_logs.op` unique (migration
  `2026_12_02_000002_money_log_op_ids.php` — not run on the dev DB), `Money::change` returns the first result on a
  repeat (`repeat: true`), another user's op refused. Bonus result checked (`jobs:rank` carries what was paid). Job
  saves batched (2 s; flushed on leave, dispose, hire/quit/fire/duty/rank). F5a: a bundle nobody took goes back to
  its owner's bank (`drop:back`, told) on expiry and on a graceful dispose (`room.closing` awaited in onDispose).
- **2 Duty and ranks.** F1a off duty on leaving for good (last tab) and on load; `done()` pays only on duty (all
  jobs); F3a `RANK_PAY` 0/15/30/50/80%; `bonusFor` sums every rank passed; `perks` per rank per job (from each
  job's plan); quit asks first (Jobs app).
- **3 HUD + Jobs app.** `world/money-feed.ts`: a line per side moved, short reason, stacked newest first (5, 6 s),
  count-up on the totals (`LampHud.tsx` MoneyLine, `lamp.css`); `jobs:xp` → XP chips for zero-pay XP. Jobs app
  (`phone/screens/money.tsx`): XP numbers, next rank + its pay % + perk, today's/lifetime pay (API `pay` by job), the
  HQ waypoint; statement via `detailName`. Duty glyph on name tags from `Player.jobs` (T/P/B/D, never criminal —
  `tp/parts/tags.ts`), no new field.
- **4 Things.** ATM rebuilt (`tp/town3d.ts` atm: chamfered cabinet, bezel + 8 buttons, tilted 4×3 keypad + 3,
  card/receipt slots, shutter, wall plate) + `atmFaces` lit screen/backlit name (`grounds3d.ts`, emissive, no
  lights); cash wad (`tp/items3d.ts`). Clinic layout `CLINIC_LAYOUT` in FURNISHED (reception, 6 waiting chairs,
  nurse's desk, 3 exam bays with screens, cooler, plant, filing, medicine + first-aid cabinets), `fitsGone` drops
  plan 112's generic fits on worlds laid before (`spaces.ts` layoutAdditions/isFitOf, WorldRoom). New pieces
  exam_bed, curtain_screen, medicine_cabinet (shared + client `fam/office2.ts`, shop.ts). Hiring signs at each
  place (`tp/hiring3d.ts`, view.ts hiringFrame; the criminal's says "ASK INSIDE").
- **5 ATM (F2a).** `components/hud/AtmScreen.tsx` (panel "atm"): menu, take out (20…500/other), put in (all/other),
  balance, keypad + keyboard, notes out; closes on walking off/Esc; key beeps + dispenser.
- **6 People at the places.** `features/job-folk.ts`: Marta the dispatcher at the depot window, Sgt. Duarte behind
  the station's counter, Leonor the clinic receptionist (sat; named Inês till the 12-03 review — the town has an Inês), Clara the nurse (new role: her desk ↔ a bay, round the
  screens), Sr. Abreu the teller. F4a: a teller window (street thing `teller`, a kiosk against the Town hall's
  front: `grounds.ts` STREET `street:teller:hall`, `grounds-things.ts`, `shapes/grounds.ts`, `town3d.ts` teller +
  `tellerSign`) — moves money as an ATM (`cashReach`), same screen. Each greets whoever comes up (90 s apart; by
  hired or not). Hiring by talking: the desk prompt reads "Ask for work · X" till hired and sends `jobs:hire`; the
  dispatcher/sergeant say so (`hooks.hired`).
- **7 Sound and acts.** `world/jobs-sound.ts` synthesized: pay chime, cash riffle, promotion sting, hire stamp,
  clinic monitor (on waking), ATM keys + dispenser, XP tick. Waking: inside the clinic, just in from its door
  (`WorldRoom.clinicSpot`, `wokeAt`), the receptionist sees you out — you step out yourself.
- **8 Economy page.** `app/admin/economy/rates.ts` base rates read from each job's shared numbers (transport
  priceOf per kind at 1 km, a star, a car to order, contracts/pieces/planks, a case) at rank 1 and 5 × the pay set;
  the flow (API `ledger.flow`: paid per job today/in all, cash/bank out there, in/out today without ATM moves).
- **9 Checks.** Pest `MoneyTest` 8 pass (129 assertions: op repeat, many pays with retries + pay by job,
  `Economy::clean(defaults) == defaults` vs `tests/Fixtures/economy-defaults.json` + flow). world-server
  `money.test.ts` 11/11 (two-rank jump + curve + chip + PT, fired, batched saves, two tabs F1a, bundle → bank F5a,
  waking inside the clinic, the places' people + teller), `whys.test.ts` 1/1; the duty rule's callers and neighbours green: transport 9/9, law 6/6, crime 9/9, builder 6/6,
  detective 2/2, down 8/8, dark 7/7, npc-life 6/6. Shared: jobs/grounds-things/keys/
  bus-shelter/spaces 33/33, furnishings 3/3, grounds-edits 6/6 (hashes moved for the teller: things, solids, walk).
  Client: `money-feed.test.ts` 1/1 (the counter stacks deltas), street-bounds + shop + office2 39/39. tsc clean
  (world-server, client).

Left:
- Bundles lost in a crash (not a graceful dispose) still gone — only restarts give back.
- Wanted CC0 recordings to replace the synthesized: till chime, notes riffle, brass sting, rubber stamp, monitor
  beep, ATM keypad + note dispenser (and `sources.json` lines then).
- The waking act is a spot, not an animation: no get-up-from-a-bed clip in the plan 137 library.
- The places' people are the plan's own NPCs (like the law's officers), not cast entries: God mode can't edit them.
  The detective's HQ reception, the builders' foreman and the crime's contact speak their own (their plans).
- `grounds-town.test` red on chunks 8,-13 / 8,-12 / 9,-12 (the builders' yard area): another plan's, not this one.
