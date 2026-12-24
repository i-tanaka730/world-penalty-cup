#!/bin/sh
# crowd atlas (needs `npm run dev`): bake.sh <tmpdir>
node "$(dirname "$0")/shot.mjs" "$1/bake" m=bake && python3 - "$1" <<'P'
import sys; from PIL import Image
c=Image.open(sys.argv[1]+'/bake_c.png');m=Image.open(sys.argv[1]+'/bake_m.png').convert('L')
c.save('public/assets/crowd.webp',quality=88);m.save('public/assets/crowd_mask.webp',quality=70)
P
