"""Plan 137 phase 12 — the skate's clips onto the new pack's encoding (F6, decided 2026-11-30: the 80 hand-keyed clips
of tools/art/skate-anim moved, not re-made — their footage was only ever measured). Reads the skate build's
apps/client/public/life/skate/anim.json and writes apps/client/public/life/anim/skate.json: the same clips, each channel
that moves as base64 little-endian Int16 with its own scale (the mocap pack's way: chars/anim/mocap.ts), the ones that
don't as their number; the sample times as milliseconds. Its own file, not in mocap.json: a skater needs none of the
people's clips (7.7 MB since phase 14 folded their mirrors; each decoded only when first played). Euler channels kept as Euler: a board's
flip turns through 2π and more, unwrapped, which a quaternion would fold.

    python3 tools/art/anim/skate_pack.py
"""
import base64
import json
import os
import struct

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), "../../.."))
SRC = os.path.join(ROOT, "apps/client/public/life/skate/anim.json")
OUT = os.path.join(ROOT, "apps/client/public/life/anim/skate.json")


def i16(values, scale):
    q = [max(-32767, min(32767, round(v / scale))) for v in values]
    return base64.b64encode(struct.pack(f"<{len(q)}h", *q)).decode("ascii")


def main():
    doc = json.load(open(SRC))
    out = {k: v for k, v in doc.items() if k != "clips"}
    out["version"] = 2
    out["about"] = (
        "plan 137 phase 12: the skate's hand-keyed clips (tools/art/skate-anim) in the new pack's encoding — each moving "
        "channel {s: its scale, d: base64 Int16 LE}, a still one its number; t in ms (Int16). " + str(doc.get("about", ""))
    )
    clips = {}
    worst = 0.0
    for cid, c in doc["clips"].items():
        cc = {k: v for k, v in c.items() if k not in ("ch", "t")}
        cc["t"] = i16([x * 1000 for x in c["t"]], 1.0)
        ch = {}
        for name, v in c["ch"].items():
            if isinstance(v, list):
                top = max(1e-9, max(abs(x) for x in v))
                s = top / 32767
                ch[name] = {"s": s, "d": i16(v, s)}
                worst = max(worst, s / 2)
            else:
                ch[name] = v
        cc["ch"] = ch
        clips[cid] = cc
    out["clips"] = clips
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, "w"), separators=(",", ":"))
    print(f"wrote {OUT} {os.path.getsize(OUT) // 1024} KB from {os.path.getsize(SRC) // 1024} KB · {len(clips)} clips · "
          f"worst rounding {worst:.2e}")


main()
