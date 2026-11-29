# Plan 134 — a person file's wear table changed in place: the rig's `life` extras (the JSON the game reads its
# garments' cuts and cloths from) edited without building the body again — the next build writes the same from
# wear.py. Only the glTF's JSON chunk is rewritten; its binary chunk is copied as it is.
#   python3 -I tools/art/life/glb_life.py FILE.glb GARMENT KEY=VALUE [KEY=VALUE…]   (VALUE as JSON, else a string)
import json
import struct
import sys

path, garment, *pairs = sys.argv[1:]
data = open(path, "rb").read()
magic, version, _ = struct.unpack_from("<4sII", data, 0)
assert magic == b"glTF", "not a glb"
jlen, jtype = struct.unpack_from("<I4s", data, 12)
assert jtype == b"JSON"
doc = json.loads(data[20 : 20 + jlen])
rest = data[20 + jlen :]
done = 0
for node in doc.get("nodes", []):
    ex = node.get("extras") or {}
    if "life" not in ex:
        continue
    life = json.loads(ex["life"]) if isinstance(ex["life"], str) else ex["life"]
    spec = life.setdefault("wear", {}).setdefault(garment, {})
    for kv in pairs:
        k, v = kv.split("=", 1)
        if k == "_file":
            # (a file of its own: in the wear files the game loads)
            life["wear_files"] = sorted(set(life.get("wear_files", [])) | {garment})
            continue
        try:
            spec[k] = json.loads(v)
        except json.JSONDecodeError:
            spec[k] = v
    ex["life"] = json.dumps(life) if isinstance(ex["life"], str) else life
    done += 1
assert done, "no rig with a life table"
js = json.dumps(doc, separators=(",", ":")).encode()
js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<4sII", b"glTF", version, 12 + 8 + len(js) + len(rest)) + struct.pack("<I4s", len(js), b"JSON") + js + rest
open(path, "wb").write(out)
print(f"{path}: {garment} {' '.join(pairs)}")
