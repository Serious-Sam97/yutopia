# Plan 153 — Criminal, done well: a hold-up that holds, a bag that fills, a yard that's a yard

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". One of plans 150–155 (one per job). Builds on plan 147. Burglary and
heists stay their own later plan.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through.

## Where we are, from the code (audit 2026-12-02)

- **Bug: anyone can pick and drive off a car someone else ordered** — `lockedTo` locks it to everyone, `crime:pick`
  checks `o.uid > 0` not the taker, and the client marks the hotwire done though the server refuses.
- **Bug: a failed take blocks the pair 30 min** — `robbedAt` set before the hands-up/down check.
- **The hold-up doesn't hold**: hands up 20 s whatever the robber does; the NPC faces where they first stood.
- **Taking the cash is instant** (`TAKE_MS` dead); **the bag fills with the gun holstered**; the clerk goes straight
  back to work after.
- **A drawing townsperson shoots through walls**; **a runner never phones**; **tempers never change** (keyed on the
  NPC only).
- **The hotwire is a flat 3 s ring**; **a failed lockpick costs nothing**; the break-in reported on success only.
- **The chop shop makes the car vanish**; no live condition on the order card; the safehouse change never built.
- **Objects**: the bag a 10-sided cylinder in one colour, same size empty or full; no cash bundles; the lockpick a
  flat SVG; the burner no object; the chop shop yard a shell + sign; Dino alone in the snow all hours.
- **PT**: every crime.ts toast English; the order's `where` and the alarm's building English.
- **Sound/acts**: no hands-up flinch or line; no till/rustle; lock clicks are blips; no shop bell; the gun-on-you
  warning a synthesized knock.
- **NPCs**: Nico and Dino are statues; other customers don't react.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | The loot sack | **a** visible, carried in the left hand via `Player.held` "sack" (exempt in held.ts) · b a number only |
| F2 | The lockpick view | **a** the restyled 2D close-up + the robber kneeling at the door in the world · b a 3D close-up |
| F3 | Picks as an item | **a** free picks per try, a failure sets off the car's alarm · b a pick set bought, used up |
| F4 | The fence | **a** a flat 15% cut, Dino refuses while you have stars · b the cut grows with heat |
| F5 | The safehouse change | **a** a change at your own wardrobe, no officer seeing you, drops one star · b clears all · c not built |
| F6 | Hot cash over restarts | **a** room memory, a toast on joining that it was lost · b stored in the API |

## Guardrails

- No new Player field (64/64); "sack" held → shared `HELD` (`held-sweep-clears-unknown`).
- Aim and draws use `room.sight` (the law's own sight).
- NPC looks/lines under 255 bytes via `wire()`; lines EN+PT as `biOf`.
- Toasts through plan 150's `{text, pt}`.

## The phases

0. **Bugs + clean-up.** Only the order's taker gets the lockpick (anyone else: locked, the car's alarm); the client
   only marks the wire on the server's word; `robbedAt` set after the money moves; draw shots need sight; a runner
   phones once out of sight; dead code (`crime:rob`, `CrimeHooks.hot`) gone; tests for each.
1. **Portuguese.** crime.ts toasts EN+PT; the order's `where` and alarm building by key, named on the client.
2. **The hold-up.** The NPC turns to the holder each think; let go early (holder >12 m or the gun away 3 s) → runs
   and phones; tempers by the day and the situation (gun size, distance, night, friends near); the 1.2 s handover
   (`TAKE_MS`: reach into a pocket, hold out a wad, cancelled if the robber steps off); the cash prop; a flinch and a
   line ("Calma, calma!").
3. **The robbery.** Bag rate by aim (full aimed, half out, none holstered); a "police ~Ns" estimate on the bag card;
   F1a the sack prop scaling with the share, wads arcing in; the clerk ducks behind the counter after; customers in
   sight duck; the shop's bell for its alarm; till and rustle sounds.
4. **Locks.** The lockpick restyled (brass plug, pins lifting, a hook pick, an L tension wrench); recorded clicks,
   strain creak, snap, turn; the kneel act with a pick prop (F2a); F3a alarm on a failed pick; `crime:picking` reports
   the break-in at the start; the hotwire in three beats (strip, two coughs, catch; letting go sparks and drops back).
5. **The chop shop.** Yard dressing (tyre stacks, drums, an engine hoist, a hulk, chain-link and gate, a floodlight,
   2–3 wrecked shells); delivery: the roll-up opens, Dino walks round ~3 s, says the %, the car's pulled in, the door
   shuts; the car's live condition on the order card.
