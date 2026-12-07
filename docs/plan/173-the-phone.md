# Plan 173 — the phone, again: between GTA V and GTA VI

Asked 2026-12-06:

> Bora criar um plano para rever e melhorar tanto o celular em si como a usabilidade com ele. Estou pensando em algo
> entre GTA 5 e GTA 6. Lets plan

The phone is plan 21 (Vortex Mobile, 2026-10-16), built for the iso world with a free pointer. Since then the world
became 3D with the mouse as the camera (plan 56), the HUD was redone without it (plan 125 F10b: "left as it is"), and
GPS, the bank and five jobs were put inside it. This plan reviews the object, how it is used, and every app.

Three plans come out of today's decisions: **173 the phone itself** (this one), **174 the social feed**, **175 the
ride**. 174 and 175 are planned in detail when we get there; what was decided for them today is at the end.

Status: **planned 2026-12-06; forks decided 2026-12-06, one by one** — recommended but four: **F8b** (the Store stays and really
installs), **F9b** (the feed with following and two tabs), **F10b** (the ride is always driven in the world, no
skip), **F11c** (desktop only). **F7**, a pick of many: all four new apps (Weather, Car, Ride, Feed).

## Where we are, from the code (audit 2026-12-06)

`L` = `components/hud/phone/PhoneLayer.tsx`, `S/` = `components/hud/phone/screens/`, `UI` = `…/phone/ui.tsx`,
`CSS` = `…/phone/phone.module.css`, `W/` = `world/phone/`, `IN` = `world/ctl/input.ts`, `SRV` = world-server
`features/phone.ts`, `API` = `apps/api` `Services/Phone.php` + `PhoneController.php`.

- **Taking it out takes the camera away.** `setOpen(true)` drops mouse look (W/index.ts:87) and gets it back on
  close (:117). With the phone out WASD walks, but the mouse is a cursor; only a drag turns the view.
- **A call takes it out for you.** An incoming call opens the phone (W/call.ts:193–196, 496–502) — mid-fight, in a
  car, in Do-not-disturb — and with it frees the pointer.
- **The new HUD doesn't know the phone.** The dock (its button, its unread badge) isn't drawn on the desktop
  (`WorldView.tsx:284`, `!lamp`); nothing on screen says "3 unread" or "ringing" unless the phone is out. The weapon
  wheel prints a "P Phone" hint and that is all.
- **No phone in a car.** `P` is the car's rear camera (`car/controls.ts:67`), taken before the phone's (IN:190).
- **It is small.** 300×620 scaled 0.7 (CSS:41–55) ≈ 210×434 px, body text ≈ 10 px effective. "Text size" changes
  the root's font size, but the sheet has 89 font sizes in px and none relative: almost nothing moves.
- **The keyboard is half there.** Arrows, Enter, Backspace, Esc (W/index.ts:176–197) over a flat list of
  `[data-nav]` (UI:241–285): one column count a screen, so a header button skews every grid; message bubbles
  (react, reply, retry), the camera's controls, the police board's buttons, the transport fleet's `<select>` have no
  `data-nav`; the search fields have no way out by key.
- **Keys leak.** The keypad's digits also reach the weapon keys (S/people.tsx:444 → IN:288–297); the viewfinder's
  key repeats fall through to the walker (W/camera.ts:127). Every other world key stays live under the phone.
- **Notices live elsewhere.** A text with the phone out on another app: a tone and a badge, no banner
  (W/index.ts:529). Do-not-disturb silences the tone but still peeks and still pops calls. Nico's texts are a HUD
  feed (`world/crime.ts:118`, last six, not kept), the car alarm a toast (`car/cars.ts:1234`), job orders their own
  toasts. The home badge leaves Vortex out, the HUD's counts him. A missed call clears only by opening its thread.
- **Jobs is one endless page.** Five boards down one scroll (S/money.tsx:354–363), the police board shown to
  everyone (:357), ~100 strings inline (`pt ? … : …`) outside the i18n, and the same boards again in `JobDesk.tsx`.
- **Two waypoints.** The phone's GPS route and `hud.lamp.waypoint` (set by every job button) don't know each other;
  the GPS target, mode and north-up are lost on a reload.
- **Apps, one by one**: Messages jumps to the bottom on "Older" (S/messages.tsx:179), no captions, links, search,
  group members/rename/leave (the API has them, W/data.ts:126); photos can't be reacted to. Calls: a group video
  shows one face (S/call.tsx:55), the server rings any online user with no check (SRV:250) while a text needs a
  contact (API). Camera: aim by key steps, the header promises a wheel zoom that isn't wired (W/camera.ts:133).
  Gallery: no next/previous. Bank repeats the ATM screen. Store is a shell (a local tick). Vortex speaks with the
  browser's en-US voice.
- **Look**: the light theme is five variables against 48 hard-coded `#fff`; 19 animations and no reduced-motion
  rule; five rules declared twice, three unused; 180 inline styles; 15 unused strings.
- **Plan 21 never built**: the lock glance, the world's clock in the status bar (it shows the machine's), two home
  pages, the app manifests and Store installs, icon-zoom motion, right-click = back, **Message / Call on a person in
  the world**, "on a call" on name tags, links, the offline notice, voicemail, `/dev/phone`.
- **Tests**: Pest 12, world-server 5, e2e `phone.spec` 8 (last touched 11-06 — it looks for `[data-phone-key]` and a
  torch button, both gone since plans 87 and 125: probably red). Nothing covers Settings, groups, reactions, the
  keypad, decline / text instead, the Store, Bank, Jobs, the light theme.

## What we take from the games

