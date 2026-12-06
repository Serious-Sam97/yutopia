# Sound credits

- `lift/door-open.mp3`, `lift/door-close.mp3` — *Elevator Door* by PagDev,
  https://opengameart.org/content/elevatordoor (CC0). Cut to 1.7 s, levelled,
  mono; the close is the opening reversed.
- `car/*.mp3` — the engine: *The Dyno Sessions: 190E* by Chippy569 (Track
  Time Audio), a Mercedes-Benz 190E-16V on a dynamometer,
  https://freesound.org/people/Chippy569/packs/9658/ (CC0). Loops at about
  1,000 / 2,500 / 6,300 rpm with no load (`*-off-lo|mid|hi`: Freesound
  162515, 162518, 162521 by the exhaust — `ex-` — and 162516, 162519, 162522
  in the engine bay — `bay-`) and at about 1,300 / 2,550 / 6,200 rpm at full
  load (`*-on-lo|mid|hi`: 162506, 162509, 162512 and 162507, 162510,
  162513); `start` is 162528 (23_StartISmall_D6). Cut from the HQ previews,
  levelled to −20 dB RMS each (the game sets their mix), mono 96 kb/s. The
  revs are measured from each loop's firing frequency, not taken from its
  label (the "500" full-load one runs at ~1,290). Their seams are crossfaded
  as they're decoded.
- Everything else (`lift/chime`, `lift/button`, `lift/ride.wav`,
  `stairs/step-1..4`, `stairs/door-open`, `stairs/door-close`) — made for
  Yutopia by `tools/sfx-synth.mjs` (`node tools/sfx-synth.mjs` makes them
  again). A recorded one dropped in under the same name replaces it.
