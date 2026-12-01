# Plan 137 — the captured clips the pack is made of: each its source file, the frames taken (the source's own, at
# its own rate), whether it loops (cut to its best cycle) and whether its mirror is made too.
#
# The sources (../yutopia-art-src/mocap, not committed; credited in tools/art/life/sources.json → credits):
#   100style/100STYLE/<Style>/<Style>_<FW|BW|FR|BR|SW|SR|ID|TR1..>.bvh — 100STYLE, Ian Mason (CC BY 4.0), 60 fps
#     (100STYLE/Frame_Cuts.csv: each movement's usable frames)
#   cmu/<subject>_<n>.bvh — CMU Graphics Lab Motion Capture Database (Bruce Hahne's BVH), 120 fps; its frame 0 a
#     T-pose (so a take starts at 1); `last` None: to its end
import os

from target import ROOT

SRC = os.path.normpath(os.path.join(ROOT, "../yutopia-art-src/mocap"))
S100 = "100STYLE — Ian Mason (CC BY 4.0)"
CMU = "CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu)"
MIXAMO = "Mixamo — Adobe (mixamo.com)"

CLIPS = [
    # phase 0: the walk — CMU's natural-speed takes (39_02 1.5 m/s, 07_02 1.31; 35_04's right foot never lies flat) and 100STYLE's
    # Neutral (slow: ~0.8 m/s, much turning) to judge the pipeline on
    {"id": "walk-cmu39", "src": "cmu", "file": "cmu/39_02.bvh", "first": 1, "last": None, "loop": True, "mirror": True,
     "credit": CMU},
    {"id": "walk-cmu7", "src": "cmu", "file": "cmu/07_02.bvh", "first": 1, "last": None, "loop": True, "mirror": True,
     "credit": CMU, "raise": 0.0},
    # phase 1: one person's set (CMU 104 "CasualWalk": stands, sets off, ~1.15 m/s, stops — 60 fps times, `cut` in s;
    # its strikes: L 1.73 3.07 4.37 5.40, R 2.52 3.77 4.97 6.03) and a long idle (100STYLE Neutral_ID: walks in,
    # stands from ~5 s to ~28 s). Starts and stops come with their mirrors: the other foot first.
    {"id": "walk104", "src": "cmu", "file": "cmu/104_19.bvh", "first": 1, "last": None, "cut": [2.5, 5.0],
     "loop": True, "mirror": True, "credit": CMU},
    {"id": "start104", "src": "cmu", "file": "cmu/104_19.bvh", "first": 1, "last": None, "cut": [0.5, 3.07],
     "mirror": True, "kind": "start", "credit": CMU},
    {"id": "stop104", "src": "cmu", "file": "cmu/104_19.bvh", "first": 1, "last": None, "cut": [3.77, 7.4],
     "mirror": True, "kind": "stop", "credit": CMU},
    {"id": "idle", "src": "100style", "file": "100style/100STYLE/Neutral/Neutral_ID.bvh", "first": 300, "last": 1720,
     "still": True, "least": 10.0, "mirror": True, "credit": S100},
    # (100STYLE's slow walk keeps its own hips: raised, its late stance couldn't reach — a ball slid 2 cm)
    {"id": "walk", "src": "100style", "file": "100style/100STYLE/Neutral/Neutral_FW.bvh", "first": 1200, "last": 2400,
     "loop": True, "mirror": True, "credit": S100, "raise": 0.0},
]

# phase 2: standing — idle loops (each a person's own way of standing: 100STYLE's styles' ID takes, their usable
# frames from Frame_Cuts.csv; CMU 77 standing), variations (one-shots that begin and end standing: CMU 77's stretch
# and two looks around) and turns on the spot (CMU 69: four 90° turns each way with pauses — a 90° is one, a 180°
# two chained by the graph, the second begun while the first still turns — the takes' own pairs pause between)
def _idle(style, a, b, least=8.0):
    return {"id": f"idle-{style.lower()}", "src": "100style", "file": f"100style/100STYLE/{style}/{style}_ID.bvh",
            "first": a, "last": b, "still": True, "least": least, "mirror": True, "credit": S100}