| | GTA V | GTA VI (out 2026-11-19; from guides, not played) | Ours, between |
|---|---|---|---|
| Out / away | ↑; slides up bottom-right; never pauses | ↑; the character takes it out, the camera closes in behind the hand | ↑ (and P on foot); the body takes it out, the camera leans in a little, the screen rises large at the right |
| The mouse | still the camera; no cursor on the phone | — (console) | still the camera; no cursor |
| Moving on it | arrows, Enter / LMB, Backspace / RMB, wheel scrolls, one option key | D-pad over round icons, the pointed app's name below | the same keys; round icons; the name below |
| Home | 3×3, status bar | round grid under a **Reminders** card (what you missed) | Reminders card + grid, real pages |
| Notices | cards stacked over the minimap | Reminders collects them | both: cards over the minimap, kept in Reminders |
| A call | the phone rises ringing | take it out to answer; some offer accept / decline | a card rings: ↑ answers, Backspace declines; the phone stays in the pocket |
| Apps | a browser for the rest | apps only; they arrive with the story | apps only; job apps arrive with the job; a Store for the optional ones |
| Driving | usable | first person, hides the road (the complaint) | usable, smaller, no camera move |
| Complaints | calls nobody asked for, slow stepping, long contact lists | hides the view, hard to drive, no keypad | Do-not-disturb that holds, decline always there, type-to-search, hold-to-repeat arrows |

Not verified by the research: any size or timing in either game, GTA VI's grid and back key. Numbers below are ours.

## The idea

**The phone never takes the game away.** It comes out in a third of a second, the mouse keeps looking, WASD keeps
walking or driving, and it goes away the moment you aim. Everything on it is reached with five keys and the wheel.
What it has to tell you while it is in the pocket comes as a card over the minimap and waits in Reminders.

### Keys (pointer locked throughout)

