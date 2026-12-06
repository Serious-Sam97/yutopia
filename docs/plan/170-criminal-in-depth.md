# Plan 170 — Criminoso, in depth

Asked 2026-12-05:

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5. Vamos criar um plano para cada um melhorando, otimizando
> TUDO, dando mais detalhes, melhorando as mecanicas! O goal here é melhorar e detalhar a experiencia que temos, todos
> estao muito rasos. Quando digo razo falo nos detalhes das coisas, jogabilidade das mecanicas etc... o que temos hoje
> deve ficar BOM

One plan a job: 168 Transport, 169 Polícia, **170 Criminoso**, 171 Construtor, 172 Detetive (167: the jobs' places in
God mode, apart). Decided for all five (2026-12-05): **what's shallow is remade** (a mechanic redesigned whole, with
its art, sound and motion — no systems around the jobs); **sounds are CC0 recordings** listed in `sources.json` (plan
75); **each act gets its own clip** (CC0 mocap where there is one, Blender where there isn't, hands on the things);
**five ranks stay**, each opening something; nothing costs (every fee and price an Economy setting, off); melee (the
knife), the burglary of homes and heists stay later plans — their hooks left; **the five are built straight through,
168 → 172**, a commit a phase, stills at the end of each. This one comes after 169: it stands on the law's sight,
description and kept records.

Status: **planned 2026-12-05; forks decided 2026-12-05, one by one — all recommended** (F1a … F12a, below).

## Where we are, from the code (audit 2026-12-05)

`S` = world-server `features/crime.ts`, `SH` = shared `crime.ts`, `LAW` = `features/law.ts`, `CARS` =
`features/cars.ts`, `C` = client `world/crime.ts`, `LP` = `world/lockpick.ts`, `LPP` = `LockpickPanel.tsx`.

- **A hold-up is one roll.** Aim 0.7 s within 12 m (SH:28–41): the temper is rolled once (comply 65% / draw 10% /
  run: S:442–447, SH:57–73), hashed by NPC and day — the same person does the same all day. After it nothing you do
  matters: the hand-over is always 1.2 s (S:1069–1081), no kneeling, no nerve, no begging. A runner goes 14 m and is
  back in 9 s. A drawer fires exactly three shots. Nobody near reacts but the law's two callers.
- **The take is one wad**: §20–160 (SH:92–94), once a person a day. Nothing shows who's worth robbing. A downed NPC
  can't be searched (S:1073).
- **Every crime is reported, whatever you do.** The victim's alarm at 22 s and the till's at 8 s can't be stopped
  (LAW:543, 1614) — even with the victim down. Every hold-up is 3★, every till 4★. The witnesses' stoppable calls
  (LAW:1594–1611) are moot. A second hold-up while one is pending adds nothing (LAW:484).
- **A till is a timer.** Clerks always comply (S:437–441); the bag fills §30/s aimed, §15/s not (SH:106–110), to
  40 s or the till's §300–900; the only skill is the crosshair. No clerk stalls, fights or trips anything; customers
  are furniture till it's over (S:548–573).
- **The lock shows its answer.** The worked pin lifts as the pick nears the spot without turning (LPP:86); it gets
  easier with rank (SH:127) and is the same for every car; three picks, then three more at once. The alarm on a
  failure calls no one (`alarmAt` is read only by CARS). No other way in.
- **Hot-wiring is holding F 3 s** (SH:129–142), no pose, the server takes the client's word.
- **An order is a marker.** Three orders, all §450 (S:844), the car's exact place given, 20 min never tight. **And
  the whole of it can be skipped**: a listed car is locked only once its order is taken (S:1026–1031) and
  `crime:order` never checks where the taker sits (S:1119–1145) — sit in it, then take the order. Order cars carry
  no theft heat (`theft` fires only for NPC-owned cars, CARS:516).
- **The chop shop reads half the car.** Condition is dents, parts off and fire (SH:179–187): every window shot out
  pays 100%. Dino takes the car with 5★ on you. The car slides into a black plane.
- **The fence is a button**: all hot cash, a flat 15% (S:1220–1250).
- **Hot cash is deleted** when you go down or are booked (S:1033–1056) — the clean cash drops for anyone, the loot
  doesn't.
- **No mask, no getaway of your own**: one −1★ for changing at your own wardrobe (S:1002–1023).
- **Anyone with a gun does all of it**; the job gates XP, tips and orders. Duty resets off on every load and goes on
  only at Nico's (JOBS:152, 258). Off duty a crime gives nothing and says nothing. Delivering off duty chops the
  car unpaid (S:969–974).
- **Room memory**: tills, emptied wallets, hot cash — a restart refills and wipes.
- **Ranks 3–5 open nothing** (jobs.ts:135–141).
- **Stand-ins**: all 3D procedural (sack, wad, picks, burner, the yard); sounds are other things pitched (a pin set
  is the revolver's cylinder) or oscillators; the robber has no reach, no carry, no thrust; hot-wiring no pose; 18
  lines, no voice. Never seen live: the till's bag, the lock, the hot-wire, a whole order (plans 147, 153 Left).

## What we take from the games

- **GTA V / Online**: the store — aim to hurry the clerk, shout, the clerk who comes up with a shotgun; the car
  exported and docked for every scratch.
- **Red Dead Redemption 2**: robbing a person — intimidation that must be kept up, witnesses you can stop, the mask,
  the description on the bounty.
- **Thief / Starfield**: a lock read by ear and by hand.
- **Mafia**: the pick or the window.

## The idea

1. **Fear is held, not rolled** (F1a): a victim's fear rises with the muzzle, the distance, your voice, a shot —
   and drains when you look away. What they do comes from it, moment by moment.
2. **A clean job exists** (F2a): a crime is reported only if somebody conscious gets away and calls, or reaches the
   button.
3. **The till has people in it** (F3a): a clerk with nerve, customers who do things, a drawer you see empty, a safe
   under it.
4. **The car is three skills** (F4a): getting in (the lock by feel, or the window, or the slim jim), starting it
   (wires), and getting away with an alarm that means something.
5. **Unknown, till seen** (F5a): a covered face makes you a description; a change out of sight breaks it.
6. **The order is found and worth its trouble** (F6a); **the car is read whole** and not taken hot (F7a).
7. **The loot is a thing** (F8a): a sack that weighs, falls and can be taken; goods the fence prices.

## Forks (decided 2026-12-05)

| # | Question | Pick |
|---|---|---|
| F1 | The hold-up | **a** a live fear meter a victim; orders (kneel, down); wealth read by the look |
| F2 | The report | **a** stoppable for all: only someone conscious who gets away calls; a till's alarm only if the clerk reaches the button |
| F3 | The till | **a** clerks with nerve — stall, fumble, the silent alarm, some a shotgun; customers react; the drawer seen; a safe under the counter |
| F4 | Into the car | **a** the lock remade pin by pin (binding order, false sets, sound and shake only), difficulty the car's; the window; the slim jim; an alarm that counts; the hot-wire as wires |
| F5 | The mask | **a** covered face = unknown suspect, hunted by description; a change of clothes or car unseen breaks it; Nico's room a place to lie low |
| F6 | Orders | **a** a text with a street and a description, the marker only once seen; pay by kind, rarity, distance; hot orders; the car on the police's board; the skips shut |
| F7 | The chop shop | **a** Dino's walk-round names every fault; refused while wanted or followed; a real shed you drive into |
| F8 | Loot and the fence | **a** the sack a thing (weighs, drops when you go down, anyone's — an officer's evidence); watches, phones, jewellery; a price a thing, the cash's cut by how hot |
| F9 | Who may rob | **a** anyone; the hired have Nico, orders, tips, tools, Dino's better prices — and are always on duty |
| F10 | Robbing a player | **a** a 2 s hand-over they may break; the downed searched (3 s); the §500 cap and 30 min a pair stay |
| F11 | Kept | **a** by the API: hot cash, goods, the day's tills and wallets |
| F12 | Ranks | **a** tools and ways in (below) |

## Guardrails

- **Player is at 64/64 fields**: fear, the sack, the mask are the server's and the avatar's — nothing new on Player
  (the sack's fill rides in `held` codes; the mask is a wardrobe accessory read at the crime).
- **The server decides** fear, the take, the lock's state, the wire, the condition; the lock's answer never goes to
  the client (it gets the pins' feel only: bind, set, false set, slip). `crime:hotwired` isn't taken on trust.
- **New items** (watch, phone, jewellery, slim jim, snips, the safe's drill, balaclava, bandana) go into
  `apps/api` `Survivor::STACKS` too (`api-item-whitelist`) and `HELD` where held (`held-sweep-clears-unknown`).
- **An Npc's look JSON under 255 bytes**; wealth is read from the look it already has (clothes' tier), not new
  strings.
- **Hurting isn't the way in**: downing a witness stops the call but is a crime of its own, seen by anyone else —
  heavier stars if it comes out. The knife's and the tie-up's hooks are left for the melee plan.
- **Police × Criminal stays**; a player robbed can always fight or run; the cap and the pair's cooldown hold.
- **The law's side is plan 169's**: sight cones, last seen, the description, the stars' decay, records — built
  before this.
- **Tests are localized**; live probes on an offline world (:2667) with a town cast laid (`/internal/cast`).

## The phases

0. **What breaks.** Listed cars locked from the listing, and `crime:order` refused from inside one (S:1026,
   1119); an order's car driven off is `theft`, its plate on the board (CARS:516); a downed victim calls no one
   (LAW:1614); delivering off duty can't happen (F9a: hired = on duty; JOBS:152); the prompt gone from someone
   else's hold (C:263); protocol.ts:284's stale comment; "locked town doors at night" struck from plan 147 (the
   burglary plan's).
1. **Kept** (F11a). API `crime_state`: hot cash, goods, the day's emptied wallets and tills (by world day); read on
   join; a restart keeps them. Pest.
2. **Fear** (F1a). `shared/crime.ts` `fear(v)`: 0–1, a victim; up with the muzzle on them (head more than body),
   under 4 m, a long gun, a shout (a key: "Hands up!", "Down!", "Wallet, now!" — recorded lines, heard 20 m), a
   shot into the air or the ground (once, big), night; down while the muzzle's off them, with distance, with
   friends near, with time. Nerve a person (hashed, not by day alone: by what they are — a guard, a farmer, a
   student). What they do, from fear against nerve, live:
   - **freeze → hands up → kneel → face down** as it climbs (your orders ask for the next);
   - **hand over** at the speed of their fear (0.8–3 s), dropping it if terrified;
   - **plead, stall** ("I've got kids", "that's all I have") while it's middling;
   - **bolt** when it drains and you're not looking — a real run, to a door, a crowd, an officer;
   - **draw** late, from low fear and high nerve, when the muzzle drops — by what they'd carry (a revolver, a
     shotgun behind a counter, pepper spray: blinds 4 s).
   Others near have fear too: they freeze, flee, film, call. The HUD shows a held person's state by their body, not
   a bar.
3. **The report** (F2a). A crime is filed when a call lands: the victim's, once free, conscious and with a phone
   (20–40 s after you leave: time to be gone), a witness's (as now, stoppable), an officer's eyes. **The phone can
   be taken** (part of the take: no call, and it's goods). A hold-up nobody reported never happened. Hurting
   someone to stop them is `hurt`/`down`, seen by whoever else is there. Chained victims are each their own crime.
4. **The take** (F8a). A person gives what they have: the wad (§ by their look's tier: 10–60 plain, 40–160 smart,
   150–400 rich — read off clothes and where they live), a watch, a phone, jewellery (by tier). A downed person is
   searched (a 3 s act, kneeling). Rich marks are few and are where you'd think (the hotel, the bank's cash machine
   at night).
5. **The till** (F3a). A clerk has nerve (by the place: the bar's keeper high, the bakery's low) and fear as
   phase 2. Stages: **hands up → opens the drawer → bags it** (the drawer's notes seen leaving, by its real share,
   §30/s at full fear down to §8/s stalling) **→ "that's all"**. Stalls and fumbles under middling fear; **the
   button** (under the counter: a hand that drifts when you look away 2 s — the muzzle back stops it; pressed, a
   silent alarm: a priority call, no bell); **the shotgun** (three places: nerve high and fear low, he comes up
   with it — a wind-up you can see and stop by aim or a shot). **Customers**: by their own fear — down on the floor
   (ordered or by themselves), out of the door (a call 15 s later), a phone out under a table (seen: aim to stop
   it). **The safe** under the counter (rank 4): the clerk won't open it; a drill (a held tool, 25 s, loud) —
   §400–1,200. The bell rings only when someone outside notices, or after you're gone.
6. **The sack** (F8a). Blender; in the left hand, then over the shoulder as it fills; it slows the sprint (to −15%
   full) and sways; **down, it falls** — a thing on the ground with its § and goods, for anyone (an officer: the
   evidence cage, plan 169); booked, it's taken. Clean cash's own drop as now.
7. **The lock** (F4a). Shared `lock.ts`, the server's: 3–6 pins by the car (kind and age: an old pickup 3, a new
   SUV 6 with a security pin), a binding order hashed by car and day. The panel: a tension key (hold: light / heavy
   — too heavy binds everything, too light drops sets) and a pick moved pin to pin and lifted; only the binding pin
   sets (a click and a give in the plug); a security pin false-sets (a deeper click, the plug turns a hair and
   stops: ease the tension); a lift too far over-sets (start that pin again); a pick bent by force. No pin shows
   its height; sound and a shake of the panel are all. Picks are an item (a set of five; a bent one's gone; free at
   Nico's — a price is an Economy setting, off). Kneeling at the door (a clip), seen by witnesses as `breakin`.
   **The window** (anyone): the gun's butt or a shot — in at once, loud, the alarm, the pane's gone (the car's
   worth −15%), glass on the seat. **The slim jim** (rank 3): old cars only, a 2 s feel-for-the-rod, quiet.
8. **Alarms and the wire** (F4a). An alarm (a failed pick on a new car, any window): 30 s of horn and lamps,
   people look (their fear, their calls — one call a car alarm at most), an owner near comes running (hot orders).
   **Snips** (rank 3) under the bonnet: 3 s, silent. **The hot-wire**: under the dash (a clip), the column's
   cover off, four wires — the pair to twist is found by touching (a spark: wrong, a dash lamp: right), then the
   starter's wire tapped while the engine coughs (a timed tap, twice); a bad tap floods it (4 s). An old car two
   beats, a new one three and an immobiliser's blink to wait out. The alarm dies when it starts.
9. **Orders** (F6a). Nico texts (the burner buzzes, a line on the HUD): a kind and colour, a street or a place, a
   price, a clock — "blue pickup, parks behind the hardware store, §380, an hour". No marker: the street's on the
   GPS; the car's marked when you've looked at it 1 s within 30 m. Pay by kind and rarity (§200–900), by distance,
   by the lock. **Hot orders** (rank 3): the owner's by it or in it (a hold-up or a wait), a 10 min clock, a tracker
   to find and pull within 3 min of driving off (under the seat: a 2 s act) or the police have your place. The
   plate's stolen on the board from the first call; Nico's line when it's done or blown. Tips with a waypoint.
10. **The chop shop** (F7a). Condition reads the whole car: dents, parts, **glass, lamps, tyres, dirt, the lock
    (picked clean or a broken window, a cut column)**. Dino won't have it with stars on you or the law in sight of
    the yard (he waves you off: lose them). He walks round (a real path, a torch at night), stops at each fault, a
    line and a number for each ("screen's gone — sixty off"); the price said; a nod. **The shed**: the roll-up door
    goes up, you drive in onto the lift, get out; the door comes down; inside the car's stripped in stages over a
    minute (doors, wheels, bonnet off — seen if you stay). Under 33% it's scrap (§ by weight, said plainly).
    **Cold plates** (rank 5): a set from Dino fitted before the drive (a 4 s act, front and back): the car's off
    the board till an officer runs it close.
11. **The fence** (F8a). Dino's counter: what you carry laid out, a price a thing (a watch §40–120, a phone
    §30–80, jewellery §80–300; by rank a second, better price at 4); hot cash cleaned at a cut by its heat (35%
    within 10 min of the crime, 15% after an hour, 10% after a day), a day's limit by rank. He says what he thinks
    of it. Not with the law about.
12. **Unknown, till seen** (F5a). The balaclava and the bandana (wardrobe items; on and off from the second wheel,
    a 1 s act — putting one on in the street is noticed). Covered at the crime: the call is a description (build,
    clothes' colours, the car) — the police look for that (plan 169). Bare-faced: the call names you and it's on
    your record. A covered face in a shop frightens before the gun's out. Breaking the description: other clothes
    (any wardrobe, a bag of clothes carried), another car, both unseen. **Nico's back room** (rank 5): inside it,
    unseen, the stars fall at twice the speed.
13. **Robbing a player** (F10a). Hands up: E starts a 2 s hand-over the victim may break by stepping off or
    drawing (their risk). Down: a 3 s search takes cash to the cap and the sack. The card on both sides says what's
    happening and what was taken.
14. **Nico and the job** (F9a). Hired is on duty. Nico talks: a few lines to choose from (work, a tip, the heat on
    you, the tools); he gives picks and the tools of your rank, says what he heard of your last job. The burner is
    messages that arrive (orders, tips, a warning when the police have your name).
15. **Ranks** (F12a). **Lookout**: hold-ups, tills, the sack, the bandana. **Thief**: picks, orders. **Wheelman**:
    slim jim, snips, hot orders, the balaclava. **Safecracker**: the drill and the safe, a bigger sack, Dino's
    second price. **Boss**: cold plates, Nico's back room. No `""`.
16. **Things** (Blender, `tools/art/crime`): the sack (empty to full), the wad, the watch, phone and jewellery,
    the pick set and tension key, the lock's cutaway for the panel, the slim jim, snips, the drill, the column's
    wires, plates, the burner, the till's drawer and notes, the under-counter button and shotgun, the shed's inside
    and lift, the yard's dressing.
17. **Sound** (CC0, `sources.json`): pins — click, set, false set, slip; the plug's turn; a pick bent; glass
    broken with a butt; a car alarm; a spark, a starter's cough, the catch; the drawer, notes, coins, a zip; the
    drill; the roll-up door, an impact wrench, a door dropped on concrete; a heartbeat (the victim's side); the
    shouted lines and the victims' (recorded, a few voices).
18. **Motion** (clips): the muzzle thrust and the shout, the off-hand's reach for the wad, the sack over the
    shoulder and its run, the search of the downed; the victim's hands, kneel, face down, the trembling hand-over,
    the bolt, the late draw; the clerk's drawer, stall, drift to the button, the shotgun from under; customers
    down; the kneel at the lock, the butt through the window, under the dash; Dino's walk-round and pointing; the
    plates.
19. **What you're told.** A held person's state read on the card (calm it, press it); the take, item by item; the
    lock's and the wire's feel; the order's clock and "seen"; Dino's list; "unknown suspect" or your name on the
    wanted card; a crime nobody reported says nothing — and that's the tell.
20. **Checks.** Shared (fear's rises and drains; the lock: only the binding pin sets, a false set, over-set; the
    condition's parts; the fence's heat). Pest (kept). World-server (a hold-up kept up to the hand-over; looked
    away → the bolt; a phone taken → no call; a downed victim → no call but a `down`; a till: the stall, the
    button stopped by aim, the shotgun; customers' calls; the lock picked in order, refused out of order, the
    answer never sent; the window's alarm and worth; an order found by sight, skipped by neither door nor order;
    Dino's refusal while wanted, each fault's cut; the sack dropped and taken; the mask's description against a
    bare face; a player's hand-over broken). The lockpick's e2e run (written in plan 153, never run). Live on the
    offline world; stills: a kneeling victim, the till with customers down, the lock's panel, under the dash, Dino
    at a broken lamp, the shed's inside, the sack on the ground.

## Progress

**Build started 2026-12-06** (after plan 169), a commit a phase.

- **Phase 0 — what breaks** (2026-12-06). A car on Nico's list is locked from the listing (`CrimeHooks.lock`: every
  order not done, taken or not — its taker gets the lockpick, anyone else the alarm), and `crime:order` is refused for
  a car that's out being driven (an untaken order whose car is driven drops off the list); a listed car driven off is
  `theft` with its plate on the board (`CrimeHooks.listed`, CARS). The victim's own alarm isn't made by someone down
  (the law's pending alarm carries the NPC; phase 3 replaces the alarm whole). Hired is on duty (F9a): a criminal
  arrives on duty and `jobs:duty` off is refused. The take's prompt is only for those I hold (`CrimeSelf.held`).
  protocol.ts's comment set right; "locked town doors at night" struck from plan 147. Test: the order's car locked
  before the order's taken, on duty and not to be clocked off.
- **Phase 1 — kept** (2026-12-06, F11a). API `crime_state` (a person's hot cash, when it was last added to, the goods)
  and `crime_days` (a day's emptied wallets and tills' cash left; a new day's write drops the old): `CrimeController`,
  internal routes `/crime/{user}`, `/crime/day/{day}`, Pest (`CrimeTest`); dev DB migrated (additive). World server:
  read once when someone comes (memory wins), written on the think when changed; the day read when the room wakes or
  the day turns. Offline and tests go through `CrimeHooks.kept/keptOf/dayKept/dayOf`. The client's "your hot cash is
  gone (the town restarted)" and its localStorage went.
- **Phase 2 — fear** (2026-12-06, F1a). The roll is gone (`temperFor`, the 20 s of hands, the three-shot draw by
  hash). Shared `crime.ts`: `nerveOf` (by job, a little by who), `fearStart/fearRate/fearStep` (the muzzle on them —
  head, close, a long gun, night more; friends less — and off them), `stanceFor` (freeze → hands → kneel → prone;
  ordered, sooner), `fearMood`, `handoverMs` (3 s wary … 0.8 s scared, dropped when terrified), `carries`,
  `wouldDraw`, `wouldBolt`, `SHOUTS`, the pleading and defiant lines. Server `features/crime-fear.ts`: a victim a
  townsperson, stepped each 250 ms (fear's clock is the law's scale in tests); stands and stares till the fear's
  past their nerve; the body by stance (acts `freeze`, `hands`, `law-kneel`, `prone` — never up again while the gun's
  on them); pleads while wary; the hand-over at fear's speed (pulled back if you step off); the muzzle off 1.2 s —
  the few who carry draw (a revolver: plan 147's shots; pepper spray inside 4.5 m: `crime:spray`, no aim for 4 s) and
  the drained bolt (`runFrom` with a reach: 45 m, 40 s away). `crime:shout` (a line: fear, each less than the last;
  "Down!" orders the next stance; "Wallet, now!" starts the hand-over), a shot fired near (once, big: arms →
  `CrimeHooks.shot`). `CrimeSelf.victims` (stance, mood, taken) and `held` (those who'd hand over).
  Client: the "At gunpoint" card (who, how they seem, how their body is — words, no bar), G shouts ("Hands up!" till
  they're up, then "Down!"), Z "Wallet, now!", the spray's white-out, `prone` drawn with the crawl's pose, the take's
  prompt on kneeling and prone victims. Tests: shared `crime.test.ts` (3), world-server (a hold-up kept up to the
  hand-over, the bolt and the call; one who won't be told; one who draws when the muzzle drops; no shots through a
  wall; let go when the robber walks off).
  Left: others near have no fear of their own yet (the law's callers stand in: phase 3); a shout has no voice (17),
  no pose (18); the head's reading is the look's pitch, untested.
- **Phase 3 — the report** (2026-12-06, F2a). A hold-up no longer carries the victim's unstoppable alarm. What's left:
  whoever saw it (the law's callers and officers' eyes, as before) and the victim's own call — owed once they're free
  (`owed` in crime.ts: one who bolted calls when clear of the robber; one let go, 20–40 s after), made through
  `LawHooks.call` (a pending of its own with them as its caller — so each victim is their own crime — stopped as any
  caller is: the suspect within 3 m, the caller down, or now **a gun on them** — `CrimeHooks.holding`). Someone down
  owes nothing; `Victim.noPhone` (phase 4's taken phone) owes nothing. `LawHooks.filed` files at once (the silent
  alarm, phase 5). Others near who see the gun come out and aren't phoning: half run (25 m), some get down, a few
  film it (`film`: the phone up). Tests: let go → the call → stars; a victim put down calls no one and a gun back on
  one who's phoning stops the call — no stars at all.
  Left: the till still has its own alarm (phase 5).
- **Phase 4 — the take** (2026-12-06, F8a). Shared: `wealthOf` (plain / smart / rich, read off the look's clothes — a
  point each smart top, outer, bottom, shoes, extra: two is smart, four rich), `WAD` and `npcWallet(key, day,
  wealth)` (10–60, 40–160, 150–400), `GOODS` (watch 40–120, phone 30–80, jewellery 80–300), `carried` (a watch or
  jewellery worn in the look is carried for sure; else by wealth), `hasPhone` (nine in ten). Server: `strip` (the wad
  and the goods into the sack, once a day a person — the kept day), **the phone a second ask** (E again: 0.9 s; then
  they owe no call, `phoneless` for the day), **someone down searched** (`crime:search`: 3 s kneeling by them —
  `crime-search` in `JOB_ACT_MS` — everything, the phone with it; a hold-up to whoever sees). `CrimeSelf.goods`,
  `.search`, `victims[].phone`; the sack's size and what a police search finds count the goods. Client: E reads
  "Take what they have" then "Take their phone", "Search" by a downed townsperson, the hot cash line counts things.
  Tests: shared (wealth, wad, carried); world-server (a rich mark's wad and watch, the phone after — no call; a
  downed victim searched).
  Left: rich marks aren't placed (no hotel, no cash machine in the Grounds yet): they're whoever dresses so.
- **Phase 5 — the till** (2026-12-06, F5a). The bag's own file: `features/crime-till.ts` (`crimeTill`), the clerk a
  victim like any other (phase 2's fear against their nerve) with stages on top — `refuse` (no gun shown: nothing) →
  `open` (the drawer, 1.2 s) → `fill` (§8–30 a second by how afraid — `tillRate` —, half with the muzzle off them; a
  fumble every 6 s while only wary) → `done`. **The muzzle off them 2 s**: the hand drifts to the button (1.5 s; aim
  stops it) — pressed, a **silent alarm** (`LawHooks.filed`, `crime(…, {quiet})`: no shout, no callers, the stars
  come with the cars) — or, where there's a shotgun under the counter (`hasShotgun`: the bar, one in seven others)
  and the nerve, it comes up (1.4 s wind-up, two shots, `SHOTGUN`). Walked out on, the clerk's own call (phase 3's
  `owed`, kind robbery). **Customers** by `customerDoes`: on the floor, out of the door (a call after), a phone under
  the table (stoppable). **The safe** (rank 4, `SAFE`): `crime:safe`, the drill 25 s (`crime-drill`), loud — a
  robbery to whoever hears —, §400–1200 by the building and the day, once a day (`tills` `safe:<building>`).
  `CrimeSelf.bag` (stage, mood, button, gun, phoning, safe), `.drill`. Client: the card's line by stage and mood, the
  warnings ("their hand's going under the counter", "a shotgun", "someone's phoning"), B at the safe, the drill's
  card; `shotgun`/`draw2`/`button` poses stand in on old clips.
  Tests: the till through its stages and the clerk's call after; the button stopped by aim, then pressed — stars with
  no call seen; the safe drilled.
  Left: the button, the shotgun and the drill have no thing drawn (16), no sound (17), no clip of their own (18).
- **Phase 6 — the sack** (2026-12-06, F8a). Down, what's hot no longer vanishes: **the sack falls where they fell** —
  a Drop of `SACK.item` (its fill in `loaded`), what's in it the room's (`sacks` in crime.ts: the cash, its heat,
  the goods, whose it was), picked up through the case's own pick (`dark:pick` → `CrimeHooks.pick`, as cash and loads
  are): **anyone's** — into their own sack, as hot as it was — and **an officer's on duty is evidence**
  (`LawHooks.evidence`: a shelf of plan 169's cage). Gone after 10 min (`YUTOPIA_SACK_MS`); never the case's, never
  saved. Booked, it's taken as before. In the hand it's over the shoulder from 45% full (hung from the left
  shoulder, swaying with the stride) and the sprint's slower as it fills (`sackSlow`: −15% full; the walker's spec, as
  a carry's). On the ground: a slumped burlap sack of boxes (`items3d.ts`), "A sack" to pick up.
  Tests: the sack falls, another picks it up (cash, heat and watch), an officer's pick shelves it; client math.
  Left: not kept over a restart (a sack lying is lost with the room); the over-the-shoulder hold has no arm of its
  own (18) and no Blender sack (16); the drawn place over the shoulder is unseen till the live look (20).
- **Phase 7 — the lock** (2026-12-06, F4a). Shared `lock.ts`, stepped by the server: `lockOf(kind, car)` (3–6 pins
  by the kind — pickup 3 … SUV 6 —, an old car a pin fewer and no security pin; a new one with five or more has
  one), `lockSecret` (each pin's height, the binding order, the security pin — seeded by the room's own salt, the car
  and the day: **never sent**), `lockStep` (the pick's pin and lift, the tension → what's felt). Only the binding pin
  sets (stiff, then a click at its height); the rest are springy; pushed 0.13 past, the last-set over-sets; tension
  under 0.22 drops what's set, the last first; over 0.72 everything binds and a lift forced to 0.9 **bends the pick**
  (one of the set of five gone; the last: the alarm); the security pin **false-sets** under plain tension (a deeper
  click, the plug a hair more, nothing else moves) and sets true only eased (0.22–0.4) with the pick on it.
  `crime:lock` in, `crime:lockfeel` out (the feels, the plug's turn, picks left); `crime:pick` — a win the client
  declared — is gone. Picks: five with each order taken (Nico's, free). **The window** (`crime:window`, anyone with a
  gun out, or a shot through a listed car's glass): in at once, the alarm, a break-in, the car worth 15% less
  (`brokeIn`: the order's condition and the delivery's). **The slim jim** (`crime:slim`, rank 3, old cars): 2 s, no
  alarm. Client: the panel redrawn as a closed lock from the side — the pick and the tension key are the player's to
  see, the pins aren't; a sound, a shake and a word for each feel; B the window, J the slim jim; the old
  `world/lockpick.ts` game deleted.
  Tests: shared `lock.test.ts` (3: by the car, only the binding pin, over-set / drop / bent / false set); world-server
  (a car picked **by feel** — no answer in what's told, a lock stepped without kneeling refused; the window by a
  stranger with a gun: the alarm, open to all, 15% off; the slim jim on an old car, refused on a new one).
  Left: picks are a count on the record (not an item, not kept: a fresh five with each order); the broken pane isn't
  drawn on the parked car, no glass on the seat; the slim jim has no clip; plan 153's lockpick e2e is void (the
  panel's another game) — a new one in phase 20.
- **Phase 8 — alarms and the wire** (2026-12-06, F4a). **The alarm** is 30 s (it was 20), drawn and heard on any
  car whose alarm's going (the town's cars had none shown: only owned ones were), set off by a window, by the last
  pick, and now by **any bent pick in a new car's lock**. **The snips** (`crime:snip`, rank 3): 3 s under the bonnet
  (`crime-snip`), and it's dead (`carSeat.quiet`); it dies too when the car starts. **The hot-wire** is the
  server's (`lock.ts` `WIRE`, `wirePair`, `tapOn`): four wires, two touched together (`crime:wiretry`) — a spark, or
  the dash lamp when it's the ignition's pair (seeded as the lock is); then the starter's wire tapped
  (`crime:wiretap`) on each cough — two an old car, three a new one after its **immobiliser's blink** (2.5 s) —,
  a tap counting from 150 ms before a cough to 650 after; **off it, flooded** (4 s, then the coughs again).
  `crime:wire` — a start the client declared — is gone; a car whose window I broke is mine to wire too. Client: the
  hold-F ring replaced by a card under the dash (the four wires on 1–4, a spark, the dash lamp, the immobiliser's
  LED, a pip a tap; F on the coughs — the keys taken while it's up), E "Cut the alarm" by my order's car.
  Tests: world-server (a tap with no pair found refused; the car wired by touch and by the coughs; a stranger in
  through the window wires it — a flood first; the snips refused to one not hired, a Wheelman's 3 s); client
  (`crime-keys.test.ts`: the card through a spark, the pair, taps, a flood, done).
  Left: an alarm brings no owner running (hot orders: phase 9) and no call of its own beyond the break-in's
  witnesses; a car whose glass was shot out (not butted) starts without wires (nobody's `picked`); under the dash
  and under the bonnet have no clips (18), the coughs are the old starter sounds (17).
- **Phase 9 — orders** (2026-12-06, F6a). **Nico texts** when a car comes onto the list (`crime:buzz`, the burner's
  rattle, his line: colour, kind, where, the price, the clock). **Paid by the car** (`orderBase`: the kind — hatch
  §260 … SUV §620 —, its age, its lock's pins, how far from the yard; §200–900; the flat §450 gone). **No marker**:
  the list gives a car's place only to the nearest 40 m till its taker has looked at it a second within 30 m
  (`crime:seen`, checked by distance) — then it's marked, its true place the waypoint's. **Hot orders** (rank 3,
  one in three, half as much again, a 10 min clock): **the owner's by it** (`crook:owner:<order>`, there 3 min, away
  2) — a door worked, a window butted or the car driven off within 16 m of them is seen and **called in at once**
  (`LawHooks.filed`); **a gun on them**: hands up and no call while it's held (25 s on from the last of it), their
  own call 30 s after they're let go; and **a tracker** from the first time it's driven: pulled from under the seat
  at a stop (B, 2 s) within 3 min, or the police are told where the car is. The order card says hot, "that's the
  one" once seen, the tracker's clock.
  Tests: world-server (pay by `orderBase`, whereabouts only till seen, hot orders hidden from a Thief, the owner's
  call at the door, hands up under the gun and no call through a window and the wires, the tracker pulled).
  Left: the owner's a figure of the plan's own (not one of the town's people: no fear of phase 2, no wallet to
  take, never in the car); the tracker's told once; tips have no waypoint yet (14); "looked at" is the car on screen
  within 30 m, not the eye's line.
- **Phase 10 — the chop shop** (2026-12-06, F7a). **Condition reads the whole car** (`faults(damage, {grime, holes,
  window})` → each fault its share off and Dino's word for it; `faultsCond`): each dented side, what hangs off or is
  gone, the engine dead or smoking, the screen cracked or gone, other glass, **in through the window** (15%), lamps,
  flat tyres, trim, bullet holes, the dirt. **Dino won't have it** with stars on you or an officer within 70 m of the
  yard: waved off, said, the order kept. **He walks round** and stops at each of the five worst (`DELIVER.fault`):
  a line and its § off ("the front's pushed in — §51 off"), on the card too as he names them, then the price said
  ("§259. I'll take it."). **Under a third it's scrap**: paid by weight (`SCRAP`, §40–80), a third of the XP.
  **Cold plates** (rank 5, `crime:plates`): 4 s at the parked car (`crime-plates`) — the theft never puts its plate on
  the board (`CrimeHooks.cold`, read where the law lists a taken car). `LawHooks.stolen`.
  Tests: shared (faults by kind and their order, scrap, `orderBase`'s bounds); world-server (waved off while wanted,
  the front and a lamp named with their §, paid by what's left; cold plates refused under rank 5, fitted, the car not
  on the board).
  Left: the shed's inside isn't stripped in stages (the car's pulled in and the door comes down, as plan 153); no
  torch at night; cold plates are "never on the board" — an officer running it close finds nothing either; Dino's
  walk-round has no pointing (18).
- **Phase 11 — the fence** (F7). Dino's cut is by **how hot the cash still is** (`HEAT`, `heatOf`, `fenceCut`: 35%
  under ten minutes, 25% under an hour, 15% under a day, 10% after — each with his line), the clock from the last
  take. **Things have a price each** (`goodPrice`: 60% of their worth; 80% from rank 4), sold before the cash.
  **A day's limit by rank** (`FENCE_DAY` §400…§6000, `fenceDay`): what doesn't fit waits ("the rest another day").
  **Not with the law about**: refused with stars on you or an officer near. `CrimeSelf.fence { left, cut }`; the
  prompt says both (clean §, his %; sell n things) or "that's his day done"; the phone's page says 10–35%.
  Tests: shared (the cut's four bands, a thing's price by rank, the limit's bounds); world-server (a watch and cash
  sold at heat's cut, the limit met and the rest kept, refused while wanted).
  Left: no haggling; the limit's per calendar day of the server, not of the game's.
- **Phase 12 — unknown, till seen** (F5a). **The mask**: the bandana tied over the nose (anyone hired) and the
  balaclava (a Wheelman's) — on or off from the second wheel's Wear (`crime:mask`, a 1 s act `crime-mask`); the
  server's (`Rec.mask`), told to everyone whole (`crime:masks`: nothing new on the Player) and drawn as the look's
  own (`maskedLook`: the hat's slot, dark; the balaclava over hair and beard). Both **modelled** in
  `tools/art/life/hats.py` (`balaclava`: the crown down the face and the neck, an eyes' opening hemmed; `facecover`:
  nose to chin, its corner hanging, the knot at the nape — rays in from outside for the face, `clear_skin`), man and
  woman. **Seen pulling it on** (a townsperson within 12 m, an officer within 30, the way clear) it hides nothing —
  said. **Covered at it, the call's "an unknown suspect"** (`UNKNOWN_SUSPECT`, `suspectName`: the board, the
  dispatcher's line, the MDT; `Rec.anon`, `LawSelf.anon` — "NO NAME" by the stars); bare at any of it, or seen
  bare-faced by one who knows them for the one, it's their name. The mask's part of the description (`descOf`): off,
  unseen, they're not as described. A covered face frightens before the gun's said anything (`MASK.fear` on what a
  victim and a clerk start at). Caught, it's off. **Nico's back room** (`BACK_ROOM`, a Boss's): within 5 m of him,
  unseen, the stars fall twice as fast (`CrimeHooks.lyingLow`).
  Tests: shared (kinds by rank, the unknown's name in each language, the dispatcher's line); world-server (refused
  unhired, the balaclava under rank 3; an officer by: seen, named; unseen: unknown on the board, known till the mask's
  off).
  Left: no bag of clothes carried (a change is the wheel's outfits, as plan 153's); the back room is a radius, not
  walls; the act has no clip yet (18); a record's booking is by name always (caught, the mask's off).
- **Phase 13 — robbing a player** (F10a). Not at once any more: hands up, `crime:take` starts **a 2 s hand-over**
  (`ROB`, `Rec.rob`) the victim may break — a step off (0.8 m) or the hands down (a draw, at their risk; the law's
  own 1.5 s before hands just up come down) — and the robber lets go by putting the gun up or stepping off; **down,
  a 3 s search** (`crime-search` on them). The §500 cap and the pair's half hour stay; a take that's broken doesn't
  spend the pair's window. **Both sides have a card**: the robber's (`CrimeSelf.rob`: whose, the bar, "stay close,
  the gun on them"), the victim's (`crime:robbing`: who, the bar, "step off, or H — at your risk"; how it ended, the
  § said). The prompt reads "Search" over someone down.
  Tests: world-server (begun and broken by the hands down — nothing taken, said; let run — §500 of §700, hot; down —
  searched by another, what's left; the first robber refused the pair's half hour). `CrimeHooks.robMs` (the tests').
  Left: a downed player's sack is the Drop it fell as (phase 6), not the search's; no clip for the reach (18).
- **Phase 14 — Nico and the job** (F9a). **Nico talks** (`crime:nico`, at his table: within 4.5 m, `NICO`): four
  things to ask (`NICO_TOPICS`, `NICO_WORDS` — chips on the burner's thread, which the counter's modal shows) —
  **work** (what he heard of the last job that paid — "Clean.", "They're looking, but not for a name.", "Sloppy —
  they've your name." — and the list's count, or what the rank still waits for), **a tip** (today's till and mark,
  with a waypoint: `tips().tillXY/markXY`, "Show"), **the heat** (nobody; stars on a description — "other clothes,
  another car, nobody watching"; stars and a name; how much Dino keeps of the cash now; the back room said),
  **the tools** (the picks made whole from rank 2; the rank's tools named, `RANK_TOOLS`, `toolsOf`). Said aloud
  (his bubble) and kept as a text (`crime:nicosaid`, `NicoText`, `hud.crimeTexts`: the last six). **The burner's
  warning**: the police have a name they hadn't (`LawHooks.named`, `CrimeHooks.named` from the law's report) — a
  text and a buzz, on the feed in red. Away from his table he doesn't talk (said).
  Tests: world-server (the tools at rank 1, the heat with nobody looking, work under rank 2, a tip; covered: a
  description and no warning; bare at the next: the warning; off his table: refused).
  Left: the lines are fixed, not a tree; a tip's waypoint is the building's middle, not its door.
- **Phase 15 — ranks** (F12a). Named for what each brings: **Lookout** (hold-ups, tills, the sack, a bandana),
  **Thief** (a set of picks, cars to order), **Wheelman** (the slim jim, the snips, hot orders, the balaclava),
  **Safecracker** (the drill and the safe, a bigger sack, Dino's better price), **Boss** (cold plates, Nico's back
  room) — `JOBS.criminal.ranks/perks`, no `""` left. **The bigger sack**: from rank 4 the same § slows the sprint
  half as much (`SACK.bigRank/big`, `sackSlow(n, rank)`; the walker reads my rank).
  Tests: shared (the five names, a perk each, `toolsOf` by rank, the sack's drag at 3 and 4); client (its mirror).
- **Phase 16 — things** (built, typechecked; NOT yet seen live — to be looked at with phase 20's stills).
  `tools/art/crime/crime.py` → `/life/crime.glb` (0.54 MB, 13.5k triangles; stills checked in Blender): the sack
  (creased burlap, cord and knot, a patch), the wad, the picks and tension key, the slim jim, the snips, the drill,
  a pair of plates, the burner; Dino's wares (a watch, a phone, a ring box and a chain); the shed's two-post lift,
  its shelving (wheels, a door skin, boxes), a till's drawer. `tp/crime-props.ts` `adopt`/`kitThing`: the kit's
  things in place of the shapes built there (those stay the fallback); `tool()` — the snips, the drill, the plates
  in the fist for their acts (`Person3D.crimeToolFrame`); `Crime3.dress()`: the wares on Dino's table, and the
  shed's inside pictured once (a render target) on the opening's plane — the lift, the shelving, a work lamp.
  Left: no budget test for crime.glb; the slim jim's in the kit but in no hand; the lock's cutaway, the column's
  wires, the button and the shotgun aren't modelled (the panels are drawn); `Crime3.dispose` lets go of geometry
  the kit shares (re-uploaded when next drawn).

### Phase 17 — sound

- CC0 recordings (Freesound, `tools/sfx-crime-search.mjs` → `tools/sfx-crime.json` → `public/sfx/crime`, 25 files,
  ~600 KB, `CREDITS.md`): the pin's click (a false set the same, lower), the plug's turn, a pick bent, a car's window
  broken, a car's alarm (in the made whoop's place once read — `car/cars.ts`), the wires' spark, the starter's cough,
  the till's drawer, coins now and then into the sack, the sack's zip as the till's done, notes counted (the fence,
  Dino's pay), the drill on the safe for as long as it's on, the shed's door rolled up, the wrench and a door dropped
  inside, the heart with a gun on me. `crime-sound.ts` `take()`: the recording if it's there, else what was made
  before.
- Left: none picked by ear (titles and lengths only); no recorded voices — the shouted lines and the victims' stay
  as text; the shed's sounds aren't placed (heard by the one delivering, wherever they stand).

### Phase 18 — motion

- The criminal's acts their own poses (`chars/anim/acts.ts` `jobAct`): the search of the downed (knelt, hands into
  their pockets, the find brought up), the drill (knelt, pushed into the safe, a look over the shoulder), the snips
  (bent in under the bonnet, felt for, the cut), the plates (knelt at the bumper, the screws turned), the mask (both
  hands down the face); two new acts the server sets (`JOB_ACT_MS`): `crime-shout` — the muzzle thrust at them with
  the shout — and `crime-butt`, the butt through a car's window. Knelt for the search, the drill and the plates
  (`person3d`, the police's kneel).
- The held: a clerk's hand slid down to the button (the other still up), one frozen (the hands half up, shaking) —
  `lawFrame` kinds `button`, `freeze` (they had no pose). Hands up, the kneel, face down, the wad held out, the bag
  filled, the late draw, the shotgun from under, the phone, the lock's kneel were there already.
- Left: no recorded clips (all posed in code, as the police's); under the dash is the seat's own pose; Dino walks
  round but doesn't point; the sack isn't thrown over the shoulder; the bolt is the run they have.

### Phase 19 — what you're told

- There already, phase by phase: the held one's mood and stance on the card, the till's stage, the button, the
  shotgun, who's phoning; the lock's and the wire's feel; the order's clock, its "that's the one"; Dino's list and
  what he pays; the tracker's clock; "no name" under the stars.
- Added: the card reads the held for me (the worst mood there: press it, keep it steady, ease off); the take item
  by item — each thing named in the feed as it's mine, with about what the fence gives, and named under the money
  ("watch ×2 · phone", `crime-math` `GOOD_NAMES`, checked against shared); under a criminal's stars "they have your
  name" when it isn't an unknown suspect's. A crime nobody reported: no card, no star — nothing's said.

### Phase 20 — checks

- Green: shared crime/law/jobs 25; client crime-keys, crime-math, things 15; world-server `crime.test.ts` 19 and
  `law.test.ts` 25 (one at a time). Pest untouched (nothing of the API's changed since phase 4).
- Seen live (offline world :2667, prod build :3114, `e2e/zz-crime170.mts`): hired at Nico's table and his texts;
  Dino's corner with the wares on his table; the bandana on (knotted at the back); each act's pose — the search,
  the drill and the plates knelt with their tool in the hand, the snips bent in, the muzzle thrust, the butt; the
  held ones' hands up, frozen, hand to the button, on their knees, the wad out.
- Found live, fixed: at real speed the mask never came on — the act's length (`JOB_ACT_MS`) was its work's, and
  `features/social.ts` ended it a tick before the crime's own clock did (the tests run at a tenth: unseen). The
  same race waited in the snips, the plates, the search. Each act now 600 ms longer than its work.
- Left: not seen live — a whole hold-up, a till, the lock and the wire, a delivery with the shed's door up (its
  inside), the sack on the ground; face down set by hand on an NPC didn't lie them down (the server's own path is the
  tests'); the sounds unheard (picked by title); the lockpick e2e not re-run.