CLIPS += [
    _idle("ArmsBySide", 567, 1325),
    _idle("HandsInPockets", 525, 1669),
    _idle("ArmsFolded", 440, 1478),
    _idle("Heavyset", 525, 1501),
    _idle("Old", 675, 2122),
    {"id": "idle77", "src": "cmu", "file": "cmu/77_02.bvh", "first": 1, "last": None, "still": True, "least": 5.0,
     "mirror": True, "credit": CMU},
    # (variations as other ways of standing held a few seconds: arms folded a while, hands to the hips, a stretch
    # overhead, a look up — the graph plays one off its own stance and back; CMU 77's vignettes are acted:
    # a crouched search, an exercise routine)
    _idle("Akimbo", 461, 1178, least=5.0),
    _idle("ArmsAboveHead", 568, 1606, least=4.0),
    _idle("LookUp", 564, 1575, least=4.0),
    {"id": "turnL90", "src": "cmu", "file": "cmu/69_17.bvh", "first": 1, "last": None, "cut": [0.8, 2.5],
     "kind": "turn", "turn": 90, "credit": CMU},
    {"id": "turnR90", "src": "cmu", "file": "cmu/69_19.bvh", "first": 1, "last": None, "cut": [0.8, 2.6],
     "kind": "turn", "turn": -90, "credit": CMU},
]

# phase 3: moving — one person's gaits where the capture has them (CMU 104, the walk's own: JogThrough ~3.1 m/s,
# RunThrough ~3.8, StartJog/StartRun from standing, JogStop/RunStop to standing, RightAngleTurns' first steps: a start
# turning 90° to her right), the pivots (180° at speed: CMU 143_42's run back the way it came, 39_11's walk turned
# round) and the walk sideways and back (143_40, 143_39). Each with its mirror (the other foot, the other way).
# CMU 143 was captured at 60 fps and written at 120 (its walk's cadence 3.6 steps/s at 2.3 m/s, halved a plain
# walk's): `fps` plays it at its own. There's no sprint in the free sets (CMU's room is too small): the sprint is the
# run played faster with its own lean and arms (F4c: kept fast) — the graph's.
def _cmu(id, file, cut=None, **kw):
    return {"id": id, "src": "cmu", "file": f"cmu/{file}.bvh", "first": 1, "last": None, "cut": cut,
            "mirror": True, "credit": CMU, **kw}