| | In the pocket | Out |
|---|---|---|
| **↑** | take it out; a call ringing: answer | move |
| **↓ ← →** | — (arrows no longer walk or steer: WASD does) | move; ↓ from Home's last row puts it away *(tried in phase 2; dropped if it fires by accident)* |
| **Enter / LMB** | LMB is the world's | select |
| **Backspace / RMB** | a call ringing: decline | back; at Home: away. RMB held with a gun drawn is aim → away |
| **R / MMB** | the world's | the screen's option (a bubble's reactions and reply, a contact's menu, the camera's mode) — shown in the soft keys *(the key is fixed in phase 2 against the bindings table)* |
| **Wheel** | the camera's zoom | scrolls the list; Camera and Maps: zoom |
| **P** | take it out (on foot; in a car P stays the rear camera) | away |
| **typing** | — | Enter on a field: every key goes to it; Enter sends; ↑/↓ leaves it. Letters on a list = search |
| the rest | — | WASD, run, jump, crouch stay the world's. Drawing a weapon, the wheel (Tab), a use (E), build, the pack: away first |

- **Esc** can't be a phone key: with the pointer locked Chrome keeps it (memory: Esc and pointer lock). A lost lock
  while the phone is out puts it away and the pause menu takes over, as with nothing open.
- **Soft keys**: one line at the foot of the screen says what Enter, Backspace and the option do *here*.
- **Focus** is by place, not by index: an arrow goes to the nearest thing in that direction (`UI` `useNav` redone),
  the arrows repeat when held (after 350 ms, every 70 ms), lists wrap, a screen remembers where you were.
- **Maps** needs no cursor: the mouse-less GTA pause map — arrows slide the map under a fixed centre mark, the wheel
  zooms, Enter drops the waypoint on what is under the mark.

### The object on screen

- On foot the body takes the phone out (the acts exist: plan 137) and the camera leans in over the shoulder — a
  small move (≈ −15 % distance, the character pushed left), eased in 0.3 s, gone when it is put away. Not first
  person, never in a vehicle, off with reduced motion and with the look-around key.
- The screen rises at the right as the hand comes up: **52 % of the view's height on foot** (min 460, max 680 px —
  today's is 434 px at most), **40 % in a vehicle** and lower in the corner, so the road stays in view. A setting:
  Small (44 %) · Normal · Large (62 %). *(First written as 44 % / min 420, which made it smaller than today's on a
  900 px window — put right while drawing the mocks, 2026-12-06.)*
- Type in `rem` of the phone's root so "Text size" works; body text ≥ 13 px effective at 1080p.
- No boot on the pull-out (the 1.9 s portal plays once, behind the first open, never blocking a key).
- First person: the same screen; the hands hold the phone as today (`tp/hands1p.ts`).
- The phone in the hand shows the look's home screen (`chars/props.ts phoneScreen`), in your case's colour.

### Notices

One way in, `notify()` in the phone's chunk, for texts, missed calls, job orders, Nico, the car alarm, a new app:

- **A card over the minimap**: face, name, first line, the app's mark. 5 s, three stacked at most, newest on top;
  with the phone out, the same card slides down inside its screen.
- **A call**: a card that stays while it rings (30 s) — `↑ Answer · Backspace Decline` — with the ringtone from your
  body as today. Answering puts the phone to the ear without opening the screen (↑ again opens it); "text instead"
  and "remind me" are on the open phone.
- **Reminders**, the card at the top of Home: unread threads, missed calls, notices not yet seen, newest first;
  Enter goes to the thing. Read from the API where the thing is stored (threads, calls); the rest kept in the
  phone's settings JSON (last 30).
- **On the HUD, always**: a small phone mark by the minimap with the unread count; it shakes while ringing.
- **Do-not-disturb**: no card, no tone, no ring — the mark's count only. A call goes to missed.
- **The jobs' people text you**: Nico, Dispatch, the desk sergeant, the foreman, the client become contacts with
  threads kept by the API (as Vortex's is), so their texts are in Messages after a reload.

## Forks (decided 2026-12-06)

- **F1a** the mouse stays the camera; the phone is keys, wheel and the two buttons (GTA V on a PC).
- **F2a** between the two: the body takes it out, a small camera lean, a large screen at the right; smaller and
  still in a vehicle.
- **F3a** three looks mocked first, one chosen (A Vortex Mobile polished · B clean, round, GTA VI's iFruit ·
  C plan 125's look F).
- **F4a** ↑ takes it out everywhere, P too on foot; the arrows stop walking and steering.
- **F5a** GTA's feed over the minimap, a call as a card (no phone rising), Reminders, DND = the count only.
- **F6a** one app a job, arriving with the job; Jobs itself short.
- **F7** new apps: **Weather** and **Car** here; **Feed** → plan 174; **Ride** → plan 175.
- **F8b** the Store stays and installs for real.
- **F9b** (plan 174) the feed with following, two tabs, notices, the cast posting.
- **F10b** (plan 175) the ride is driven in the world, always.
- **F11c** desktop only.
- **F12a** 173 the phone, 174 the feed, 175 the ride.
- **F13a** one stop, at the mocks; then every phase straight through, a commit a phase, stills at the end.

Taken as recommended, not asked: **Phone and Contacts become one app** (Contacts · Recents · Keypad; favourites
pinned on top) — GTA VI's one way to call, and a place in the grid freed; **no lock screen** (neither game has one:
the `lock` screen type and the lock wallpaper go, the call card uses the home wallpaper); **the status bar shows
the world's clock**; **anyone online may still be called** (as today) but a caller who isn't a contact is named
"Unknown · their name" and DND refuses them; **Vortex stays an app**.

**F11c, as I read it**: narrow / touch screens keep today's shell — the bottom sheet, taps, the free pointer, the
dock's button — and get no design or test time. The screens are shared code, so fixes inside an app show there
too; the new look's tokens are scoped to the desktop shell, the new apps and the Store aren't listed there. If "as
it is today" must mean pixel-for-pixel, the old folder is frozen as a copy instead (≈ 14 k lines kept twice) — say
so before phase 4.

## Guardrails

- **The page budget**: everything stays in the `yutopia-phone` chunk (lazy); the page keeps only the key handler,
  the HUD mark and the card. New apps are their own lazy chunks behind their manifest. Limits raised if measured
  and noted (memory: budgets).
- **No new `Player` field** (Colyseus' 64, memory): car and weather read what the room already carries; notices go
  by message. Strings on the wire under 255 bytes.
- **The server decides** who may be rung, what a job app shows, where my car is. The client never trusts its own
  list of installed job apps.
- **Camera capture** stays queued after the frame (memory: WebGL readback hitch).
- **Tests**: localized specs only, on a prod build (:3107 / :3109), never the whole e2e; other sessions share the
  dev world — check before a run; Pest against an isolated database, never the dev one; a snapshot before any spec
  that swaps the world.
- **Nothing costs** unless an Economy setting says so (the jobs' rule).
- **PT and EN** for every string, in `i18n-phone.ts`; no inline `pt ? :`.
- **Reduced motion and Low**: fades, no camera lean.

## The phases

**0 — Ground.** `phone.spec` green again on today's HUD. `/dev/phone`: every screen of every app on one page, both
themes, three sizes, no world joined (the sheet the mocks and stills come from). Unit tests for the nav
(`useNav`'s moves over a fixture grid). Measure and note: the chunk's size, the cost of a frame with the phone out
(Maps draws ~33 fps while open). The key leaks fixed (keypad digits, viewfinder repeats).

**1 — Mocks (the stop).** `design/phone173/`, HTML → PNG, each over a real still of the world at 1920×1080:
- three looks × four frames: Home with Reminders · a Messages thread · on foot with the camera lean and the phone
  out · in a car with a call card and two notice cards over the minimap;
- then, in the look chosen: every app's main screen (Phone, Messages, Camera, Gallery, Maps, Bank, Settings, Store,
  Weather, Car, Jobs, the five job apps, Vortex), the soft keys, light and dark, the three sizes, the HUD mark.
Exit: a look chosen, the frames approved.

**2 — The keys.** The pointer stays locked (`setOpen` no longer touches mouse look; the lock's loss puts it away).
↑ / P / Backspace / RMB / LMB / wheel / option as in the table; the arrows leave `up/down/left/right` on foot and in
vehicles (bindings, the controls page, the hints). Focus by place, held-arrow repeat, per-screen memory, typing
mode, letters = search. Every control of every screen reachable: a test walks each `/dev/phone` screen and fails on
a button no arrow path reaches. What puts it away (a weapon, Tab, E, aim, build, the pack, swimming, a Strike
match). The soft keys line.
Exit: every flow of the audit done without a pointer; a spec walks with the phone out and turns the camera.

**3 — The object.** The sizes (52 % / 40 %, the setting), `rem` type, the rise tied to the body's act, the camera
lean on foot (`tp` camera: one more offset, eased), the vehicle placing, first person, no boot in the way. The
phone works in a car, on a bike, as a passenger; the driving pose (one hand off the wheel — a new clip if plan
137's library has none).
Exit: stills on foot / car / first person, day and night; opening to a usable Home under 350 ms.

**4 — The look.** The chosen look as tokens (one set, dark and light — no colour outside them); round icons, the
status bar (world clock, signal, DND moon, a dot on a call), Home (Reminders, grid, the pointed app's name, real
pages), motion (an app grows from its icon, back slides, 150–220 ms; reduced motion fades). The sheet cleaned:
doubles, dead rules, inline styles into classes. The phone in the hand redrawn to match.
Exit: `/dev/phone` in both themes against the mocks; contrast checked.

**5 — Notices.** `notify()`, the cards over the minimap, the call card (answer / decline without the phone), the
HUD mark, Reminders, DND that holds, one badge count everywhere, missed calls cleared when seen. Job texts as
threads from their people (API: a thread kind for a named NPC sender; migrations; Pest). The car alarm and the
jobs' orders through `notify()`. "On a call" on players' name tags.
Exit: world-server tests for ring / decline / DND; a two-browser spec: a text and a call reach someone mid-walk
without their camera stopping.

**6 — The apps we have, one by one** (each its own commit):
1. **Phone** (with Contacts): tabs, favourites on top, type-to-search, a contact's card (Text · Call · Video · Go
   to · Remove with a confirm), the keypad taking its digits, **Message / Call / Add on a person in the world**
   (the person menu and `PersonCard`).
2. **Messages**: the "Older" jump; the option key on a bubble (react, reply, retry, copy); reactions on photos;
   captions; links; a **map pin** as an attachment (Enter sets the route); a group's page (members, rename, leave,
   mute); search in a thread.
3. **Calls**: every face in a group video; the same rule for ringing and texting; the pill kept; decline always
   one key.
4. **Camera**: the mouse aims (it is the camera now), the wheel zooms, LMB shoots, the option turns to selfie;
   smile and wink; keys in the soft line. **Gallery**: ← → between photos.
5. **Maps**: the centre-mark map, type-to-search, **one waypoint** (the jobs' buttons and the wheel's waypoint are
   the GPS's target), the target kept over a reload, a redraw only when something moved.
6. **Bank**: one screen shared with the ATM.
7. **Settings**: size, text size that works, volume, DND, the app order, tones previewed on focus.
8. **Vortex**: his card and thread in the look; his voice picked by the page's language.

**7 — Apps as manifests, the Store.** `{ id, name, icon, tint, chunk, kind: base | optional | job, badge }`; the
route and Home read the list; `settings.installed` and the order really used. The Store installs and removes the
optional ones (Weather, Car, later Feed and Ride), kept in the account; a new app says so with a notice.
Exit: Pest for the setting; a spec installs, reloads, finds it.

**8 — One app a job.** Dispatch (transport), MDT (police), the burner (criminal — its own shell colours when the
burner is the phone in hand), Works (builder), Cases (detective): each appears on hiring and goes on quitting,
granted by the server's job state. Each board cut to its job's main loop first, the rest a level down; all
strings in the i18n; `JobDesk` shares the same components. Jobs itself: my jobs, on / off duty, openings.
Exit: a localized spec a job — hired, the app arrives, its main task done by keys.

**9 — Weather.** Now, the next hours, tomorrow, from plan 65's schedule (snow, rain, fog and when it lifts, the
temperature); the status bar's small mark.

**10 — Car.** My car on the map with a route to it, locked / alarm, its state (damage, fuel, tyres — plans 92–99),
"flash the lights" to find it. The server answers for my car only.

**11 — Checks.** Unit, world-server and Pest tests of the phases; the localized specs on a prod build; the budgets;
the frame with the phone out against phase 0's number; reduced motion, Low, contrast, PT/EN; stills of every screen
(`design/phone173/built/`); PROGRESS and the memory note.

Order: 0 → 1 (stop) → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11.

## Decided today for the next two

**Plan 174 — the feed** (F9b): post a photo or video from the Gallery with a caption and where it was taken (Enter
sets the route); like, comment, a profile a person; **follow**, two tabs (City · Following); likes and comments
arrive as notices; the cast's NPCs (plan 120) post now and then; you delete yours, admins anyone's. An optional app
from the Store. To settle then: moderation and reports, the photo quota, what an NPC posts, the feed's API cost.

**Plan 175 — the ride** (F10b): a destination picked on the map, the fare and the time shown, an NPC driver (plan
143) comes in a real car, you sit in the back and are driven there — always in the world, no skip; paid from the
bank (an Economy setting, off by default). To settle then: where a taxi may stop, a ride shared by two, what
happens if you get out early or the car is wrecked.

## Progress

- 2026-12-06 — planned; forks decided one by one.
- 2026-12-06 — **phase 0 (ground) done.** Leaks closed: the keypad's digits no longer reach the kinds (lamp UI,
  `ctl/input.ts`) or the quick slots (old UI: `dark/index.ts`'s capture handler drew slot 2 and ate the "2" —
  digits are the phone's while it or its camera is up); held camera keys fire once (`phone/camera.ts` ONCE);
  Tab under the viewfinder is the selfie, not the wheel. Grid moves are one pure function, `phone/nav.ts` (+ test).
  `/dev/phone` draws all 36 screens from fixtures (`/dev/phone/one?s=…` one at a time). `phone.spec.ts` back to
  green on a prod build with the Metal flags (7 passed, 1 skipped): the dock mark it waited on is gone since plan
  125 (phase 5 adds one), and it now proves the keypad leak. Page chunk 681.7 KB (681.6 before), phone chunk
  marker unchanged.
- 2026-12-06 — **phase 1 (three looks) mocked:** `design/phone173/` — A Vortex Mobile, B Daylight, C Street, each
  as Home, a thread, on foot, in a car (`sheet-looks.jpg`). Sizes corrected while mocking: 44 % of the view's
  height was smaller than today's 434 px — now 52 % (460–680 px), 40 % in a vehicle.
- 2026-12-06 — **look A, Vortex Mobile, chosen** (I'd recommended C). Phase 1's second set (every app in the chosen
  look) is drawn by `/dev/phone` itself as phase 4 lands, not as separate HTML; phases 2–11 straight through (F13a).
- 2026-12-06 — **phase 2 (the keys) built.** The pointer stays locked with the phone out (`setOpen` keeps mouse look
  on a fine pointer; a touch screen keeps the old way); the lock let go while it's out puts it away. The phone's keys
  are taken first (`ctl/input.ts onPhoneKey`, registered before every other handler — the dark's R reload and quick
  slots no longer fire under it): arrows, Enter, Backspace, **R the option** (a `contextmenu` on the focused thing;
  `data-opt` names it), P away; LMB select, RMB back (a gun out: away, the aim goes on), MMB the option, the wheel
  steps the list (`wheelTo` for a screen's own). ↑ takes it out or answers a ring; Backspace declines a ring.
  The arrows are gone from driving (`car/controls.ts`) and from the camera's default keys, and stripped from saved
  bindings (`PHONE_CODES`). Focus by place (`nav.ts navPlace` + tests): every button, field and `[data-nav]` is a
  target, up/down wrap, left/right fall to reading order; arrows held repeat after 350 ms every 70 ms; a screen
  remembers where you were; Enter on a field types in it (↑/↓ leave it), on a `<select>` steps it. Away by
  itself: Tab, a use, the pack, B, O, swimming, a Strike match. The soft keys line (⏎ · ⌫ · R) replaces the hint.
  `e2e/phone-reach.spec.ts` walks all 31 screens of `/dev/phone` by the arrows (dev server): every control reached.
  **Dropped:** letters = search — WASD walks with the phone out, so letters stay the world's; search is the field
  at the top (Enter types in it). Karts keep their arrows (their own game).
- 2026-12-06 — **phase 3 (the object) built.** The dock stands 52 % of the view's height on foot (460–680 px;
  Settings' new `size`: Small 44 % · Large 62 %, in shared + the API's `clean`), 40 % in a vehicle (340–520 px),
  lower in the corner (`hud.phone.car`); 562 px at 1080p, today's was 434. Every font of the sheet is
  `calc(px × --ts)`, so Text size moves them all (90 of them). The camera leans in on foot (`tp.phoneLean`:
  −15 % distance, me pushed left, eased ~0.3 s; never aiming, in a vehicle, with reduced motion or on Low). The
  first open's portal plays as a veil over a live Home (no key waits on it). In a seat the right hand leaves the
  wheel and holds the phone at the chest (`cars.ts phoneArm`, eased; a call keeps the body's own ear pose); on a
  bike the hands stay on the bars. The away keys (a use, Tab, the pack) act on foot only — in a seat E and Q are
  the gears.
- 2026-12-06 — **phase 4 (the look) built.** Look A as tokens on `.layer`, one set a theme (`.light` day: frosted
  lilac page, ink text; `--btn` for every round and pill button), and a `.night` reset for the screens that stay
  dark in either theme (a call, a video call, a photo, About, Vortex, the peek, the call pill — all were dark ink on
  dark in light). Round icons 4 across, 12 a page with real pages (← → at the grid's edge flips, dots under it),
  the pointed app's name over the dock, **Reminders** on Home (unread threads not muted, up to 3, `data-reminders`).
  The status bar reads the world's clock (`controller.worldHour`), a DND moon and a dot on a call. Motion: an app
  grows from its icon (`--from`), back slides, 150–220 ms, reduced motion fades. Text size normal is 1.1 (large
  1.24, small 0.98); the Store's poster headline is capped so it holds at large. Sheet cleaned: `.widget*`,
  `.grid`, `.app`, `.soon`, `.hint` gone, inline colours into classes (`subUnread`, `reactReply`, `photoMeta`),
  the light exceptions last in the file. The phone in the hand (`props.ts phoneScreen`) redrawn in A. Checked:
  `/dev/phone` dark / light / light-large sheets read by eye, `phone-reach.spec` 31/31, biome + tsc clean.
- 2026-12-06 — **phase 5 (notices) built.** One way in, `Phone.notify()`: on the desktop HUD a card over the
  minimap (`lamp/LampPhone.tsx`, in the feed's column above its lines: a face or the app's mark, who, the line;
  5 s, three at most, newest on top), the phone out — a banner slides down inside its screen, the old shell (narrow,
  touch) — the peek as before. **A call is a card** that stays while it rings (`↑ Answer · ⌫ Decline`), the phone
  doesn't come up; answered from the card it goes to the ear (`CallView.ear`, Player.phone "call"), ↑ again opens
  it. **The phone's mark** by the map: one badge count (unread texts and missed calls not muted + notices not seen),
  it shakes while ringing. **Do-not-disturb holds**: the world-server doesn't ring a dnd callee — a missed call at
  once (`features/phone.ts`, + rooms.test); no card, no tone, the count only. **Reminders** holds unread threads and
  the notices kept (`settings.notices`, the newest 30 — shared `parseNotices`, the API's `cleanNotices`, Pest);
  Recents opened reads the missed calls. **The jobs' people text you** as their own threads (API kind `npc`, keyed
  `npc:<who>:<uid>`, no migration — the columns fit; read-only, 422 on a reply; Pest): Nico's car offers and
  warnings, Dispatch's word and each load taken, the desk sergeant's calls to the officers on duty, the foreman's
  contract, the client in their own name (`world-server/src/job-texts.ts`, one a person a player every 2.5 s; the
  feed's toasts stay). Both languages (`meta.pt`). Their face is the job's mark in its tint (`NpcFace`, shared
  `JOB_PEOPLE`). The car's alarm is a notice (`cars.ts host.notify`). A player on a call shows ☎ by their name.
- **Phase 6.1 (Phone with Contacts) — 2026-12-06.** One app, tabs **Contacts · Recents · Keypad** (Contacts first;
  the Home grid lost its Contacts icon — `contacts` without a view opens this tab). **Favourites on top** (their star
  on the row), then who's in this space, then the rest and Vortex. **Type-to-search**: a letter on the list that
  isn't a walk key (nor R, the option) goes to the search field (`Phone.typeTo`), every key the field's from there.
  The option key on a contact's row calls them. A contact's card: Text · Call · Video · Go to; **Remove asks** (the
  second press within 4 s). **A person in the world** — their card and the people list — gets Text · Call · Add
  contact (`PersonPhone.tsx`; the phone's chunk loads on the first press; `loadContacts` shares a load under way).
  The keypad took its digits since phase 0.
- **Phase 6.2 (Messages) — 2026-12-06.** "Earlier messages" keeps your place (it jumped to the foot: only a new
  last message scrolls down now). **The option key on a bubble** opens its bar — react, reply, copy, retry (a
  failed one: Enter retries too) — on photos and places as well (**reactions on photos**). **Captions**: what's
  typed in the composer goes with the photo (the tray says so). **Links** live (a new tab). **A place**: the tray's
  "Where I am" sends a pin (API `pin` → `meta.pin`, cleaned, Pest); Enter on it sets the route there (`goPin`, the
  GPS's one target). **A group's page** (ⓘ in its head): members (Enter: their card), rename (for everyone),
  mute, leave (asks; API's own PATCH/DELETE, now in Pest). **Search in a chat** (🔍 in the head): matches marked,
  Enter the next, Shift+Enter the one before, "2 of 5".
- **Phase 6.3 (Calls) — 2026-12-06.** **The same rule for ringing as for texting**: the world-server asks the API
  whom the caller may ring (`/internal/phone/reachable/{uid}?to=` — contacts, a conversation already, a group
  together; Pest) and rings only them; the rest end "unreachable" unheard (rooms.test swaps `callRules`; the API
  down: everyone, as asked — no anticheat for now). **Every face in a group video**: a tile each (theirs or their
  face), mine as the last tile, lit while they speak. **The pill kept** (with its ↑: the mouse is the camera, the
  phone comes up to hang up). **Decline is always one key**: ringing, Backspace / the right button declines from
  anything open on the call screen (the soft line says "Decline").
- **Phase 6.4 (Camera, Gallery) — 2026-12-06.** **The mouse is the camera's**: the pointer stays locked with the
  viewfinder up; the mouse aims (slower zoomed in; a selfie, the arm goes round — `Photo.look` through the view's
  `photoLook`), the wheel zooms, LMB shoots, the wheel's button (and R) turns it to selfie and back, RMB goes back.
  X steps the filter. **Smile and wink**: poses 9 and 0 (shared `PHOTO_POSES`, seen by everyone) held on the face
  (`Face` `expr`; face.test) — the wink a shape made at load from blink's one side (`winkOf`, shared per file; the
  same lid as a blink — /dev/life `?wink=1`). The keys in the viewfinder's line. **Gallery**: ← → between my photos
  (on the back button, or past either end of the actions — as Home's pages), "3 / 12" with ‹ › to click.
- **Phase 6.5 (Maps) — 2026-12-06.** **The map is a thing to move on** (GTA's pause map, no cursor): browsing (no
  way, no card, no search) the map is the first stop — arrows pan it under a fixed centre mark (held: the phone's
  repeat), the wheel zooms (`wheelTo`), Enter marks the middle: a friend, my car or pet, a building it's inside or a
  spot within 26 px, else "Marked spot" there; the card's Go takes the focus. R recentres, or turns the map (north /
  heading) while it follows me — the soft key says which. Letters search (`typeTo`); Back closes the card, then the
  search. **One waypoint**: the GPS's target *is* `hud.lamp.waypoint` both ways (`Gps.toWaypoint` / `fromWaypoint`):
  a job's button, the pause map or the wheel route the phone, and the phone's Go draws the radar's gold line; ended
  or arrived on either side, both go. On the desktop HUD the corner map isn't drawn (the radar is it); the turn
  banner stays. **Kept over a reload**: target, way and north-up in `localStorage` (`yutopia.gps`). **Painted only
  when something moved**: a signature (me, the view, the route, the police circle, a tile come — `PlanTiles.ver`)
  — idle, no paint at all (was 33 a second). The dev page exposes `__ph` / `__hud` / `__phone` to drive.
- **Phase 6.6 (Bank) — 2026-12-06.** **One screen with the ATM**: the machine's moves are `AtmMoves` + `useAtm`
  (`components/hud/AtmMoves.tsx`: take out 20–500 or another sum, put in all or another, the bank's answer, the
  notes) — the ATM draws them in its green bezel with its keypad and mouth (as before), the phone's Bank in its own
  look while I stand at one (the balance is above it; the other sum typed in a field, Enter sends). Back steps back
  through the moves before leaving the app. The four fixed buttons the Bank had are gone (and their strings).
  `/dev/phone/one?s=bank&atm=1` stands at a machine.
- **Phase 6.7 (Settings) — 2026-12-06.** **Phone size** and **Text size** (Small · Normal · Large) and the **theme**
  as choices under their label, each one a stop of the arrows. **Volume**: the phone's own sounds (rings, tones,
  keys, the line, Vortex) through one gain read at each sound (`sounds.ts mine()`), 0–100 in tens — − and + or a
  click on the bar, heard at the new level; others' phones ringing near me stay as loud as they are (positional).
  **Do not disturb** named so (was "Sleep mode"). **Home screen**: the apps in my order — Enter picks one up, ↑ ↓
  carry it (the focus rides with it), Enter or Back puts it down, "As it came" undoes it; Home reads it
  (`homeApps(order)`). `settings.volume` and `settings.order` in shared + the API's `clean` (Pest). **Tones heard on
  focus**: resting 0.28 s on a ring or text tone plays it (not the first focus on opening); Enter picks it.
- **Phase 6.8 (Vortex) — 2026-12-06.** His card and thread were already in the look (dark in both themes since
  phase 3: checked on the sheets). **His voice by the page's language**: his call lines come in both languages
  ("en␟pt", the cast's way — the API's `phoneCall`, Pest; the phone's own: the bad line, decline, Jenny, M. Vex, the
  1989 voicemail); the call shows and says the page's — Portuguese by a pt-BR voice, English by an en-US one, a man's
  name first where the browser has one, any of the language else (`voiceFor`, waiting for Chrome's late list); his
  texts after a decline go in the page's language. (Not heard here: the preview browser has no voices.)
- **Phase 7 (Apps as manifests, the Store) — 2026-12-06.** `components/hud/phone/apps.ts`: every app one manifest
  (`id, name, icon, kind: base | optional | job, tint, badge, cat, desc, soon`); Home (`homeApps(settings)`: on the
  phone, in my order), Settings → Home screen, the route (`canOpen`: an optional app not installed opens Home) and
  the Store read it. **The Store installs and removes**: GET puts it in `settings.installed` (kept in the account;
  the API and shared now drop repeats — Pest found them kept), on Home, and a notice says so ("Added to your Home
  screen", the Store's mark in the app's tint); Remove asks, then takes it off Home and out of the order. Weather and
  Car are listed SOON till phases 9 and 10 make them; Tape Deck, Snake '89 and the Horoscope stay SOON. The old
  "Maps · GPS" coming-soon row is gone (Maps is built in). Pest: installed kept, deduped, removed.
  `e2e/phone-store.spec.ts` (install → Home → reload → still there → remove) runs at phase 11, Weather made.
- **Phase 8 (one app a job) — 2026-12-06.** **Dispatch** (transport), **MDT** (police), **Burner** (criminal),
  **Works** (builder), **Cases** (detective) join the manifest as `kind: "job"` with their `job`: on Home only while
  the server's `hud.jobs` has me hired there (`onPhone`/`homeApps`/`canOpen` take `jobs`; quitting sends the route
  Home). Each opens on its **main loop** — the board's `part="main"` (Dispatch: my load and the board; MDT: the calls
  and the wanted; Burner: hot cash and the car list; Works: the contracts; Cases: the offer and the case) under a line
  with my duty and rank — and a **More** row goes a level down (`view: "more"`, `part="more"`: the fleet; the plates,
  radio, orders, records, evidence; Nico's texts and what to ask him; the yard; the how and the case editor). More is
  hidden when there's nothing in it (Dispatch below the Fleet boss, the MDT off duty). The counter's JobDesk shows
  the whole board (`part="all"`). **The burner** is a matte black candybar while its app is open (its own shell,
  screen and soft keys). **Hired somewhere new**: a notice "Cases is on your phone" (the first list the server sends
  is what I had). **The Jobs app** keeps my jobs (rank, XP, pay, duty, quit — and Open, to the job's app), the
  openings and anyone's own orders; the boards (and the MDT shown to everyone) left it. **Strings**: every board's
  `pt ? … : …` moved to `lib/i18n-jobs.ts` (`JobKey` in the `Key` union; added by the phone's chunk and by
  `screens/job-words.ts` where a board loads — `useJt()` fills "{x}"). `jobPlaceNear` takes a null map (the dev page
  crashed on it). `/dev/phone/one?s=home&jobs=all` is hired at all five with a little on each board.
  `e2e/phone-jobs.spec.ts` (hired at the HQ → notice + Cases on Home → keys open it → More / Back → the Jobs app's
  Open → quit, gone) runs at phase 11.
- **Phase 9 (Weather) — 2026-12-06.** **Weather** is made (no longer SOON; the Store installs it). Plan 65's
  schedule is a function of the clock, so the forecast reads it (`world/phone/forecast.ts`, tested): **now** is the
  room's (`state.weather`, the storm and the fog — an admin's call in it), the dev page's the schedule's; **the next
  8 hours** on the hour (`skyAt`, an admin's call holding till its `until`); **tomorrow** — São Paulo's next day: what
  it mostly does while people are up (a wet look wins when it comes down 3 h or more, a storm weighs most), its
  coldest and warmest, its hours coming down, its morning fog (`fogOn`). Looks: clear (the moon at night), cloudy,
  rain, sleet, snow, storm, fog — each an icon and a sky under the screen; lying snow and a called sky said so. A
  **mark in the status bar** (the look and the air) while it's on the phone. The labels go by São Paulo's hour, by
  the world's when an admin set one. `@yutopia/shared/clock` exported (the phone chunk keeps off the barrel).
- **Phase 10 (Car) — 2026-12-06.** **Car** is made (no longer SOON). **The server answers for my own cars alone**
  (`features/cars.ts`): `car:mine` → `car:mine { cars: MyCar[] }` (shared `car/own.ts`: where it is — parked, or
  the live car's —, plate, model, locked, its alarm going, driven, fuel, damage, at home), asked on opening and every
  3 s while open (`hud.myCars`); `car:flash` (from anywhere, the owner's alone, once in 2.4 s: `props.flashAt` —
  every client blinks it three times and taps its horn, heard 90 m) and `car:hush` (its alarm silenced from
  anywhere, the owner's alone). Server test: mine lists Ana's alone (Bia's empty), flash from 300 m off, a
  stranger's flash refused ("owned") and hush ignored, the owner's hush from afar. **The app**: each car a chip by
  its plate; a card with the plate, the model, how far and which way (or "being driven"), at home, the alarm
  blinking; **Route to it** (Maps' route, its target the car — hidden beside it or while it moves), **Flash the
  lights**, **Silence the alarm**; its state — locked (Lock / Unlock within the fob's 8 m, else said so), fuel (red
  under 15 %), and what's wrong (burnt, on fire, the engine, flat tyres, glass, the body % dented) or nothing.
- **Phase 11 (checks) — 2026-12-06. PLAN 173 DONE.** **Specs on a prod build** (`.next-prod173` on :3117, GPU
  flags, world snapshot exported before and imported after — it compares identical): `phone-store` 1 passed,
  `phone-jobs` 1 passed, `phone.spec` 7 passed + 1 skipped (as at phase 0), `phone-notices` 1 passed;
  `phone-reach` (dev page) 34/34. Unit: the phone's 9/9 (forecast 5), shared `car/own` + `weather` 23/23, the
  world-server's car test. Pest `PhoneTest` 17 passed, 1 failed (the known GD photo test, as before); users 4 before
  and after. **Budgets**: the page 684.7 KB gzip against 681.7 at phase 0 (+3.0 KB over phases 2–10 — the boards'
  strings, Weather and Car are in lazy chunks); the phone's chunk 23.4 KB; the other OVER lines were over before.
  **The frame with the phone out** (prod, 1920×1080, default, Low and Medium): away, Home, Maps and Weather all a
  median of 16.7 ms, p95 ≤ 16.8 — 60 fps, as at phase 0; no page errors. **Stills** of every new screen in
  `design/phone173/built/` — Home hired at all five, the five job apps (two with More), the Jobs app, Weather, Car,
  the Store — EN and PT, and dark/light for Weather, Car and Dispatch. Fixed from them: the weather's mark ran into
  the camera when the right of the status bar was full — it sits beside the clock now; "On duty" was pale green on
  the light theme — darker there. Reduced motion, Low and the larger text were covered by the phase 0–6 stills and
  the reach spec. Nothing new animates but the alarm's blink — and reduced motion turned every looping animation of
  the phone (that blink, the call's pulse, the typing dots, the spinners) into a 0.01 s strobe: they run once now.
- **Double check — 2026-12-06** (the user's "double check"; two reviewers read phases 6–11 cold, each finding checked
  against the code before it was fixed). **The plan's own words**: phase 8's exit asked for "a spec a job … its main
  task done by keys" — there was one (Cases) and More was clicked: `phone-jobs.spec` is now five tests, each hired at
  its place, the app arriving with its notice, opened, its main task done by the arrows and Enter (a load, a call, an
  order, a contract, a case — an empty board at that hour is a pass with a note), More and Back by keys, quit; Ana's
  jobs, duty and place put back after (an afterAll). Phase 9's "fog and when it lifts": Weather says "The fog lifts by
  10:30" (shared `fogGone`, tested). **Fixed**: a refused callee was logged on the call — and that log made the thread
  that let them ring next time; `call:add` skipped the reach rule (both: world-server test). Arriving at a waypoint a
  job gave cleared it for good, and a reload brought back a finished job's (the GPS keeps only targets set on the
  phone; the HUD's own stay theirs). Text on a stranger said "No connection" (now "Add them to your contacts first").
  A wink over a blink pushed that lid twice shut (the wink is 1 − blink now). The wheel in Maps only zoomed (it steps
  through the search and a place's card). Back lost the chat's own handling after the photo tray (one slot → a
  stack). `pin: []` was a 500 (Pest). A name search with nobody said "Nobody with that ID". **The forecast**: a storm
  never showed (6–14 min bursts inside each hour, sampled at :00) — each hour now reads its storm at its height, an
  admin's storm and fog calls and the world's hour, fog thinned by the storm as `fogTick` does; tomorrow's look follows
  its wet hours (tested over two months / ninety days). **The Car app**: a sedan had no name (its props leave the
  default out) and bikes, the scooter and the toboggan had raw ids; Flash only blinked if the two clocks agreed within
  2.4 s (a change seen is new now) and was offered while driven; `car:mine` parsed every object per ask, unthrottled
  (cars first, twice a second at most). A brand-new player's first hire had no notice (`hud.jobsIn`: an empty list
  said is a baseline). Left as they were (not plan 173's): shared `car.test` "the cars that live away from the lot"
  (dock-fork-lake-boathouse not level) and three wall-drawing tests in `rooms.test` time out.
  **The specs found two more** on the prod build: Weather crashed whenever the fog had been sent off (`fogTo` is
  "clear" then — every e2e spec sends it; none now, tested), and the spec read a town building's floor in Node, where
  the spaces aren't laid (`__yutopia.jobPlace(job)` reads it in the page). Then: `phone-store` 1 passed,
  `phone-jobs` 5 passed, `phone.spec` 7 passed + 1 skipped, `phone-notices` 1 passed; unit (client 18, forecast 9),
  Pest PhoneTest 17 + the known GD one, world-server phone 3/3 and the car test. Page 684.8 KB gzip (+0.1), the
  phone's chunk 23.7 KB. The world snapshot put back after, an export after compared identical.
