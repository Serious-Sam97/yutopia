#!/bin/sh
# Plan 73 — every life-look asset built and packed for the web (docs/plan/73, "Rebuilding the assets"):
# Blender writes each .glb (meshopt geometry, PNG textures), pack_glb.py encodes the textures to KTX2.
#   sh tools/art/life/build_all.sh            (from the repo root)
# The people need the works by others (plan 75) extracted, in $HAIR_IMPORTS (default
# ../yutopia-art-src/sketchfab): `python3 tools/art/life/sources.py extract` and `… sheet`, once.
set -e
cd "$(dirname "$0")/../../.."
OUT=apps/client/public/life
B="blender -b --factory-startup"
TMP=$(mktemp -d)
# (the garments and hair made by script, plan 73 phase 5: "sample" the sign-off's handful)
WEAR=${WEAR:-sample}
for who in man woman; do
  # (the slim and broad bodies first, dumped; the regular build takes them as its morphs — plan 73 phase 4)
  for body in slim broad; do
    $B -P tools/art/life/build_person.py -- --who "$who" --body "$body" --wear "$WEAR" --dump "$TMP/$who-$body.npz" | grep dumped
  done
  $B -P tools/art/life/build_person.py -- --who "$who" --paint --wear "$WEAR" --morphs "slim=$TMP/$who-slim.npz,broad=$TMP/$who-broad.npz" | grep -E "wrote|shoulders"
  python3 -I tools/art/life/pack_glb.py "$OUT/person-$who-painted.glb" "$OUT/person-$who-painted.glb"
  # (its garments and hair, phase 5: a file each — 5.4, a person loads only what they wear)
  for g in "$OUT/wear-$who"/*.glb; do python3 -I tools/art/life/pack_glb.py "$g" "$g" > /dev/null; done
  # (its far person, plan 73 4.5: one coarse mesh, no textures)
  python3 -I tools/art/life/pack_glb.py "$OUT/person-$who-far.glb" "$OUT/person-$who-far.glb"
done
# plan 131: the man on Blender Studio's CC0 body, MakeHuman kept as its cage (the GTA V look; the bundle from
# download.blender.org, in $BS_BUNDLE) — its three bodies' MakeHuman scenes, then the new person
BS_BUNDLE=${BS_BUNDLE:-../yutopia-art-src/blender-studio/hbm/human_base_meshes_bundle.blend}
if [ -f "$BS_BUNDLE" ]; then
  P=tools/art/life/build_person.py
  for who in man woman; do
    # (the look's scene with every garment; its twins: the bodies, the firmer, the old)
    $B -P $P -- --who "$who" --look gtav --bare --tex 2048 --wear all --out "$TMP" --blend "$TMP/mh-gtav-$who-wear.blend" | grep saved
    for body in slim broad; do
      $B -P $P -- --who "$who" --look gtav --bare --tex 512 --body "$body" --out "$TMP" --blend "$TMP/mh-gtav-$who-$body.blend" | grep saved
    done
    $B -P $P -- --who "$who" --look gtav --bare --def --tex 512 --out "$TMP" --blend "$TMP/mh-gtav-$who-def.blend" | grep saved
    $B -P $P -- --who "$who" --look gtav-old --bare --tex 512 --out "$TMP" --blend "$TMP/mh-gtav-$who-old.blend" | grep saved
    # (no `| head` on this pipe: it kills the build)
    BS_DEBUG="$TMP" $B -P tools/art/life/build_bs.py -- "$TMP/mh-gtav-$who-wear.blend" "$BS_BUNDLE" "$who" "$OUT" | grep wrote
    # (plan 132: every hair and beard groomed on the new head, over the files the build moved across)
    blender -b "$TMP/bs-$who.blend" -P tools/art/life/groom.py -- "$OUT/wear-$who-bs" all | grep -E "wrote|triangles"
    # (plan 134 phase 4: every shoe modelled on the new body — over the CC0 pack's files the build moved across)
    blender -b "$TMP/bs-$who.blend" -P tools/art/life/shoes.py -- "$OUT/wear-$who-bs" all --game | grep -E "wrote"
    blender -b "$TMP/bs-$who.blend" -P tools/art/life/hats.py -- "$OUT/wear-$who-bs" all --game | grep -E "wrote"
    blender -b "$TMP/bs-$who.blend" -P tools/art/life/extras.py -- "$OUT/wear-$who-bs" all --game | grep -E "wrote"
    python3 -I tools/art/life/pack_glb.py "$OUT/person-$who-bs.glb" "$OUT/person-$who-bs.glb"
    for g in "$OUT/wear-$who-bs"/*.glb; do python3 -I tools/art/life/pack_glb.py "$g" "$g" > /dev/null; done
  done
fi
# the strand sheets every groomed hair samples (plan 132): baked in Cycles, KTX2 (UASTC: thin strands) once each
for k in straight curly; do
  SHEET_SAMPLES=256 $B -P tools/art/life/bake_strands.py -- "$TMP/strands-$k.png" "$k" | grep wrote
  mkdir -p "$OUT/hair"
  "${BASISU:-$HOME/Developer/projects/yondra/yutopia-art-src/tools/basis_universal/bin/basisu}" -ktx2 -mipmap -quiet -linear \
    -uastc -uastc_level 2 -uastc_rdo_l 0.75 "$TMP/strands-$k.png" -output_file "$OUT/hair/strands-$k.ktx2" > /dev/null
done
# the credits (plan 75): the works by others in what was built → public/credits.json, each file stamped
# with its own (after the packing: pack_glb rewrites the files)
python3 tools/credits.py
$B -P tools/art/life/build_plant.py | grep wrote
python3 -I tools/art/life/pack_glb.py "$OUT/plant-rubber.glb" "$OUT/plant-rubber.glb"
$B -P tools/art/life/build_tree.py | grep wrote
python3 -I tools/art/life/pack_glb.py "$OUT/tree-leafy.glb" "$OUT/tree-leafy.glb"
# the material library (phase 3): painted by code, KTX2 into public/life/mat
node --experimental-strip-types tools/art/life/materials.mts | tail -1