# (a run's foot lands still moving ~1 m/s and is down ~0.15 s: `still_v` (m/s, s) loosens what counts as down)
RUNV = (1.2, 0.05)
CLIPS += [
    _cmu("jog104", "104_04", None, loop=True, still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("run104", "104_37", None, loop=True, fade=0.2, still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("startjog104", "104_06", [0.4, None], kind="start", still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("startrun104", "104_54", [0.2, None], kind="start", still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("stopjog104", "104_09", None, kind="stop", still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("stoprun104", "104_56", None, kind="stop", still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("startR90", "104_27", [0.8, 2.55], kind="start", turned=True, band=0.13),
    _cmu("pivotwalk", "39_11", [3.0, 5.6], kind="pivot", turned=True, air=4),
    _cmu("pivotrun", "143_42", [3.0, 6.6], kind="pivot", turned=True, fps=60, still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("strafeL", "143_40", [1.6, 7.0], loop=True, fps=60, face=True),
    _cmu("back", "143_39", [2.6, 8.8], loop=True, fps=60, face=True),
]

# phase 5: crouch and stealth — 100STYLE's Crouched style (one subject, its knees bent ~15% under its standing: the
# hips 0.68 over the ankles against 0.80): its crouched stand (ID 7–22 s), its walk (FW 10–12.5 s, ~0.65 m/s: its
# deepest straight stretch — later in the take it rises), a start from the crouched stand (FW 5.5–8.5 s), and the
# crouch itself: down from standing (FW 4.3–5.8 s, its walk-in's stop) and up again (ID 21.2–22.8 s). Its fast crouch
# (FR) curves the whole take through (90° to −30° in 2 s): no loop in it — the walk hurried serves. The style never
# stops while crouched (its stops are standing walk-outs): the graph brakes the crouched walk to a halt instead. CMU's
# creeps (77_29, 77_34) crouch half as deep — another body's set. `crouch`: no hips raise (a crouch kept as deep).
def _cr(id, file, a, b, **kw):
    return {"id": id, "src": "100style", "file": f"100style/100STYLE/Crouched/Crouched_{file}.bvh", "first": a,
            "last": b, "mirror": True, "credit": S100, "crouch": True, **kw}


CLIPS += [
    _cr("idle-crouch", "ID", 440, 1310, still=True, least=6.0),
    _cr("crouchwalk", "FW", 560, 790, loop=True),
    _cr("crouchstart", "FW", 330, 510, kind="start"),
    _cr("crouchdown", "FW", 260, 350, kind="shift"),
    _cr("crouchup", "ID", 1270, 1370, kind="shift"),
]

# phase 6: air — CMU's jumps and landings (each checked against gravity: a 37 cm jump airborne 0.55 s, so 120 fps):
# 13_39 a standing jump straight up (its crouch, push, flight, landing, back up), 16_05 a standing jump forward, 127_25
# a running jump over a knee-high bar that runs on (subject 127's "Run Jump Over"; its mirror the other foot), 82_02's
# landing off a 62 cm ledge (the deep squat and up again), 127_23's roll and up from a running dive — the roll a long
# fall lands into at a run. The graph times each one's flight to the body's own (the core's jump is higher and
# quicker than any capture: KH's superhuman g).
CLIPS += [
    _cmu("jumpup", "13_39", [0.85, 2.75], kind="air", mirror=True),
    _cmu("jumpfwd", "16_05", [0.7, 2.3], kind="air", mirror=True),
    _cmu("jumprun", "127_25", [0.0, 1.85], kind="air", still_v=RUNV, held=0, air=6, ease=0.04),
    _cmu("landdrop", "82_02", [10.3, 12.9], kind="land"),
    # (127_23 rolls on a mat: it gets up 20 cm over the take's lowest — a wide floor band)
    _cmu("landroll", "127_23", [0.8, 2.75], kind="land", still_v=RUNV, held=0, air=6, ease=0.04, band=0.32),
]
# (phase 6's Flowmotion: a rail's grind stood as 100STYLE's Balance style stands — arms out, weight over the feet; the
# rest of Flowmotion is composed on the client from the run and the jumps: chars/anim/flow.ts)
CLIPS += [
    {"id": "grind", "src": "100style", "file": "100style/100STYLE/Balance/Balance_ID.bvh", "first": 564, "last": 1407,
     "still": True, "least": 6.0, "mirror": True, "credit": S100},
]

# phase 7: swimming — CMU 126's strokes, swum lying on a bench in the air (`afloat`: no foot down on anything): its
# breaststroke (126_03) and backstroke (126_01), each a cycle looped where its poses match (a still loop: the bench
# doesn't travel). There's no crawl in the free sets: the backstroke turned face down and played backward is its
# arms' path (chars/anim/water.ts). Treading, the duck dive and the dive in are composed there too.
CLIPS += [
    {"id": "swimbreast", "src": "cmu", "file": "cmu/126_03.bvh", "first": 1, "last": None, "still": True, "least": 4.0,
     "fade": 0.4, "afloat": True, "credit": CMU},
    {"id": "swimback", "src": "cmu", "file": "cmu/126_01.bvh", "first": 360, "last": None, "still": True, "least": 4.0,
     "fade": 0.4, "afloat": True, "credit": CMU},
]

# phase 8: the unplanned — CMU's get-ups and a stumbling walk. A get-up from the front (77_16: flat on her face, up onto
# hands and knees, a foot under her, up; 77_17 the same, slower), from the back (111_07: flat on her back, sits up — the
# sit held in the take ~2.5 s, cut out: `situp` then `sitstand`, the graph chains them), from the side (77_18: on her
# side, sits up, onto a knee, up). `lying`: the feet held only once the hips are off the floor, the pelvis levelled from
# the standing frames alone. 104_13's stumbling walk: lurched forward (0.4–1.6 s), reeled back (2.55–3.35 s, from where her arms go out) — a push's
# stagger, played by the way she's pushed. Its subject's lurch is acted (a drunk's): the graph plays only its steps.
CLIPS += [
    _cmu("getupfront", "77_16", [1.4, 4.6], kind="up", lying=True, band=0.2),
    _cmu("getupfront2", "77_17", [1.8, 5.9], kind="up", lying=True, band=0.2),
    _cmu("situp", "111_07", [7.9, 10.4], kind="up", lying=True, band=0.2),
    _cmu("sitstand", "111_07", [12.6, 15.0], kind="up", lying=True, band=0.2),
    _cmu("getupside", "77_18", [1.0, 5.0], kind="up", lying=True, band=0.2),
    _cmu("stumblefwd", "104_13", [0.4, 1.6], kind="stumble"),
    _cmu("stumbleback", "104_13", [2.55, 3.35], kind="stumble"),
]

# phase 9: acts — CMU 13/14 sit down onto a step stool at a chair's height (13_04: down, sat, up four times — sat with
# her chin in her hand the second; 14_30's sat with an ankle over a knee), 13_01 onto a high stool, 86_15 sat on a high
# seat talking with her hands (its upper body a layer over the sat), 82_05 sat on the ground; subject 79/80's "actor
# everyday activities" (the phone answered and held at the ear, a palm pilot thumbed — the texting —, a camera held up,
# coffee sipped, water drunk, a sandwich eaten, a laptop typed on, a piano played, a chalkboard written on, paying);
# 26_09 a squat to pick something up, 80_08 a bend; 80_01 and 79_06 a handshake, 22_13 a soda passed; 80_43 happy
# (claps), 80_44 laughing, 79_69 very happy (arms up), 113_27 a wave, 113_16 a shrug, 111_02 a bow, 113_24 a throw;
# 22_18 leant on a stool with both hands (a counter's lean). `kind` "act": one-shots and still loops.
def _act(id, file, cut, still=False, least=3.0, fade=1.0, **kw):
    if still:
        return _cmu(id, file, cut, kind="act", still=True, least=least, fade=fade, **kw)
    return _cmu(id, file, cut, kind="act", **kw)


CLIPS += [
    # sitting (a chair's height: the hips ~0.46 down)
    _act("sitdown", "13_04", [1.0, 4.4]),
    _act("sat", "13_04", [4.4, 8.3], still=True),
    _act("standup", "13_04", [8.3, 10.0]),
    _act("satchin", "13_04", [13.0, 17.8], still=True),
    _act("satankle", "14_30", [12.6, 17.4], still=True),
    _act("sattalk", "86_15", [24.0, 48.0], still=True, least=10.0, fade=1.0),
    _act("stooldown", "13_01", [2.8, 5.0]),
    _act("stool", "13_01", [5.0, 7.6], still=True, least=2.0),
    _act("stoolup", "13_01", [7.6, 9.0]),
    _act("satground", "82_05", [0.2, 18.4], still=True, least=8.0, fade=1.0, afloat=True),
    # the phone
    _act("callup", "80_25", [1.6, 3.0]),
    _act("call", "80_25", [3.0, 7.4], still=True),
    _act("calldown", "80_25", [7.4, 8.8]),
    _act("textup", "79_80", [1.0, 2.0]),
    _act("text", "79_80", [2.0, 7.0], still=True),
    _act("textdown", "79_80", [7.0, 8.2]),
    _act("photo", "79_78", [1.6, 9.6], still=True, least=4.0),
    _act("dial", "80_26", [1.3, 4.8]),
    # drinking, eating
    _act("sip", "79_41", [1.2, 9.0]),
    _act("drink", "79_38", [0.8, 4.4]),
    _act("eat", "79_15", [0.8, 6.9]),
    # busy
    _act("type", "79_85", [2.4, 7.0], still=True),
    _act("piano", "80_70", [1.5, 13.8], still=True, least=6.0),
    _act("board", "79_31", [0.8, 4.2]),
    _act("pay", "80_06", [1.2, 6.9]),
    _act("throw", "113_24", [1.8, 3.6]),
    # picking up, leaning
    _act("pickup", "26_09", [0.8, 3.9]),
    _act("pickbend", "80_08", [1.4, 5.0]),
    _act("lean", "22_18", [1.2, 4.4], still=True, least=2.0),
    # together
    _act("handshake", "80_01", [0.8, 6.6]),
    _act("handshake2", "79_06", [1.2, 4.3]),
    _act("give", "22_13", [0.2, 3.2]),
    # emotes
    _act("clap", "80_43", [1.6, 7.4]),
    _act("laugh", "80_44", [0.8, 7.3]),
    _act("cheer", "79_69", [0.8, 6.2]),
    _act("wave", "113_27", [0.3, 2.4]),
    _act("shrug", "113_16", [0.5, 5.5]),
    _act("bow", "111_02", [0.8, 3.3]),
]

# phase 10: people — a walk per way of moving (100STYLE's styles' forward walks, each its own speed and cycle: a stretch
# of the take past its first turn, the cycle found in it) — the persons' sets pick one by age, gender, build and persona
# (chars/anim/people.ts) — and the moods' (a limp, walking in the dark scared, depressed for tired, arms folded for
# cold) with their stands. One subject (Ian Mason) acted all of them: each person's own tweaks on top make them many.
import csv as _csv

_CUTS = {r["STYLE_NAME"]: r for r in _csv.DictReader(open(os.path.join(SRC, "100style/100STYLE/Frame_Cuts.csv")))}


def _straight(path, a, b, span):
    """The `span`-frame stretch of a take's usable frames [a, b] its root goes straightest and quickest along (the
    takes walk a loop round the room: a fixed cut landed on its turns — a 0.26 m "cycle" on the spot)."""
    xs, zs = [], []
    with open(path) as f:
        tok = f.read().split("MOTION")[1].split()
    n = int(tok[1])
    i = 5  # (Frames: n, Frame Time: dt — the numbers follow)
    per = (len(tok) - i) // n
    for k in range(n):
        v = tok[i + k * per: i + k * per + 3]
        xs.append(float(v[0]))
        zs.append(float(v[2]))
    best, at = -1.0, a
    for f0 in range(a, max(a + 1, b - span), 30):
        f1 = f0 + span
        net = ((xs[f1] - xs[f0]) ** 2 + (zs[f1] - zs[f0]) ** 2) ** 0.5
        path_len = sum(((xs[k + 6] - xs[k]) ** 2 + (zs[k + 6] - zs[k]) ** 2) ** 0.5 for k in range(f0, f1 - 6, 6))
        score = net * (net / max(1e-6, path_len)) ** 4
        if score > best:
            best, at = score, f0
    return at


def _fw(style, span=240):
    a = int(_CUTS[style]["FW_START"])
    b = int(_CUTS[style]["FW_STOP"])
    path = os.path.join(SRC, f"100style/100STYLE/{style}/{style}_FW.bvh")
    first = _straight(path, a, b, span)
    return {"id": f"walk-{style.lower()}", "src": "100style", "file": f"100style/100STYLE/{style}/{style}_FW.bvh",
            "first": first, "last": first + span, "loop": True, "mirror": True, "credit": S100, "raise": 0.0}


def _id(style):
    return _idle(style, int(_CUTS[style]["ID_START"]), int(_CUTS[style]["ID_STOP"]), least=6.0)


_STYLES = ["Proud", "Strutting", "Depressed", "Elated", "Old", "Heavyset", "HandsInPockets", "ArmsBehindBack",
           "Stiff", "SwingShoulders", "PendulumHands", "OnHeels", "WiggleHips", "DuckFoot", "SlideFeet",
           "LimpLeft", "InTheDark", "ArmsFolded"]
# (TogetherStep's cycles never joined — 4.7 off at the best — left out)
# (quick and big-stepping styles' cycles vary more step to step: a longer stretch to find one that joins)
_LONG: set = set()
CLIPS += [_fw(s, 600 if s in _LONG else 240) for s in _STYLES]
CLIPS += [_id(s) for s in ["Depressed", "InTheDark", "LimpLeft", "Proud", "Stiff"]]
# (BigSteps lunges, too much for anyone; OnHeels' stand slid its feet 11 cm; Rushed's take curves — its cycle's hips
# 22 cm apart sideways at its ends, the join's fade a lurch: left out)

# phase 11: night — CMU 77_05 crouched looking round with a flashlight held up (the torch's stance; its mirror the
# left hand), 91_32 a scared walk (the scared mood's — 100STYLE's InTheDark gropes with its arms out ahead), 79_73
# scared standing (the hands drawn to the chest), 133_01 down onto hands and knees, crawling, up again, 23_03 kneeling to
# comfort someone (a hand on them), and the shadowed's: 104_41 a zombie walk (the lurch), 120_22 a zombie's shamble
# standing (the lurk), 76_01's attack at the end of backing off (the windup and strike), 76_03 guarding against an
# attacker, arms up (exposed to a beam), and ducking from it (the recoil).
CLIPS += [
    _act("torch", "77_05", [0.6, 4.2], still=True),
    # (subject 91's soles stand 7–10 cm over its floor: a wider band to find them down)
    {"id": "walk-scared", "src": "cmu", "file": "cmu/91_32.bvh", "first": 1, "last": None, "cut": [5.0, 14.0],
     "loop": True, "mirror": True, "credit": CMU, "band": 0.16},
    _act("scared", "79_73", [3.6, 5.6], still=True, least=1.5),
    _act("crawldown", "133_01", [3.0, 4.6]),
    # (a crawl strikes no foot to loop on: one cycle cut by its left hand's lifts, 5.15–6.2 s — played by its phase)
    _act("crawl", "133_01", [5.15, 6.2], afloat=True),
    _act("crawlup", "133_01", [7.6, 9.3]),
    _act("kneeldown", "23_03", [0.2, 2.0], lying=True),
    _act("kneel", "23_03", [2.0, 4.1], still=True, least=1.5, lying=True),
    _act("kneelup", "23_03", [4.0, 5.5], lying=True),
    {"id": "walk-zombie", "src": "cmu", "file": "cmu/104_41.bvh", "first": 1, "last": None, "cut": [3.0, 11.0],
     "loop": True, "mirror": True, "credit": CMU},
    _act("lurk", "120_22", [0.2, 2.2]),
    _act("strike", "76_01", [5.8, 7.7]),
    _act("guard", "76_03", [1.2, 3.8]),
    _act("duck", "76_03", [6.5, 8.4]),
]


# (plan 137 phase 15, the user's: the double jump a real front somersault — none in the free captures (CMU's flips go
# back, sideways or onto the hands); Mixamo's "Front Flip", downloaded by the user (F1's option b for this clip), FBX →
# BVH by fbx2bvh.py. Its pelvis levelled off its upright frames only (`lying`): upside down, they'd tip it)
CLIPS += [
    # (from just before its take-off: its run-up's left wrist flipped 0.29 rad in a frame)
    {"id": "flipfront", "src": "mixamo", "file": "mixamo/front-flip.bvh", "first": 0, "last": None, "cut": [0.5, 1.68],
     "kind": "air", "lying": True, "mirror": False, "credit": MIXAMO},
]


# (plan 137 phase 15, the user's: Mixamo's — downloaded by the user, FBX → BVH by fbx2bvh.py — for the running slide
# (C on the run), the sprint (Shift held) and Q's dodge, a sprinting forward roll. The slide's feet do slide (no foot
# held: `afloat`); the sprint one cycle, tiled three times (tile_bvh.py) for the loop to be cut from; the roll's pelvis levelled off its upright frames, the floor band wide as 127_23's)
def _mx(id, file, **kw):
    return {"id": id, "src": "mixamo", "file": f"mixamo/{file}.bvh", "first": 0, "last": None, "mirror": True,
            "credit": MIXAMO, **kw}


CLIPS += [
    # (from 0.12 s: its run-in's last step flicked a toe; its pelvis levelled off its upright frames only — `lying`:
    # its heading held at the run's — `held_yaw`: off its rolled thigh line its lean back turned into a lean forward)
    _mx("slidemx", "running-slide", kind="air", afloat=True, lying=True, held_yaw=True, cut=[0.12, 1.55]),
    # (round 12, the user's: a run stopped in two steps — CMU 104 has none that hard; its left plants 0.2 s in and brakes
    # her to a stand by 0.6, the trailing right closing on its toes)
    _mx("stoprunmx", "run-to-stop", kind="stop", still_v=RUNV, held=0, air=6, ease=0.04, root_sigma=0.06),
    # (round 13, the user's: Shift's sprint Mixamo's "Fast Run" — its "Sprint" ran hunched, low, chin up: Fast Run's
    # trunk 24° over to Sprint's 33°, its hips 0.92 of a stand to 0.86 — one 0.52 s cycle, tiled ×5)
    # (round 16, the user's Mixamo crouch — mixamo/crouch/: its stand, its walk (one cycle, tiled ×5), down into it
    # (Crouching: stood a second, down over 1.0–2.4 s) and up out of it (Crouch To Stand: up over 0.4–1.6 s))
    _mx("mxcrouch-idle", "crouch/crouching-idle", still=True, least=2.0, fade=0.5),
    _mx("mxcrouch-walk", "crouch/crouched-walking-x5", loop=True, cycle=0.9),
    # (round 17, the user's "pressing C the left leg turns back": Mixamo's Crouching steps back into a kneel and slides
    # its left leg out a metre to the side — nothing like the squat it stands in, the kneeling leg folding backward
    # into it; its Crouch To Stand backwards swung a leg out as wide. No clip down: the graph blends straight into the
    # squat, GTA's way)
    _mx("mxcrouch-up", "crouch/crouch-to-stand", kind="shift", cut=[0.25, 2.0]),
    # (round 15, the user's Mixamo idles — mixamo/idle/: the stand and what's done standing)
    _mx("mxidle", "idle/idle", still=True, least=6.0),
    _mx("mxidle-neutral", "idle/neutral-idle", still=True, least=6.0),
    # (its knee raised and its foot dragged, the sad one's toe scuffing the floor: no foot held down — `afloat` — or the
    # world's pins kept them planted and the gesture was lost)
    _mx("mxidle-offensive", "idle/offensive-idle", still=True, least=6.0, afloat=True),
    _mx("mxidle-sad", "idle/sad-idle", still=True, least=1.5, fade=0.5, afloat=True),
    _mx("mxidle-warrior", "idle/warrior-idle", still=True, least=6.0),
    _mx("sprintmx", "fast-run-x5", loop=True, still_v=RUNV, held=0, air=6, ease=0.04, cycle=0.5),
    _mx("rollfwd", "sprinting-forward-roll", kind="land", still_v=RUNV, held=0, air=6, ease=0.04, band=0.32,
        lying=True),
]
