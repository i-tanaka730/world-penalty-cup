#!/bin/sh
# usage: build_all.sh <anny/data/mpfb2> <makehuman-data/public/data> <cmu-mocap/data>
set -e
cd "$(dirname "$0")"; T=$(mktemp -d); OUT=../../public/assets
python3 build_characters.py --mpfb "$1" --mhdata "$2" --out "$T"
python3 build_anims.py --cmu "$3" --rest "$T/rest.json" --out $OUT/anims
python3 build_folds.py "$T/folds.webp"
mkdir -p $OUT/characters; cp "$T"/*.webp $OUT/characters/
for f in "$T"/*.raw.glb; do echo "$f"; done | xargs -P 4 -I{} sh -c 'npx gltf-transform meshopt "$1" "'$OUT'/characters/$(basename "$1" .raw.glb).glb" --level high >/dev/null' _ {}
ls -la $OUT/characters | tail -n +2; rm -r "$T"