6. **Presence.** Nico seated with the phone, Dino at a fire barrel (fire pit, folding table, stool, work lamp),
   counting cash when you clean money; barks; the burner as a black candybar phone prop; orders as a text thread;
   rank-1 tips (today's fattest till, a mark with a fat wallet); the gun-on-you heartbeat + red vignette; F4a fence.
7. **Getting away (F5a)** and F6a's join toast.
8. **Checks.** Server tests (non-taker never locked/picks, failed take keeps the window, draws blocked by walls,
   early let-go, bag rate when holstered, bag stops when downed); client (hotwire stages, sack scale); a localized
   e2e on a prod build: an NPC hold-up + take, the lockpick setting a pin by keyboard.

## Progress

**All phases (0–8) built 2026-12-02, straight through, forks all "a". Not committed. Not checked live or by eye.**

- **0 Bugs + clean-up.** Only the order's taker gets the lockpick: `room.crime.lock(obj, p)` answers "pick" (the
  taker, so `crime:locked`) or "shut" (anyone else, so the car's alarm via `carSeat.alarm`). `crime:pick` is refused
  to anyone but the taker. The client's hotwire stays dead until the server's `wired` says so (crime-keys.ts `asked`,
  retried after 2.5 s). `robbedAt` is set only after the money moves. Draw shots need `room.sight` and have an
  `until`. A runner phones once out of sight. `crime:rob`, `CrimeHooks.hot` and `lockedTo` are gone.
- **1 Portuguese.** Every crime toast goes through `bi(en, pt)` and every NPC line through `biOf`. The order's
  `where` is now just the building's name. The robbery alarm's building is named through biOf. police.tsx splits the
  bilingual `by` on `\x1f`.
- **2 The hold-up.** The NPC faces the holder each think (`npcMind.face`). It is let go early when the holder is more
  than `LET_GO.far` (12 m) away or the gun has been away for `LET_GO.away` (3 s); then it runs and phones. Tempers
  come from `temperFor(key, day, situation)`: gun size (`BIG_GUNS`), distance, night, friends near. The 1.2 s
  handover (`TAKE_MS`) uses the NPC act "wad" and is cancelled if the robber steps off (`TAKE_SLACK`). There is a
  wad prop, a flinch, and lines (`HANDS_LINES`).
- **3 The robbery.** The bag rate follows the aim (`bagRate`: full when aimed, half with the gun out, none when
  holstered). The bag card shows a "police ~Ns" estimate (`policeEta`). The F1a sack is `Player.held` "sack" (in
  shared HELD) with the § amount in heldAt, carried in the left hand; it scales with `sackFill`, and wads arc into
  it. The clerk says a line and ducks after (`npcMind.duck`), and customers in sight duck too. The shop's bell is
  broadcast as `crime:bell` and rings repeatedly, quieter with distance. There are till and rustle sounds.
- **4 Locks.** LockpickPanel is restyled: pin stacks, a brass plug, a hook pick, an L wrench, strain creak, set
  click, snap, turn. When it closes after a loss it sends `crime:pickfail`, which sets off the car's alarm (F3a); any
  other close sends `gaveUp`. `crime:picking` reports the break-in at the start and sets busy "picklock" (a kneel
  pose in motion.ts, with picks in the hand). The hotwire has three beats (`HOTWIRE_BEATS`): strip, two coughs,
  catch. Letting go sparks and drops back to the start of the beat.
- **5 The chop shop.** tp/crime3d.ts (`Crime3`, a lazy chunk loaded near the yard) dresses the yard: tyre stacks,
  drums, an engine hoist, a hulk, chain-link and a gate, a floodlight, wrecked shells. It also builds Dino's corner
  and a roll-up door that opens with the fence's act "open". Delivery goes in stages, `DELIVER` look → pull → shut:
  Dino walks round the car and says the %, the car is slid inside (`carSeat.place` to `CHOP_INSIDE`), you are paid,
  and then it is chopped. The order card shows the car's live condition and the stage.
- **6 Presence.** Nico sits with his phone (act "text") when a seat is found near the contact. Dino is at his corner
  and counts cash (act "count") when you clean money. Both have barks (`NICO_BARKS`, `DINO_BARKS`). The burner is a
  black candybar phone prop (`crime:burner` swaps the phone case). Orders read as a text thread on the phone. Rank-1
  tips name today's fattest till and a mark with a fat wallet. With a gun on you there is a heartbeat and a red
  vignette (`.l-crime-vignette`). F4a: Dino refuses while you have stars.
- **7 Getting away.** F5a: a change at your own wardrobe (wardrobe busy, look changed, standing on your own lot) calls
  `law.ease(p, 1)`, which drops one star. It is refused if an officer saw you within `2500*T` ms. F6a: a
  localStorage hot-cash note gives a "lost over the restart" toast on the first message after joining. Join always
  syncs.
- **8 Checks.** Server `crime.test.ts` passes 9/9. That covers the 5 old tests, extended with ease, the fence
  refusing and the delivery stages, plus 4 new ones: a non-taker is locked, gets the alarm and has the pick refused,
  and pickfail sounds the alarm; a failed take keeps the window, and sack heldAt is checked; a draw holds fire with
  no sight, and an early let-go leads to a flee; with the gun holstered the bag rate is 0, the eta is set, and when
  the robber is downed the bag and hot cash are gone. Client: crime-math.test 7/7 and the new crime-keys.test 2/2
  (hotwire beats, spark drop-back, dead till the server's word); sackFill is covered in crime-math. Shared held +
  inventory tests 27/27. The e2e `apps/client/e2e/criminal-quality.spec.ts` (lockpick by keyboard, then Esc) is
  written but **not run**.

**Left:**
- Run the e2e on a prod build (:3107). It was not run here because of the shared dev world. An NPC hold-up + take
  e2e is not written; the server test covers it.
- Sounds: nothing was downloaded. The sounds reuse guns/cars samples (pin set = revolver cylinder at pitch, snap =
  dry fire, turn = bolt, coughs = a cut car start) and synthesize the rest. Still wanted as real recordings: lock
  clicks, a shop bell, a till, a cloth rustle, a heartbeat.
- The 3D art (sack, wad, picks, burner, yard, Dino's corner, roll-up door) is procedural. There are no Blender GLBs
  yet.
- The delivered car slides into a dark plane behind the roll-up, not into a real interior.
- Nico sits only if a seat is found near CONTACT; otherwise he stands texting.
- An NPC clerk's sack fills by time held, not by the till's actual share.
- "Your own wardrobe" is judged by standing within your home lot.
- Burglary and heists remain their own plan.
