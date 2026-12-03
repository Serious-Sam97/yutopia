# Plan 156 — Depots in God mode, and the job's offer before the hire

Asked 2026-12-03, testing Transport: "A estrutura está no god mode para eu mover de lugar, adicionar em outra cidade
etc....? Caso não adicione" and "Ao apertar para conversar com o npc do emprego tu nao deveria ser hired na hora,
deveria abrir uma modal com detalhes da vaga, niveis, valores etc.... e ai sim um botão de hire para aceitar ou nao".

Status: **forks decided by the user 2026-12-03, all recommended (F1a, F2a, F3a, F4a).** Built 2026-12-03, uncommitted.

## Where we are, from the code

- The depot is one fixed `DEPOT` (shared grounds.ts): its shed (BASE building `depot`), its yard, the dispatcher's
  window. The depot building is ANCHORED (`building:depot`), its yard an anchored area: God mode can't move it.
- Everything else hangs off those numbers: `JOBS.transport.place` (the window), `DEPOT_BAYS` + the fleet in
  `HOME_CARS` (car/homes.ts), the dispatcher's spot (world-server job-folk.ts), the window/board/sign/bays drawn by
  tp/transport3d.ts, the cleared trees (grounds.ts), `{ building: "depot" }` in transport.ts MAKERS.
- Hiring: at a job's place the prompt says "Pedir emprego"; pressing it sends `jobs:hire` at once (ctl/focus.ts).

## Forks (decided by the user 2026-12-03)

| # | Question | Pick |
|---|---|---|
| F1 | What God mode puts down / moves | **a** the whole kit: shed + window + dispatcher + board + yard + fleet, moved as one; the fleet's cars still tuned one by one with the vehicles tool |
| F2 | Two or more depots | **a** one job: hired at one, good at all; on duty at any; loads leave from the depot you're at to doors round it |
| F3 | The offer before the hire, for | **a** all five jobs (one path: jobs:hire) |
| F4 | What the offer shows | **a** in full: what it is, the 5 ranks with their XP, what each opens, pay by rank, your rank if you worked there, the rules (on duty only at the place; police × criminal); Hire / Not now |

## Phases

### A. Depots as God mode kits (F1a, F2a)
1. **Data.** `GroundsEdits.depots?: Section<DepotDef>` — `{ key, x, z, face }` (the shed's middle, the side its door
   and yard face: n/s/e/w; town buildings are axis-aligned). The generator's own is `depot` (today's numbers, face s).
   `depotKit(d)` → shed rect, yard rect, window, bays (today's laid out on the south face, turned for the others).
   Live `DEPOTS` laid by applyEdits like HOME_LOTS; `depotsFor(edits)`.
2. **The shed** is the kit's: buildingsFor makes each depot's building (`depot` keeps its key, an added one
   `<key>`), its look still the buildings tool's (name/style/colours), its place the depot's (anchored to the
   buildings tool with "move it with the Depots tool"). Trees cleared and yard kept clear per depot.
3. **The fleet.** Each depot's fleet in homesOf(edits): the town depot's ids unchanged (so a God mode vehicle change
   by id still applies), an added depot's `<key>-fleet-<i>`. The server's homes drop a removed depot's fleet.
4. **The job's places.** Transport's place = every depot's window (shared `jobPlacesOf(job, depots)`); the server's
   atPlace, the client's jobPlaceNear, on-duty checks take any. Dispatcher at each window (job-folk).
5. **Loads** (F2a): the board you read at a depot offers loads leaving that depot (its shed is the crate/parcel
   maker) to doors round it; the phone's board, the nearest depot's.
6. **Drawn**: tp/transport3d draws window, board, sign, bays per depot, and redraws on an edit.
7. **God mode**: a Depots tool (place, move, turn, remove; the town's can be moved, not removed while it's the last).
   The rule book checks a depot against roads/buildings/anchored areas like a building.
8. **Checks**: shared tests (kit numbers equal today's for the town depot; turned kits inside their rect; homesOf
   fleets), world-server transport/jobs/god tests, live: add a depot, hire there, take a load from it.

### B. The offer (F3a, F4a)
1. At a job's place, not hired: "Pedir emprego" opens the offer panel instead of hiring.
2. The panel (look F, PT/EN): the job's name and blurb, where you are hired, the five ranks (title, XP to reach it,
   what it opens, the pay bonus), your rank and XP if you've worked there, the rules; Hire → `jobs:hire`, Not now
   closes; walking off closes it.
3. Checks: unit test of the panel's rows; live as Bia at the depot window.

## Progress

**A — built 2026-12-03.**
- `packages/shared/src/depots.ts` (new): the kit in the town depot's frame (shed 22×14, yard, window, the 7 bays),
  turned by face (s/e/n/w), `depotKit`, `depotDefsFor`, fleet ids (`depot-<i>` the town's, `<key>-fleet-<i>`).
  `GroundsEdits.depots` (grounds-edits.ts), counted in grounds-draft.ts.
- grounds.ts: `DEPOT` = the town kit (numbers unchanged, test), live `DEPOTS` laid by applyEdits, `depotsFor`,
  `depotBuilding` (each depot's shed; the town's in its old place in BUILDINGS' order so storey indices hold, God
  mode's after the rest), `depotNear`, `depotFault` (world, anchored but its own, shed off ways, buildings, other
  depots, home lots, water, ≤3 m up-and-down), ANCHORED_AREAS laid per depot, trees cleared per depot, a sig per depot.
  checkEdits: new keys `god-…`, at most 8, the town's never removed, depotFault on each moved/added.
- car/homes.ts: `fleetOf(kit)`; homesOf moves the town fleet with its depot (same ids: vehicles-tool changes by id
  still win) and adds God mode's fleets; vehicleSteps also wakes on a depots change. World server cars.ts drops a
  removed depot's fleet at boot (`GOD_FLEET_ID`).
- jobs.ts `jobPlacesOf(job, depots)`; the server's atPlace and the client's jobPlaceNear take every depot's window
  (jobs-near `noteDepots`, fed by tp/transport3d).
- job-folk.ts: a dispatcher at every depot (town: Marta; others named in turn), moved with it, gone with it; the
  "welcome aboard" line from the nearest.
- transport.ts: every God mode depot is a cargo dock (crate/parcel); a depot's cargo goes to docks within 1.5 km
  when there are any (F2a). The board is still one for all (the phone's too) — not sorted by the depot you're at.
- tp/transport3d.ts: each depot's dressing (bays, pallets, cages, yard light, the board) in its kit's frame, rebuilt
  when moved/turned, dropped when gone.
- God mode: Depots tool (K) — ghost of shed + yard green/red with why, click puts one down (`god-depot-n`), drag
  moves, R turns (picked, else the next one's way), Delete removes (not the town's), name in the panel.
- Tests: shared depots.test.ts 5 (town numbers exact, turned kits, fleets + steps, places, checks + apply/revert);
  car/homes-god.test.ts fixed for this morning's BAY_CARS (3 reds were from the kerb bays, not this).
- Live: the town depot and its dispatcher unchanged on :3100; a God-mode-like depot applied in one tab only drew its
  dressing turned west correctly. Not seen: the shed of an added depot (town buildings are the server's structure —
  drawn once the edits are published), God mode itself (admin only; checks run as Bia).

**B — built 2026-12-03 (subagent).** `components/hud/JobOffer.tsx` + css, `world/job-offer.ts` (+ test, 4), PanelHost,
store `job-offer` panel, ctl/focus.ts desk branch. Pay shown as the rank bonus % (no per-job § on the client). Seen
live as Bia (detective, criminal with a kept rank); PT strings by the unit test only.