- `steps/*` — the steps (docs/plan/63-the-steps.md), picked by ear on `/dev/steps` 2026-11-01 from
  55 candidates. All CC0: cut into single steps (Freesound's HQ previews, by onset) or trimmed
  (OpenGameArt's, already single steps), levelled to about −22 dB, mono 80 kb/s; black ice plays
  ice's. `wood-*` *Wood Steps* by Phil25 (Freesound 208104); `hollow-*` *Footsteps on hollow wood*
  by florianreichelt (Freesound 459970); `carpet-*` *FootstepsCarpet* by MindlessTrails (Freesound
  509534); `tile-*` *Footsteps on Tiles* by RutgerMuller (Freesound 50725); `concrete-*` *Footsteps
  on concrete* by florianreichelt (Freesound 459964); `rock-*` *Stone Steps* by Phil25 (Freesound
  208103); `asphalt-*` *footsteps shoes walk road asphalt hard* by kyles (Freesound 637556);
  `grate-*` *Walking_and_running_on_a_steel_floor (sound samples)* by SoundsofTheMachine (Freesound
  809440); `sheet-*` *Footsteps On Metal* by IENBA (Freesound 834029); `earth-*`
  *Footsteps_6_Dirt_shoe* by monte32 (Freesound 353799); `felt-*` *FOLEY_Footsteps_Carpet_001* by
  conleec (Freesound 148466); `snow-*` *Footsteps or Walking in Hard Crunchy Snow* by mshahen
  (Freesound 559459); `deep-*` *Snow shoe steps (41, via qubodup)* by Corsica_S (OpenGameArt,
  41-snow-shoe-steps); `packed-*` *Walking in snow (42 steps, via qubodup)* by Corsica_S
  (OpenGameArt, 42-snow-and-gravel-footsteps); `ice-*` *Walking on Crunchy Ice (01/30/2014)* by
  courter (Freesound 447822); `slush-*` *Footsteps on slush* by xkeril (Freesound 611278).
- The weather's (docs/plan/65-the-weather.md, phase 9), picked by ear on `/dev/weather-sound`
  2026-11-02 from 41 candidates. All CC0 from Freesound (its HQ previews), made by
  `tools/sfx-weather.mjs` from `tools/sfx-weather.json`: the steps cut into single steps by onset
  and levelled to about −22 dB, mono 80 kb/s; the beds their steadiest 30 s, −24 dB RMS, stereo
  96 kb/s (the game crossfades the seam); thunder's peals cut and peaking at −3 dB, all six played.
  - `steps/grass-*`: *snd_footsteps_grass.wav* by drowsyprincess (Freesound 463854).
  - `steps/mud-*`: *Footsteps_Mountain_Boots_Mud_Mono.wav* by Nox_Sound (Freesound 548384).
  - `steps/wet-*`: *WetFootsteps.wav* by sqeeeek (Freesound 326543).
  - `steps/puddle-*`: *puddlewalk.wav* by j1987 (Freesound 106395).
  - `weather/rain-light.mp3`: *Light rain.wav* by Ryding (Freesound 96729).
  - `weather/rain-heavy.mp3`: *Rain heavy 2 (rural)* by jmbphilmes (Freesound 200272).
  - `weather/rain-trees.mp3`: *Soft Rain in Forest Raindrops fall on leaves* by Borgory (Freesound 678435).
  - `weather/rain-roof.mp3`: *January rain on a roof.aif* by mmorgaine (Freesound 333509).
  - `weather/rain-car.mp3`: *Ambiance_Rain_Inside_Car_Close_Roof_Loop_Stereo.wav* by Nox_Sound (Freesound 535870).
  - `weather/rain-water.mp3`: *Rain on pond* by Mjeno (Freesound 399281).
  - `weather/sleet.mp3`: *SleetNovember2014.WAV* by kvgarlic (Freesound 255741).
  - `weather/birds.mp3`: *Birds in the morning.wav* by Lord_Tarkus (Freesound 573283).
  - `weather/river.mp3`: *Water Stream 2* by sound368 (Freesound 786172).
  - `weather/drips.mp3`: *gully with water drips* by launemax (Freesound 249927).
  - `weather/thunder-near-*`: `a` *thunder 5 dry.wav* by elmoustachio (Freesound 476739); `b` *Thunder 07* by Emulius (Freesound 744722); `c` *Thunder Clap OWB KY 441x16.wav* by Dave Welsh (Freesound 194364).
  - `weather/thunder-far-*`: `a` *peal of thunder - distant* by bastipictures (Freesound 243782); `b` *Distant Thunder Clap_Gentle.wav* by mikala_oidua (Freesound 347562); `c` *Distant thunder in suburban area* by csengeri (Freesound 238743).
- The water's (docs/plan/66-the-water.md, phase 9), picked by ear on `/dev/water-sound`
  2026-11-03 from 65 candidates (the gasp and the breath a man's and a woman's, by the swimmer's
  gender). All CC0 from Freesound (its HQ previews), made by `tools/sfx-weather.mjs` from
  `tools/sfx-water.json` (`LIST=tools/sfx-water.json DIR=water`): the wades' and the soaked shoes'
  steps cut into single steps; the beds their steadiest 30 s; the rest cut into their events,
  peaking at −3 dB, mono 80 kb/s.
  - `steps/wade-shallow-*`: *Wading in Shallow Water.wav* by ryansitz (Freesound 342932).
  - `steps/wade-deep-*`: *River Wading Fast.mp3* by paulprit (Freesound 563555).
  - `steps/soaked-*`: *Feet Squelch* by eqavox (Freesound 683520).
  - `water/under.mp3`: *Underwater - seashore* by L.Finck (Freesound 815116).
  - `water/current.mp3`: *Hydrophone underwater flow* by Salomé_Lubczanski (Freesound 733812).
  - `water/pond-lap.mp3`: *Gentle lapping lake water waves cottage 24 96 180721.wav* by TRP (Freesound 573163).
  - `water/rapid.mp3`: *river rushing rapids close smooth liquidy detail.flac* by kyles (Freesound 454154).
  - `water/falls.mp3`: *Ambiance_Waterfall_Small_Close_Loop_Stereo.wav* by Nox_Sound (Freesound 698306).
  - `water/tread.mp3`: *water movements swimming around various splashes random.flac* by kyles (Freesound 637958).
  - `water/drip-body.mp3`: *dripping-laundry3.WAV* by maryannem (Freesound 528478).
  - `water/in-step-*`: *footsteps in a water puddle* by launemax (Freesound 249911).
  - `water/in-jump-*`: *Foley_Natural_Water_Jump_Mono.wav* by Nox_Sound (Freesound 585744).
  - `water/in-dive-*`: *splash body dive into water pool.flac* by kyles (Freesound 637823).
  - `water/in-fall-*`: *R23-45-Jumping Into Water.wav* by craigsmith (Freesound 480846).
  - `water/car-sink-*`: *glug_glug_glug.wav* by noisymichael (Freesound 661609).
  - `water/ice-crack-*`: *Breaking ice on frozen pond* by snds_good (Freesound 554856).
  - `water/stroke-breast-*`: *Creek Swimming.mp3* by JazzyBay (Freesound 435055).
  - `water/stroke-crawl-*`: *G54-26-Person Swimming.wav* by craigsmith (Freesound 438845).
  - `water/bubbles-*`: *Bubbles_01.wav* by cartoonrob (Freesound 588468).
  - `water/gasp-man-*`: *Gasp Inhale* by u3190 (Freesound 169931).
  - `water/gasp-woman-*`: *female sharp inhale sounds* by marythewitch (Freesound 535243).
  - `water/breathless-man-*`: *heavy breathing.wav* by simone_ds (Freesound 366077).
  - `water/breathless-woman-*`: *woman run and breath.wav* by MelvinJaepel (Freesound 435468).
  - `water/climb-out-*`: *water movement body step out of pool splash drips.flac* by kyles (Freesound 637948).
- The guns' (docs/plan/79-the-guns.md, phase 9), picked by ear on `/dev/gun-sound` 2026-11-12 from
  159 candidates. All CC0 from Freesound (its HQ previews), found by `tools/sfx-guns-search.mjs` and made
  by `tools/sfx-weather.mjs` from `tools/sfx-guns.json` (`DIR=guns`): cut into takes by onset, each to
  −3 dB peak, mono 80 kb/s (a reload's moment one take of a longer recording); the game sets their mix
  (`world/dark/voices.ts` GUN_LEVEL).
  - `guns/revolver-near-*`: *357 Magnum Revolver Gunshot with Tail* by Shark_Anthony (Freesound 683175).
  - `guns/revolver-in-*`: *Gunshot_001.wav* by Brokenphono (Freesound 344143).
  - `guns/revolver-far-*`: *Gun_Shot_86* by SignatureSoundsOrg (Freesound 876005).
  - `guns/shotgun-near-*`: *shotgun shoot* by MrGungus (Freesound 773873).
  - `guns/shotgun-in-*`: *Mossberg 500A - 1 shot and pump* by AnthonyChan0 (Freesound 159710).
  - `guns/shotgun-far-*`: *Very distant shot.wav* by moosegravy (Freesound 431828).
  - `guns/ak-near-*`: *Gun Version 2 without forward bolt* by SuperPhat (Freesound 414826).
  - `guns/ak-in-*`: *AR15 Indoors (open windows)* by modusmogulus (Freesound 815698).
  - `guns/ak-far-*`: *Distant Gunshot* by Resaural (Freesound 541164).
  - `guns/sniper-near-*`: *Sniper Shot in Field 3 (M2010 Enhanced Sniper Rifle ESR)* by qubodup (Freesound 855608).
  - `guns/sniper-in-*`: *Smith & Wesson 686 Plus 4 Inch Barrel .357 Mag* by AugustSandberg (Freesound 231248).
  - `guns/sniper-far-*`: *Distant Gunshot* by Resaural (Freesound 541164).
  - `guns/daybreak-charge-*`: *Laser Charge Up (Stronger)* by magnuswaker (Freesound 592573).
  - `guns/daybreak-fire-*`: *laser blast.wav* by pointparkcinema (Freesound 407251).
  - `guns/daybreak-ball-*`: *Scifi_Generator_Lp* by Euphrosyyn (Freesound 452768).
  - `guns/daybreak-burst-*`: *Ion Cannon* by qubodup (Freesound 814049).
  - `guns/daybreak-burst-far-*`: *Distant Explosion* by danlucaz (Freesound 517747).
  - `guns/draw-*`: *Gun draw holster.wav* by huddwink (Freesound 239959).
  - `guns/holster-*`: *GUN HOLSTER.wav* by MTJohnson (Freesound 426314).
  - `guns/revolver-dry-*`: *22lr revolver handling clicking foley* by serøutōnin--deprivəd (Freesound 677159).
  - `guns/shotgun-dry-*`: *Remington 870 pull up and dry fire* by areniporgen (Freesound 702662).
  - `guns/rifle-dry-*`: *A rifle being dry fired once* by serøutōnin--deprivəd (Freesound 725402).
  - `guns/case-snow-*`: *empty shotgun shells/casings hitting ground bouncing* by Metrolynn (Freesound 620929).
  - `guns/case-floor-*`: *BLLTShel_30CAL BULLET DROP_MP.wav* by MPierluissi (Freesound 460859).
  - `guns/shell-snow-*`: *Shotgun shell hitting ground* by toadridingbike (Freesound 759624).
  - `guns/shell-floor-*`: *12 guage shotgun shell drop* by MrGungus (Freesound 773860).
  - `guns/revolver-open-*`: *Weapon_Revolver_Hammer_Mono.wav* by Nox_Sound (Freesound 540065).
  - `guns/revolver-eject-*`: *Double Action Revolver Empty Chamber.wav* by shelbyshark (Freesound 501562).
  - `guns/revolver-speedloader-*`: *Revolver Reload Break 2* by tkane0512 (Freesound 722902).
  - `guns/revolver-close-*`: *Revolver Cocking.wav* by ajoyce86 (Freesound 240698).
  - `guns/revolver-cock-*`: *Cocking a revolver* by acidsnowflake (Freesound 402790).
  - `guns/shotgun-break-*`: *Single Barreled Shotgun Loading.wav* by sentryx86 (Freesound 52202).
  - `guns/shotgun-eject-*`: *Single Barreled Shotgun Loading.wav* by sentryx86 (Freesound 52202).
  - `guns/shotgun-shell-*`: *Shotgun Shell Load* by Bratish (Freesound 500293).
  - `guns/shotgun-close-*`: *Toy Double Barrel Shotgun Reloading* by JumboSizedFish (Freesound 693507).
  - `guns/ak-mag-out-*`: *Gun Ammunition Ejecting Thick.mp3* by mrrap4food (Freesound 618992).
  - `guns/ak-mag-in-*`: *Assault Rifle Reload* by qubodup (Freesound 815879).
  - `guns/ak-rack-*`: *Wasr RPK Charge Back1.mp3* by Pjkasinski3 (Freesound 171632).
  - `guns/sniper-bolt-open-*`: *Mosin Nagant Bolt.wav* by rammbostein (Freesound 263459).
  - `guns/sniper-bolt-close-*`: *Russian Mosin-Nagant Bolt.wav* by shelbyshark (Freesound 508244).
  - `guns/sniper-round-*`: *Pushing 50 Cal BMG Round into Magazine* by qubodup (Freesound 855580).
  - `guns/daybreak-cell-out-*`: *Arming a Sci-Fi Gun* by jackolous (Freesound 645778).
  - `guns/daybreak-cell-in-*`: *Arming a Sci-Fi Gun* by jackolous (Freesound 645778).
- The fight with Vortex's (docs/plan/88-vortex-fight.md, phase 5), picked by ear on `/dev/vortex-sound` 2026-11-14
  from 108 candidates. All CC0 from Freesound (its HQ previews), found by `tools/sfx-vortex-search.mjs` and made by
  `tools/sfx-weather.mjs` from `tools/sfx-vortex.json` (`DIR=vortex`): cut into takes by onset, each to −3 dB peak,
  mono 80 kb/s (his babble a 4 s bed of tape chirps the game cuts syllables from); the game sets their mix
  (`world/dark/voices.ts` VX_LEVEL).
  - `vortex/vx-hit-*`: *Water Bucket Hit FF206.aif* by martinimeniscus (Freesound 199453).
  - `vortex/vx-hit-dark-*`: *Distorted Impact* by Qvantor (Freesound 879269).
  - `vortex/vx-babble-*`: *Tape Forward & Reverse* by synth2 (Freesound 786141).
  - `vortex/vx-kkzzt-*`: *VHS Static Burst* by Assetsmith (Freesound 875404).
  - `vortex/vx-dodge-*`: *quick woosh* by florianreichelt (Freesound 683101).
  - `vortex/vx-whip-*`: *whip and crack sound* by JayRom01 (Freesound 615761).
  - `vortex/vx-bound-*`: *Paper Tear* by mattfinarelli (Freesound 652982).
  - `vortex/vx-free-*`: *Duct Tape Ripped Off.wav* by baidonovan (Freesound 187338).
  - `vortex/vx-rew-*`: *Fast Forward* by plasterbrain (Freesound 402451).
  - `vortex/vx-pause-*`: *vcr_click.wav* by airblock (Freesound 407720).
  - `vortex/vx-play-*`: *vcr_click.wav* by airblock (Freesound 407720).
  - `vortex/vx-steal-*`: *Swoosh* by woutertenbrink (Freesound 563879).
  - `vortex/vx-duck-*`: *Squeaky Toy 8* by qubodup (Freesound 861826).
  - `vortex/vx-radio-*`: *G#-Ab Minor Solo Synth Funk Loop 110bpm.wav* by williamkitchener (Freesound 568335).
  - `vortex/vx-hr-*`: *Bell 11.2 OS* by Sadiquecat (Freesound 791501).
  - `vortex/vx-dark-*`: *CP_Power_Down03_mid.aif* by stewdio2003 (Freesound 238373).
  - `vortex/vx-flicker-*`: *Lights Flicker On.wav* by mmaruska (Freesound 232447).
  - `vortex/vx-music3-*`: *Dark Atmospheric Drone (Time-Stretched, Seamless Loop)* by kkenny101 (Freesound 865550).
  - `vortex/vx-clones-*`: *DSGNRythm_Glitch, Stutter, One-Shot, Pitched, Chaotic, Hard, Digital_19_JW Audio* by JW_Audio (Freesound 832726).
  - `vortex/vx-pop-*`: *S24-24 Comedy cartoon cork pop.wav* by craigsmith (Freesound 676000).
  - `vortex/vx-strike-*`: *Punch* by danlucaz (Freesound 517744).
  - `vortex/vx-possess-*`: *Four_Voices_Whispering_6_wEcho.wav* by geoneo0 (Freesound 193818).
  - `vortex/vx-glitch-*`: *JPEG Glitch* by kenokenobingo (Freesound 449494).
  - `vortex/vx-down-*`: *Vinyl Rewind Dark 01* by loganzsound (Freesound 842582).
  - `vortex/vx-unspool-*`: *skipping glitch tape 5.wav* by CuddleNucks (Freesound 390146).
  - `vortex/vx-pickup-*`: *23_INSERTING VHS IN CASE.wav* by gear_clinkz (Freesound 613345).
  - `vortex/vx-grudge-*`: *Horror Sting* by Qvantor (Freesound 879279).
- The cars' (docs/plan/92-the-cars.md, phase 11): **candidates, not yet picked** (2026-11-16). All CC0 from
  Freesound (its HQ previews): the engines' sets cut into loops at each voice's revs by
  `tools/sfx-cars-engines.mjs` (`cars/engines/*`, from `tools/sfx-cars-engines.json`), the rest found by
  `tools/sfx-cars-search.mjs` and cut by `tools/sfx-weather.mjs` (`DIR=cars`, from `tools/sfx-cars.json`).
  Every candidate's recording and author is in `cars/manifest.json` and `cars/engines.json`; each sound the
  game keeps gets its own line here once the user has picked by ear on `/dev/car-sound`.
- The bikes' (docs/plan/101-the-bicycles.md, phase 8), from Freesound's HQ previews and OpenGameArt, cut and levelled
  (`bikes/manifest.json` lists each take):
  - `bikes/bell-a*`: *Bicycle ring bell* by lechufly (Freesound 405572).
  - `bikes/bell-b1`: *Bike, Bell Ding, Single, 01-01.wav* by InspectorJ (Freesound 484344, CC BY 4.0).
  - `bikes/bell-c1`, `bikes/bell-d1`, `bikes/freewheel-c`: *Bicycle Sounds* by antumdeluge (OpenGameArt, bicycle-sounds).
  - `bikes/freewheel-a`, `bikes/freewheel-b`: *bike_freewheel.aif* by tim.kahn (Freesound 74792, CC BY 4.0).
  - `bikes/ride-a`, `bikes/brake-a1`: *Bicycle Pedalling Rolling Braking_01* by Rudmer_Rotteveel (Freesound 719482).
- The skate's (docs/plan/104-the-skate-again.md, F12a — Tony Hawk's eleven slots a surface and the board's own),
  from Freesound's HQ previews, cut and levelled by `tools/sfx-skate.mjs` (`skate/manifest.json` lists each
  candidate and take; the ones where no recording exists for a surface reuse another's, no file):
  - `skate/roll-concrete-a`: *Skateboard Rolling in Pool.wav* by rokenjocu (Freesound 262083).
  - `skate/roll-concrete-b`: *Skate.wav* by BlackNeon1234 (Freesound 348329).
  - `skate/roll-concrete-c`: *Skateboard.wav* by lostphosphene (Freesound 250384, CC BY 4.0).
  - `skate/roll-wood-a`: *Rolling Wheels 2* by CJspellsfish (Freesound 727643).
  - `skate/roll-wood-b`, `skate/land-wood-b*`: *Skateboard Drive And Wooden Ramp.wav* by tjandrasounds (Freesound 196702).
  - `skate/roll-wood-c`: *Skateboarding Indoors* by neotronable (Freesound 346380).
  - `skate/roll-asphalt-a`: *skate board rolling* by bruno.auzet (Freesound 836284).
  - `skate/roll-asphalt-b`: *BPS-SKATEBOARDING RIDING-City Street-Pushing-Fast-Long Strides-1.wav* by bspiller5 (Freesound 478165).
  - `skate/roll-asphalt-c`: *skateboard_ride.wav* by PHetish (Freesound 398883).
  - `skate/grind-metal-a`, `skate/grind-jump-metal-a*`, `skate/grind-land-metal-a*`: *skateboard grinding on metal rail.wav* by 21100495 (Freesound 655371).
  - `skate/grind-metal-b`: *Skateboard_Grinds.wav* by BlackNeon1234 (Freesound 348326).
  - `skate/grind-metal-c`: *Skateboard Metal Grinding.wav* by rokenjocu (Freesound 262085).
  - `skate/grind-metal-d`, `skate/bonk-metal-b`, `skate/grind-land-metal-b*`: *Skateboarding Rail Slide* by C-V (Freesound 845524).
  - `skate/grind-concrete-a`, `skate/grind-concrete-b`, `skate/grind-jump-concrete-a*`, `skate/grind-land-concrete-a*`: *BPS-SKATEBOARDING GRINDS-Concrete Halfpipe-Truck Grinds.wav* by bspiller5 (Freesound 478166).
  - `skate/jump-concrete-a`, `skate/land-concrete-a`: *skateboard ollie* by nolimitkid (Freesound 515229).
  - `skate/jump-concrete-b`: *Skateboard_Ollie_Pop_Shove-It.wav* by mbezzola (Freesound 105076).
  - `skate/jump-concrete-c*`, `skate/land-concrete-b*`: *Skateboarding Tricks* by SoundBiterSFX (Freesound 746602, CC BY 4.0).
  - `skate/jump-concrete-d`: *skateboard kickflip* by nolimitkid (Freesound 515230).
  - `skate/jump-asphalt-a*`, `skate/land-asphalt-a*`: *Ollie.wav* by BlackNeon1234 (Freesound 348321).
  - `skate/jump-asphalt-b`, `skate/land-asphalt-b`: *Skateboard Trick* by DariusOW (Freesound 766416).
  - `skate/jump-asphalt-c`, `skate/land-asphalt-c`, `skate/kickup-a`: *Skateboard ride ollie then stop lift board.wav* by visionear (Freesound 540777).
  - `skate/jump-wood-a`: *Skateboard Ollie Interior 1 (1)* by Sheyvan (Freesound 568406).
  - `skate/jump-wood-b`, `skate/land-wood-c`: *skateboard1.wav* by Rbrtbiehl (Freesound 630645).
  - `skate/land-concrete-c`: *Skateboard_Heel_Flip.wav* by mbezzola (Freesound 105073).
  - `skate/land-wood-a*`, `skate/boom-a*`: *Skateboard ramp sounds.wav* by mikewest (Freesound 435213).
  - `skate/land-wood-d*`: *skateboard4.wav* by Rbrtbiehl (Freesound 630642).
  - `skate/land-metal-a*`, `skate/bonk-metal-a*`, `skate/grind-land-metal-c`: *Skateboard hitting metal rail.wav* by Bruno_Garcez (Freesound 243766).
  - `skate/bonk-wood-a*`: *Hitting wood against floor* by takeabeat (Freesound 464120).
  - `skate/bonk-wood-b*`: *Knocking on wood* by takeabeat (Freesound 464122).
  - `skate/bonk-concrete-a*`, `skate/bonk-asphalt-a*`: *Drive over Border.wav* by BlackNeon1234 (Freesound 348317).
  - `skate/bonk-concrete-b`, `skate/bail-c`: *Longboard hitting the ground* by gerardcatala (Freesound 153285).
  - `skate/bonk-concrete-c`, `skate/on-a`: *SPRTSkate_Drop-skateboard-ground-concrete_01* by nico-audio (Freesound 717547).
  - `skate/slide-concrete-a`, `skate/slide-concrete-b`, `skate/slide-jump-concrete-b*`, `skate/slide-land-concrete-a*`: *skateboard grinding on concreate slab.wav* by 21100495 (Freesound 655372).
  - `skate/slide-concrete-c`, `skate/slide-jump-concrete-a*`, `skate/slide-land-concrete-b*`: *BPS-SKATEBOARDING GRINDS-Slides-Concrete Ledge-Multiple Lands-1.wav* by bspiller5 (Freesound 478164).
  - `skate/slide-concrete-d`: *Skateboard_Skate_schlittert.wav* by mbezzola (Freesound 105081).
  - `skate/cess-concrete-a*`: *Powerslide* by jarrondesnudo (Freesound 581378).
  - `skate/cess-concrete-b*`: *powerslide (2).* by jarrondesnudo (Freesound 581379).
  - `skate/cess-concrete-c*`: *powerslide 3* by jarrondesnudo (Freesound 581380).
  - `skate/cess-asphalt-a*`: *skate board screech.wav* by pawsound (Freesound 154855).
  - `skate/push-a*`: *Skating* by MattyCauldron (Freesound 765875).
  - `skate/bail-a`: *Skateboard crash.ogg* by FOSSarts (Freesound 669937).
  - `skate/bail-b`: *skateboard pennyboard crashing.ogg* by FOSSarts (Freesound 669936).
  - `skate/spin-a`: *Skateboard wheel spinning - Long, Free* by Wastefield (Freesound 692069).
  - `skate/spin-b`: *skateboard wheels spinning* by nolimitkid (Freesound 515228).
  - `skate/spin-c`: *skateboard wheel spinning 4* by FOSSarts (Freesound 740131).
  - `skate/spin-d`: *SkateWheels.WAV* by jrsevers3 (Freesound 452874).
  - `skate/boom-b*`: *Stomping on wood* by takeabeat (Freesound 464125).
  - `skate/boom-c*`: *Dropping* by takeabeat (Freesound 464118).
  - `skate/on-b`: *skateboard drop 1* by FOSSarts (Freesound 740121).


- `strike/*` — the Strike Park's music, stingers and announcer (docs/plan/118-the-strike-park-polished.md, F11a),
  candidates picked on `/dev/strike-sound` (`strike/chosen.json`). All CC0, levelled (music −20 LUFS, stingers −16/−17,
  the voice −16, mono), MP3:
  `music-a.mp3` *Tension (loop)* by Tsorthan Grove, https://opengameart.org/content/tension-0;
  `music-b.mp3` *Eyes in the Shadows (loop)* by Tsorthan Grove, https://opengameart.org/content/eyes-in-the-shadows;
  `music-c.mp3` *Electric City (Part 1 loop)* by Tsorthan Grove, https://opengameart.org/content/electric-city;
  `music-d.mp3` *Espionage* by HaelDB, https://opengameart.org/content/espionage;
  `music-e.mp3` *Tension (from the album "It's time for adventure vol 2", track 12)* by Komiku (OGA account: Loyalty Freak Music), https://opengameart.org/content/tension;
  `start-a.mp3` *Riser Hit sfx 031.wav* by AudioPapkin, https://freesound.org/people/AudioPapkin/sounds/511874/;
  `start-b.mp3` *One hit (sonar inspired)* by xkeril, https://freesound.org/people/xkeril/sounds/736851/;
  `start-c.mp3` *Transition (hit and whoosh)* by xkeril, https://freesound.org/people/xkeril/sounds/736852/;
  `won-a.mp3` *Stage Clear* by Qvantor, https://freesound.org/people/Qvantor/sounds/878611/;
  `won-b.mp3` *Congrats! 2* by nomiqbomi, https://freesound.org/people/nomiqbomi/sounds/578572/;
  `won-c.mp3` *Level Up / Mission Complete* by Beetlemuse, https://freesound.org/people/Beetlemuse/sounds/528958/;
  `won-d.mp3` *Success* by Sjonas88, https://freesound.org/people/Sjonas88/sounds/538554/;
  `lost-a.mp3` *Dramatic Piano Sting* by Qvantor, https://freesound.org/people/Qvantor/sounds/879280/;
  `lost-b.mp3` *Dissonant Piano Sting 8* by nomiqbomi, https://freesound.org/people/nomiqbomi/sounds/578358/;
  `victory-a.mp3` *Victory (short sting)* by xkeril, https://freesound.org/people/xkeril/sounds/706753/;
  `victory-b.mp3` *Epic Sting* by iwanPlays, https://freesound.org/people/iwanPlays/sounds/438935/;
  `victory-c.mp3` *Finish Line Stinger* by SterlingRay, https://opengameart.org/content/finish-line-stinger;
  `defeat-a.mp3` *You've been trapped (short sting)* by xkeril, https://freesound.org/people/xkeril/sounds/706754/;
  `defeat-b.mp3` *Game Over Dark (gameoverdark)* by Robin Lamb, https://opengameart.org/content/game-over-dark-short-music-clips;
  `defeat-c.mp3` *Lose Game Short Music Clip* by Robin Lamb, https://opengameart.org/content/lose-game-short-music-clip;
  `voice/m/` *Voiceover Pack (male)* by Kenney, https://kenney.nl/assets/voiceover-pack;
  `voice/f/` *Voiceover Pack (female)* by Kenney, https://kenney.nl/assets/voiceover-pack. Freesound ones are cut from the HQ previews.
- Build mode's music (docs/plan/124-the-build-view.md), picked by ear on `/dev/build-music` 2026-11-24 from 12: light jazz and bossa in The Sims 3 build mode's spirit:
  all by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0. Levelled to
  −18 LUFS, 128 kb/s stereo; otherwise as published.
  - `build/bossa-antigua.mp3`: *Bossa Antigua* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Bossa%20Antigua.mp3 (CC BY 4.0).
  - `build/lobby-time.mp3`: *Lobby Time* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Lobby%20Time.mp3 (CC BY 4.0).
  - `build/cool-vibes.mp3`: *Cool Vibes* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Cool%20Vibes.mp3 (CC BY 4.0).
  - `build/daily-beetle.mp3`: *Daily Beetle* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Daily%20Beetle.mp3 (CC BY 4.0).
  - `build/hep-cats.mp3`: *Hep Cats* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Hep%20Cats.mp3 (CC BY 4.0).
  - `build/easy-lemon.mp3`: *Easy Lemon* by Kevin MacLeod, https://incompetech.com/music/royalty-free/mp3-royaltyfree/Easy%20Lemon.mp3 (CC BY 4.0).

- `animals/*` — the animals (docs/plan/126-animal-life.md), picked by Claude from Freesound (most downloaded
  first, the cleanest three of four kept); the user tests and we change what doesn't fit. All CC0: cut from the HQ
  previews by onset (`tools/sfx-animals.mjs`, its list `tools/sfx-animals.json`), high-passed, peaks to −3 dB, mono
  80 kb/s; the hooves looped. Each file's recording:
  - `crow-call-1.mp3`, `crow-alarm-2.mp3` — *crow.wav* by nigelcoop, https://freesound.org/people/nigelcoop/sounds/75162/ (CC0)
  - `crow-call-2.mp3` — *Crows_01.wav* by Q.K., https://freesound.org/people/Q.K./sounds/56233/ (CC0)
  - `crow-call-3.mp3` — *Raven call.wav* by deleted_user_958643, https://freesound.org/people/deleted_user_958643/sounds/328846/ (CC0)
  - `crow-alarm-1.mp3` — *BIRDFowl_Rooster Crow, Boisterous Cock, Cocorico* by harrisonlace, https://freesound.org/people/harrisonlace/sounds/842587/ (CC0)
  - `crow-alarm-3.mp3` — *Crows_02.wav* by Q.K., https://freesound.org/people/Q.K./sounds/56234/ (CC0)
  - `songbird-call-1.mp3` — *Low Whoosh Bamboo 4* by Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/706679/ (CC0)
  - `songbird-call-2.mp3` — *Birds chirping 04* by swiftoid, https://freesound.org/people/swiftoid/sounds/182500/ (CC0)
  - `songbird-call-3.mp3` — *birds chirping.mp3* by Antwash, https://freesound.org/people/Antwash/sounds/118577/ (CC0)
  - `songbird-alarm-1.mp3` — *Chicken Alarm Call full with Occasional bird sound* by Rudmer_Rotteveel, https://freesound.org/people/Rudmer_Rotteveel/sounds/316921/ (CC0)
  - `songbird-alarm-2.mp3`, `chicken-call-3.mp3` — *Chicken Single Alarm Call* by Rudmer_Rotteveel, https://freesound.org/people/Rudmer_Rotteveel/sounds/316920/ (CC0)
  - `songbird-alarm-3.mp3` — *Bird Freaking Out* by qubodup, https://freesound.org/people/qubodup/sounds/812026/ (CC0)
  - `duck-call-1.mp3` — *single quack from a duck* by Mikes-MultiMedia, https://freesound.org/people/Mikes-MultiMedia/sounds/418509/ (CC0)
  - `duck-call-2.mp3` — *quack.wav* by Reitanna, https://freesound.org/people/Reitanna/sounds/242664/ (CC0)
  - `duck-call-3.mp3` — *Ducks* by D4XX, https://freesound.org/people/D4XX/sounds/607226/ (CC0)
  - `duck-alarm-1.mp3` — *Mallard Duck Quack Flying Away.wav* by WavJunction.com, https://freesound.org/people/WavJunction.com/sounds/456770/ (CC0)
  - `duck-alarm-2.mp3` — *R30-32-Ducks Quack on Pond.wav* by craigsmith, https://freesound.org/people/craigsmith/sounds/479608/ (CC0)
  - `duck-alarm-3.mp3` — *WoodDucks1a.wav* by AlanCat, https://freesound.org/people/AlanCat/sounds/392406/ (CC0)
  - `goose-call-1.mp3` — *Geese.wav* by deleted_user_2104797, https://freesound.org/people/deleted_user_2104797/sounds/164484/ (CC0)
  - `goose-call-2.mp3` — *A squeaking goose* by antique98, https://freesound.org/people/antique98/sounds/160686/ (CC0)
  - `goose-call-3.mp3` — *Geese Fly Overhead - Sweden* by EpicWizard, https://freesound.org/people/EpicWizard/sounds/425488/ (CC0)
  - `goose-angry-1.mp3` — *Goose Hissing At Me.aiff* by ChunaawChika09, https://freesound.org/people/ChunaawChika09/sounds/581156/ (CC0)
  - `goose-angry-2.mp3` — *oca_enfadada_vr.wav* by UrbanSoundBcn, https://freesound.org/people/UrbanSoundBcn/sounds/384520/ (CC0)
  - `goose-angry-3.mp3` — *Goose Hiss* by el_boss, https://freesound.org/people/el_boss/sounds/740195/ (CC0)
  - `owl-call-1.mp3` — *owl_hooting_000102_0145S3 002-070 000-002 068-074.wav* by Gerent, https://freesound.org/people/Gerent/sounds/558396/ (CC0)
  - `owl-call-2.mp3` — *owl.wav* by Anthousai, https://freesound.org/people/Anthousai/sounds/398734/ (CC0)
  - `owl-call-3.mp3` — *Owl Hoot* by Breviceps, https://freesound.org/people/Breviceps/sounds/465697/ (CC0)
  - `gull-call-1.mp3` — *seagull echo 140bpm.wav* by Snapper4298, https://freesound.org/people/Snapper4298/sounds/166704/ (CC0)
  - `gull-call-2.mp3` — *Seagulls_short.wav* by Lydmakeren, https://freesound.org/people/Lydmakeren/sounds/510917/ (CC0)
  - `gull-call-3.mp3` — *Seagull on beach* by squashy555, https://freesound.org/people/squashy555/sounds/353416/ (CC0)
  - `pigeon-call-1.mp3` — *Dove.wav* by Rehanjo, https://freesound.org/people/Rehanjo/sounds/593598/ (CC0)
  - `pigeon-call-2.mp3` — *pigeon.wav* by squashy555, https://freesound.org/people/squashy555/sounds/319512/ (CC0)
  - `pigeon-call-3.mp3` — *Domestic Dove Coo* by haulaway, https://freesound.org/people/haulaway/sounds/735366/ (CC0)
  - `bat-call-1.mp3` — *Bonk Sound effect* by thecoolcookie17, https://freesound.org/people/thecoolcookie17/sounds/573047/ (CC0)
  - `bat-call-2.mp3` — *Bat chirp (close-up)* by coelhoigor, https://freesound.org/people/coelhoigor/sounds/455593/ (CC0)
  - `bat-call-3.mp3` — *Cartoon - Bat / Mouse Squeak* by Breviceps, https://freesound.org/people/Breviceps/sounds/445958/ (CC0)
  - `squirrel-call-1.mp3` — *Chipmunk - rodent - rat - squirrel angry or chattering* by CGVega, https://freesound.org/people/CGVega/sounds/554043/ (CC0)
  - `squirrel-call-2.mp3` — *squirrelly* by dollarstoredingus, https://freesound.org/people/dollarstoredingus/sounds/795975/ (CC0)
  - `squirrel-call-3.mp3` — *squirrel chatter w city.wav* by Littlebrojay, https://freesound.org/people/Littlebrojay/sounds/195440/ (CC0)
  - `squirrel-alarm-1.mp3` — *Squirrel Impression* by scottemoil, https://freesound.org/people/scottemoil/sounds/188438/ (CC0)
  - `squirrel-alarm-2.mp3` — *Small Evil Creature Attack Shout 1* by qubodup, https://freesound.org/people/qubodup/sounds/744792/ (CC0)
  - `squirrel-alarm-3.mp3` — *Squirrel, Grey alarm calls* by genghisattenborough, https://freesound.org/people/genghisattenborough/sounds/744596/ (CC0)
  - `hare-hurt-1.mp3` — *A rabbit is eating a cucumber* by davi-sh, https://freesound.org/people/davi-sh/sounds/482732/ (CC0)
  - `hare-hurt-2.mp3` — *bunny sneeze* by lucyve, https://freesound.org/people/lucyve/sounds/205576/ (CC0)
  - `fox-call-1.mp3` — *Barking 4.wav* by Mrthenoronha, https://freesound.org/people/Mrthenoronha/sounds/420447/ (CC0)
  - `fox-call-2.mp3` — *Dogs Barking.wav* by Mrthenoronha, https://freesound.org/people/Mrthenoronha/sounds/420451/ (CC0)
  - `fox-call-3.mp3` — *Fox Barking* by gadzooks, https://freesound.org/people/gadzooks/sounds/397655/ (CC0)
  - `fox-alarm-1.mp3` — *Fox Screams* by Soundburst, https://freesound.org/people/Soundburst/sounds/634005/ (CC0)
  - `fox-alarm-2.mp3` — *Fox scream in the forest* by nielstii, https://freesound.org/people/nielstii/sounds/554308/ (CC0)
  - `raccoon-call-1.mp3` — *Raccoon Beat* by dearydanmusic, https://freesound.org/people/dearydanmusic/sounds/653467/ (CC0)
  - `raccoon-call-2.mp3` — *racoon gecker.wav* by h_sylvan, https://freesound.org/people/h_sylvan/sounds/637445/ (CC0)
  - `raccoon-call-3.mp3` — *230127 Raccoon calls, noisy world, EMT272s, roof, Toronto 10pm* by TRP, https://freesound.org/people/TRP/sounds/717839/ (CC0)
  - `beaver-alarm-1.mp3` — *2_9_2008_joey vocal beaver imitation.mp3* by suspiciononline, https://freesound.org/people/suspiciononline/sounds/48083/ (CC0)
  - `beaver-alarm-2.mp3` — *Babbling Brook* by doubleDog, https://freesound.org/people/doubleDog/sounds/761543/ (CC0)
  - `beaver-alarm-3.mp3` — *An Argument* by olafitiany, https://freesound.org/people/olafitiany/sounds/796158/ (CC0)
  - `frog-call-1.mp3` — *Frog.ogg* by egomassive, https://freesound.org/people/egomassive/sounds/536759/ (CC0)
  - `frog-call-2.mp3` — *Frog croaking sound effect* by betterchinese, https://freesound.org/people/betterchinese/sounds/354132/ (CC0)
  - `frog-call-3.mp3` — *frog_quak.mp3* by katzlbt, https://freesound.org/people/katzlbt/sounds/361117/ (CC0)
  - `cat-call-1.mp3` — *cat meow short* by skymary, https://freesound.org/people/skymary/sounds/412017/ (CC0)
  - `cat-call-2.mp3` — *cat meow* by tuberatanka, https://freesound.org/people/tuberatanka/sounds/110011/ (CC0)
  - `cat-call-3.mp3` — *Cat Meowing* by lextrack, https://freesound.org/people/lextrack/sounds/333916/ (CC0)
  - `cat-angry-1.mp3` — *catfight.WAV* by stomachache, https://freesound.org/people/stomachache/sounds/45199/ (CC0)
  - `cat-angry-2.mp3` — *catHisses1.wav* by Zabuhailo, https://freesound.org/people/Zabuhailo/sounds/146963/ (CC0)
  - `cat-angry-3.mp3` — *Cats Fighting Amplified* by Rudmer_Rotteveel, https://freesound.org/people/Rudmer_Rotteveel/sounds/316915/ (CC0)
  - `cat-hurt-1.mp3` — *cat screech.wav* by red3zzz, https://freesound.org/people/red3zzz/sounds/131262/ (CC0)
  - `cat-hurt-2.mp3` — *cat fight.wav* by jess90, https://freesound.org/people/jess90/sounds/647307/ (CC0)
  - `cat-hurt-3.mp3` — *cat scream.wav* by cognito perceptu, https://freesound.org/people/cognito perceptu/sounds/537990/ (CC0)
  - `deer-alarm-1.mp3` — *Deer barking.m4a* by Spamanator, https://freesound.org/people/Spamanator/sounds/569926/ (CC0)
  - `deer-alarm-2.mp3` — *Deer_Bark_5_s* by ferventtorpor, https://freesound.org/people/ferventtorpor/sounds/696776/ (CC0)
  - `deer-call-1.mp3` — *Bellowing deer - Animal - Nature - Hirsch - Röhren - Tiere - Wald* by IchBinChrist, https://freesound.org/people/IchBinChrist/sounds/407631/ (CC0)
  - `deer-call-2.mp3` — *Deer_chucker_call_s* by ferventtorpor, https://freesound.org/people/ferventtorpor/sounds/696777/ (CC0)
  - `deer-call-3.mp3` — *Alligator Deer Sound (Alligatorus Ceverius Delvocianises).ogg* by Mastersoundboy2005, https://freesound.org/people/Mastersoundboy2005/sounds/634615/ (CC0)
  - `elk-call-1.mp3` — *Wildlife Creature Warning Howl* by qubodup, https://freesound.org/people/qubodup/sounds/743078/ (CC0)
  - `elk-call-2.mp3` — *Moose_Elk.mp3* by gleith, https://freesound.org/people/gleith/sounds/486554/ (CC0)
  - `elk-call-3.mp3` — *Demonic Creature Bellowing Sound Effect #1* by Mastersoundboy2005, https://freesound.org/people/Mastersoundboy2005/sounds/769934/ (CC0)
  - `moose-call-1.mp3` — *ghost out of mirror.aiff* by gio td, https://freesound.org/people/gio td/sounds/148874/ (CC0)
  - `moose-call-2.mp3` — *MooseSpaceE31.wav* by visual, https://freesound.org/people/visual/sounds/338946/ (CC0)
  - `moose-call-3.mp3` — *awhoo.mp3* by genel, https://freesound.org/people/genel/sounds/155150/ (CC0)
  - `boar-call-1.mp3` — *19-PIG-NUT-CRUNCH* by The_Sample_Workshop, https://freesound.org/people/The_Sample_Workshop/sounds/732980/ (CC0)
  - `boar-call-2.mp3` — *Distant Gunfire* by iainmccurdy, https://freesound.org/people/iainmccurdy/sounds/842326/ (CC0)
  - `boar-call-3.mp3` — *wild pig cartoon* by mr_marcello, https://freesound.org/people/mr_marcello/sounds/330704/ (CC0)
  - `boar-angry-1.mp3` — *Angry Pig Oinking* by Jofae, https://freesound.org/people/Jofae/sounds/352698/ (CC0)
  - `boar-angry-2.mp3` — *Swine - Pig; Dinosaur-like Grunt* by TheKingOfGeeks360, https://freesound.org/people/TheKingOfGeeks360/sounds/842313/ (CC0)
  - `wolf-call-1.mp3`, `wolf-angry-2.mp3` — *Howl_Echo.wav* by taure, https://freesound.org/people/taure/sounds/380156/ (CC0)
  - `wolf-call-2.mp3` — *Wolf howl* by NaturesTemper, https://freesound.org/people/NaturesTemper/sounds/398430/ (CC0)
  - `wolf-call-3.mp3`, `wolf-angry-3.mp3` — *Scary Ghost Wolf Howling.wav* by BrainClaim, https://freesound.org/people/BrainClaim/sounds/267179/ (CC0)
  - `wolf-angry-1.mp3` — *Beast Snarling* by Christopherderp, https://freesound.org/people/Christopherderp/sounds/342204/ (CC0)
  - `wolf-hurt-1.mp3` — *Dog talking or howling* by Filmscore, https://freesound.org/people/Filmscore/sounds/340991/ (CC0)
  - `wolf-hurt-2.mp3` — *Dog bark2.wav* by MisterTood, https://freesound.org/people/MisterTood/sounds/9032/ (CC0)
  - `wolf-hurt-3.mp3` — *Chihuahua Puppy Whine* by AustinXYZ, https://freesound.org/people/AustinXYZ/sounds/350593/ (CC0)
  - `lynx-angry-1.mp3` — *Wild Cats - Siberian Lynx, Huff* by TheKingOfGeeks360, https://freesound.org/people/TheKingOfGeeks360/sounds/844316/ (CC0)
  - `lynx-angry-2.mp3` — *elaine-growl.wav* by Miselaineous, https://freesound.org/people/Miselaineous/sounds/63668/ (CC0)
  - `lynx-angry-3.mp3` — *Honky-Tonk Piano.wav* by Lynx_5969, https://freesound.org/people/Lynx_5969/sounds/404059/ (CC0)
  - `lynx-call-1.mp3` — *Reverse beep.m4a* by sethrk, https://freesound.org/people/sethrk/sounds/460313/ (CC0)
  - `bear-angry-1.mp3` — *Didgeridoo Monster Roar* by Noxdl, https://freesound.org/people/Noxdl/sounds/204912/ (CC0)
  - `bear-angry-2.mp3` — *Zombie gargles* by Breviceps, https://freesound.org/people/Breviceps/sounds/445983/ (CC0)
  - `bear-angry-3.mp3` — *Nemean Roar.wav* by rifthead, https://freesound.org/people/rifthead/sounds/240311/ (CC0)
  - `bear-call-1.mp3` — *Rocket Sled Crash On A Frozen Lake In Wisconsin* by highflyer500, https://freesound.org/people/highflyer500/sounds/506361/ (CC0)
  - `bear-call-2.mp3` — *Angry Beast.wav* by husky70, https://freesound.org/people/husky70/sounds/170454/ (CC0)
  - `bear-call-3.mp3` — *huf grizzly* by Nivatius, https://freesound.org/people/Nivatius/sounds/519598/ (CC0)
  - `chicken-call-1.mp3` — *Chicken imitation* by esperar, https://freesound.org/people/esperar/sounds/170808/ (CC0)
  - `chicken-call-2.mp3` — *Chicken clucking* by Breviceps, https://freesound.org/people/Breviceps/sounds/456803/ (CC0)
  - `chicken-alarm-1.mp3` — *Chicken Talk.wav* by Zajjman, https://freesound.org/people/Zajjman/sounds/406094/ (CC0)
  - `chicken-alarm-2.mp3` — *Bwack.mp3* by Preacher13, https://freesound.org/people/Preacher13/sounds/673255/ (CC0)
  - `chicken-alarm-3.mp3` — *chicken_freesound.wav* by deia15, https://freesound.org/people/deia15/sounds/96958/ (CC0)
  - `cow-call-1.mp3` — *Cow moos* by JosephSardin, https://freesound.org/people/JosephSardin/sounds/177253/ (CC0)
  - `cow-call-2.mp3` — *Cow mooing in south of France (Limousin)* by felix.blume, https://freesound.org/people/felix.blume/sounds/163727/ (CC0)
  - `cow-call-3.mp3` — *cows_mooing_mono_4824.wav* by Mystikuum, https://freesound.org/people/Mystikuum/sounds/401636/ (CC0)
  - `sheep-call-1.mp3` — *sheep bleat outdoors* by Yuval, https://freesound.org/people/Yuval/sounds/210511/ (CC0)
  - `sheep-call-2.mp3` — *sheep 2.mp3* by esperar, https://freesound.org/people/esperar/sounds/171151/ (CC0)
  - `sheep-call-3.mp3` — *Lamb and Mother* by swiftoid, https://freesound.org/people/swiftoid/sounds/182509/ (CC0)
  - `pig-call-1.mp3` — *Pigs oinking* by zachrau, https://freesound.org/people/zachrau/sounds/449577/ (CC0)
  - `pig-hurt-1.mp3` — *Pig - Snort 9 - 96kHz.wav* by JarredGibb, https://freesound.org/people/JarredGibb/sounds/233158/ (CC0)
  - `pig-hurt-2.mp3` — *Pig - Scream 2 - 96kHz.wav* by JarredGibb, https://freesound.org/people/JarredGibb/sounds/233152/ (CC0)
  - `pig-hurt-3.mp3` — *Pig - Scream 4 - 96kHz.wav* by JarredGibb, https://freesound.org/people/JarredGibb/sounds/233149/ (CC0)
  - `horse-call-1.mp3` — *horse.mp3* by 3bagbrew, https://freesound.org/people/3bagbrew/sounds/59569/ (CC0)
  - `horse-call-2.mp3` — *horse's whinny* by Kubuzz, https://freesound.org/people/Kubuzz/sounds/347036/ (CC0)
  - `horse-call-3.mp3` — *Horse_Whinny.wav* by foxen10, https://freesound.org/people/foxen10/sounds/149024/ (CC0)
  - `horse-snort-1.mp3` — *horse snort.wav* by bruno.auzet, https://freesound.org/people/bruno.auzet/sounds/538697/ (CC0)
  - `horse-snort-2.mp3` — *G38-16-Four Horse Snorts.wav* by craigsmith, https://freesound.org/people/craigsmith/sounds/437111/ (CC0)
  - `horse-snort-3.mp3`, `hooves-gallop-1.mp3` — *Horse Galloping.wav* by Max_Headroom, https://freesound.org/people/Max_Headroom/sounds/175356/ (CC0)
  - `wings-small-1.mp3` — *wings.wav* by Godowan, https://freesound.org/people/Godowan/sounds/240476/ (CC0)
  - `wings-small-2.mp3` — *Pigeons flying* by mcmikai, https://freesound.org/people/mcmikai/sounds/532180/ (CC0)
  - `wings-small-3.mp3` — *wingflap_fast.wav* by philberts, https://freesound.org/people/philberts/sounds/71417/ (CC0)
  - `wings-medium-1.mp3` — *pigeon_take_off* by sinewave1kHz, https://freesound.org/people/sinewave1kHz/sounds/207387/ (CC0)
  - `wings-medium-2.mp3` — *Beating wings of a pigeon* by gerardcatala, https://freesound.org/people/gerardcatala/sounds/153277/ (CC0)
  - `wings-medium-3.mp3` — *Pigeons Taking Off* by AMTR, https://freesound.org/people/AMTR/sounds/138029/ (CC0)
  - `wings-large-1.mp3` — *wings flapping.wav* by tommy_mooney, https://freesound.org/people/tommy_mooney/sounds/386706/ (CC0)
  - `wings-large-2.mp3` — *Wing Flap 1.wav* by _stubb, https://freesound.org/people/_stubb/sounds/389634/ (CC0)
  - `wings-large-3.mp3` — *wing flaps layered.wav* by martian, https://freesound.org/people/martian/sounds/19295/ (CC0)
  - `splash-1.mp3` — *water_splash_10shots.wav* by vibe_crc, https://freesound.org/people/vibe_crc/sounds/50623/ (CC0)
  - `splash-2.mp3` — *Splash* by swordofkings128, https://freesound.org/people/swordofkings128/sounds/398032/ (CC0)
  - `splash-3.mp3` — *Small Water Spill* by Braleven, https://freesound.org/people/Braleven/sounds/319418/ (CC0)
  - `thud-1.mp3` — *S29-30 Body falls in hard snow.wav* by craigsmith, https://freesound.org/people/craigsmith/sounds/675895/ (CC0)
  - `thud-2.mp3` — *Fall on carpet* by j0rd4nkzf, https://freesound.org/people/j0rd4nkzf/sounds/244259/ (CC0)
  - `thud-3.mp3` — *Body fall.wav* by DylanTheFish, https://freesound.org/people/DylanTheFish/sounds/417994/ (CC0)
  - `hooves-trot-1.mp3` — *Horse Clip Clopping Downhill (stereo)* by swiftoid, https://freesound.org/people/swiftoid/sounds/182504/ (CC0)
- `transport/*` — Transport's (docs/plan/168-transport-in-depth.md, phase 17), found by `tools/sfx-transport-search.mjs`,
  cut by `tools/sfx-weather.mjs` (`LIST=tools/sfx-transport.json DIR=transport`): each recording's events, peaking at
  −3 dB, mono 80 kb/s. All CC0, taken by their titles and lengths — not yet picked by ear:
  - `box-*.mp3` — *hit-tap-strike-cardboard-box-13-times.wav* by newagesoup, https://freesound.org/people/newagesoup/sounds/364932/ (CC0)
  - `crate-*.mp3` — *wooden-crate-impact2.wav* by DeltaCode, https://freesound.org/people/DeltaCode/sounds/667654/ (CC0)
  - `churn-*.mp3` — *Metal Canister Impact Hard* by h2p34, https://freesound.org/people/h2p34/sounds/650573/ (CC0)
  - `slosh-*.mp3` — *Metal Water Bottle Sloshes* by simeonradivoev, https://freesound.org/people/simeonradivoev/sounds/804497/ (CC0)
  - `glass-*.mp3` — *door wood old with inlaid glass close hard rattle or window pane shutter.flac* by kyles, https://freesound.org/people/kyles/sounds/455758/ (CC0)
  - `rollup-*.mp3` — *sliding large metal garage door - 3* by FOSSarts, https://freesound.org/people/FOSSarts/sounds/761945/ (CC0)
  - `strap-*.mp3` — *Ratchet strap-8* by nikerk, https://freesound.org/people/nikerk/sounds/812058/ (CC0)
  - `airbrake-*.mp3` — *air_brakes_loud_fade_out.wav* by rabbydaw, https://freesound.org/people/rabbydaw/sounds/504865/ (CC0)
  - `winch-*.mp3` — *ratchet pulley winch pull metal plastic junk slide rattle.flac* by kyles, https://freesound.org/people/kyles/sounds/454148/ (CC0)
  - `knock-*.mp3` — *26.07.26- Knocking on Wooden Door 6* by Valerie-Vivegnis, https://freesound.org/people/Valerie-Vivegnis/sounds/865364/ (CC0)
  - `doorbell-*.mp3` — *Doorbell* by oganesson, https://freesound.org/people/oganesson/sounds/555016/ (CC0)
  - `kitchen-bell-*.mp3` — *Service bell louder* by Squidems, https://freesound.org/people/Squidems/sounds/709925/ (CC0)
  - `meter-*.mp3` — *Relay 2* by JoontheFloof, https://freesound.org/people/JoontheFloof/sounds/740252/ (CC0)
  - `bus-doors-*.mp3` — *bus_door_opening.wav* by 13FPanska_Sychra_Petr, https://freesound.org/people/13FPanska_Sychra_Petr/sounds/379372/ (CC0)
  - `bus-bell-*.mp3` — *routemaster bell nice.mp3* by peteberry007, https://freesound.org/people/peteberry007/sounds/475211/ (CC0)
  - `trolley-*.mp3` — *Machine_Manual_Pallet_Jack_RollingOnConcrete_Loop_Stereo* by Nox_Sound, https://freesound.org/people/Nox_Sound/sounds/877389/ (CC0)
- `police/*` — the police's (docs/plan/169-police-in-depth.md, phase 14), found by `tools/sfx-police-search.mjs`,
  cut by `tools/sfx-weather.mjs` (`LIST=tools/sfx-police.json DIR=police`): each recording's events, peaking at
  −3 dB, mono 80 kb/s. All CC0, taken by their titles and lengths — not yet picked by ear:
  - `ratchet-*.mp3` — *cuffs rattle, lock.mp3* by Mbytemama93, https://freesound.org/people/Mbytemama93/sounds/666608/ (CC0)
  - `taser-*.mp3` — *taser.wav* by birdswkaren, https://freesound.org/people/birdswkaren/sounds/540012/ (CC0)
  - `gate-*.mp3` — *JailDoorClose.wav* by TurtleLG, https://freesound.org/people/TurtleLG/sounds/80449/ (CC0)
  - `lock-*.mp3` — *Key Steel Vault Lock Turn* by fractionalist, https://freesound.org/people/fractionalist/sounds/643500/ (CC0)
  - `flash-*.mp3` — *Synthetic camera flash + future weapon sounds* by AnthonyChan0, https://freesound.org/people/AnthonyChan0/sounds/202428/ (CC0)
  - `squelch-*.mp3` — *Radio Sign Off / Squelch* by JovianSounds, https://freesound.org/people/JovianSounds/sounds/524205/ (CC0)
  - `yelp-*.mp3` — *Police Siren Yelp* by Qvantor, https://freesound.org/people/Qvantor/sounds/882916/ (CC0)
  - `strip-*.mp3` — *metal_chain_drop2* by funkysandwich, https://freesound.org/people/funkysandwich/sounds/871034/ (CC0)
  - `tyre-*.mp3` — *Tire Puncture Pop Hit Punch* by JohnsonBrandEditing, https://freesound.org/people/JohnsonBrandEditing/sounds/243375/ (CC0)
  - `pad-*.mp3` — *TearingPaper12* by falcospizaetus, https://freesound.org/people/falcospizaetus/sounds/489969/ (CC0)
- `crime/*` — the criminal's (docs/plan/170-criminal-in-depth.md, phase 17), found by `tools/sfx-crime-search.mjs`,
  cut by `tools/sfx-weather.mjs` (`LIST=tools/sfx-crime.json DIR=crime`): each recording's events, peaking at
  −3 dB, mono 80 kb/s (the alarm and the drill whole, as beds). All CC0, taken by their titles and lengths — not
  yet picked by ear (the json's `pick` chooses another candidate):
  - `pin-*.mp3` — *Metallic_Click* by BlondPanda, https://freesound.org/people/BlondPanda/sounds/778444/ (CC0)
  - `plug-*.mp3` — *Bathroom Door Lock* by swiftoid, https://freesound.org/people/swiftoid/sounds/184308/ (CC0)
  - `bend-*.mp3` — *Cracking, snapping, and clanging (metal can)* by Ashley12275, https://freesound.org/people/Ashley12275/sounds/518731/ (CC0)
  - `glass-*.mp3` — *BROKEN CAR WINDOW.wav* by thecommondanger, https://freesound.org/people/thecommondanger/sounds/587928/ (CC0)
  - `alarm.mp3` — *Car alarm shift* by itinerantmonk108, https://freesound.org/people/itinerantmonk108/sounds/733086/ (CC0)
  - `spark-*.mp3` — *Spark* by elliott.klein, https://freesound.org/people/elliott.klein/sounds/189630/ (CC0)
  - `starter-*.mp3` — *car_engine_won't start.wav* by KRAFTWERK2K1, https://freesound.org/people/KRAFTWERK2K1/sounds/32416/ (CC0)
  - `drawer-*.mp3` — *cash drawer and receipt.wav* by kalisemorrison, https://freesound.org/people/kalisemorrison/sounds/202531/ (CC0)
  - `notes-*.mp3` — *Money Counter.wav* by aidansamuel, https://freesound.org/people/aidansamuel/sounds/540135/ (CC0)
  - `coins-*.mp3` — *Coin dropped on table 5* by HoseNoseSounds, https://freesound.org/people/HoseNoseSounds/sounds/510735/ (CC0)
  - `zip-*.mp3` — *Zip from a bag* by romsandrious, https://freesound.org/people/romsandrious/sounds/182753/ (CC0)
  - `drill.mp3` — *Electric_Drill.wav* by uniuniversal, https://freesound.org/people/uniuniversal/sounds/634322/ (CC0)
  - `rollup-*.mp3` — *sliding large metal garage door - 3* by FOSSarts, https://freesound.org/people/FOSSarts/sounds/761945/ (CC0)
  - `wrench-*.mp3` — *Air Impact Wrench* by sevenbsb, https://freesound.org/people/sevenbsb/sounds/349398/ (CC0)
  - `doordrop-*.mp3` — *Dropping sheet metal* by SamsterBirdies, https://freesound.org/people/SamsterBirdies/sounds/587442/ (CC0)
  - `heart-*.mp3` — *Single Heartbeat Clean HQ_BeatSmith.wav* by Lunardrive, https://freesound.org/people/Lunardrive/sounds/22440/ (CC0)
- `detective/*` — the detective's (docs/plan/172-detective-in-depth.md, phase 17), found by `tools/sfx-detective-search.mjs`,
  cut by `tools/sfx-weather.mjs` (`LIST=tools/sfx-detective.json DIR=detective`): each recording's events, peaking at
  −3 dB, mono 80 kb/s (the tape, the static and the drone their steadiest 30 s, as beds). All CC0, taken by their
  titles and lengths — not yet picked by ear (the json's `pick` chooses another candidate):
  - `geiger-*.mp3` — *Geiger Counter Hotspot (Sweeping)* by cookies+policy, https://freesound.org/people/cookies+policy/sounds/555934/ (CC0)
  - `tape.mp3` — *Tape Hiss from Blank Tape - Dolby B-NR* by kijjaz, https://freesound.org/people/kijjaz/sounds/430975/ (CC0)
  - `static.mp3` — *Radio Static.wav* by thegoose09, https://freesound.org/people/thegoose09/sounds/125392/ (CC0)
  - `bulb-*.mp3` — *Fluorescent Lightbulb Break.wav* by sandb1ns, https://freesound.org/people/sandb1ns/sounds/558969/ (CC0)
  - `drone.mp3` — *Bass Drone Pad 258 Hz with higher freq chaos* by CVLTIV8R, https://freesound.org/people/CVLTIV8R/sounds/810373/ (CC0)
  - `wings-*.mp3` — *Light Wing Flap* by TurboFool, https://freesound.org/people/TurboFool/sounds/561009/ (CC0)
  - `under-*.mp3` — *Drowning Girl 5.wav* by killbaybee, https://freesound.org/people/killbaybee/sounds/321463/ (CC0)
  - `whisper-*.mp3` — *Creepy Whispering* by RaspberryTickle, https://freesound.org/people/RaspberryTickle/sounds/234044/ (CC0)
  - `drag-*.mp3` — *Pushing or dragging a heavy object* by randbsoundbites, https://freesound.org/people/randbsoundbites/sounds/798753/ (CC0)
  - `groan-*.mp3` — *trees_creaking_loudl2*, *trees_creaking_loudl* by Sprust, https://freesound.org/people/Sprust/sounds/848984/, https://freesound.org/people/Sprust/sounds/848983/ (CC0)
  - `shriek-a*.mp3` — *evil fairy screech.wav*, https://freesound.org/s/580775/ (CC0); `shriek-b*.mp3` — *Monster screech* by Khrinx, https://freesound.org/people/Khrinx/sounds/565024/ (CC0)
  - `gurgle-*.mp3` — *Gurgling_Water_In_Siphon_01* by blueskysounds888, https://freesound.org/people/blueskysounds888/sounds/726516/ (CC0)
  - `breath-a*.mp3` — *Creepy Breath* by Tommi3426, https://freesound.org/people/Tommi3426/sounds/353147/ (CC0); `breath-b*.mp3` — *zombie breath* by derjuli, https://freesound.org/people/derjuli/sounds/426229/ (CC0)
  - `stamp-*.mp3` — *traditional stamp.wav* by I.fekry, https://freesound.org/people/I.fekry/sounds/470710/ (CC0)
  - `gate-*.mp3` — *Metal gate closing.WAV* by thomasanthony321, https://freesound.org/people/thomasanthony321/sounds/682775/ (CC0)
  - `rope-*.mp3` — *cut rope.wav* by zepurple, https://freesound.org/people/zepurple/sounds/540266/ (CC0)
