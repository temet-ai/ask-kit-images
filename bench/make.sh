#!/usr/bin/env bash
# Draws the bench pictures in bench/images. Needs ImageMagick; the floorplan pictures need a checkout of
# github.com/dawiddutoit/floorplan in FLOORPLAN; the page shots need the
# browser kit (ask-kit run browser shot) and python3 to serve bench/pages on 127.0.0.1:8731.
set -euo pipefail
cd "$(dirname "$0")"
F=${FLOORPLAN:?set FLOORPLAN to a checkout of github.com/dawiddutoit/floorplan}/guide/pictures
out=images
mkdir -p "$out"

cp "$F/plan-check.jpg" "$F/layers.jpg" "$F/drawing.jpg" "$F/marks.jpg" "$out/"
magick "$F/path.jpg" -crop 1300x830+1095+5 +repage -quality 88 "$out/model-render.jpg"        # the model, roof off
magick "$F/path.jpg" -crop 1080x830+5+5 +repage -quality 88 "$out/ground-floor-plan.jpg"       # the drawn plan beside it
magick "$out/drawing.jpg" -background white -splice 3x0 -crop 1400x933+0+0 +repage -quality 92 "$out/drawing-shifted.jpg"   # 3 px right
magick "$out/drawing.jpg" -fill white -draw "rectangle 944,852 1203,892" -quality 92 "$out/drawing-edited.jpg"              # FRONT ROOM painted out
magick "$out/drawing.jpg" -resize 92% -background white -gravity center -extent 1400x933 -quality 92 "$out/drawing-scaled.jpg"   # whole picture at 92%
magick "$out/drawing.jpg" \( +clone -crop 13x20+793+154 +repage \) -geometry +806+154 -composite -quality 92 "$out/drawing-dim.jpg"   # 1500 reads 1550
magick "$out/drawing.jpg" \( +clone -crop 9x45+946+164 +repage \) -geometry +976+164 -composite \( "$out/drawing.jpg" -crop 9x45+976+164 +repage \) -geometry +990+164 -composite -quality 92 "$out/drawing-tick.jpg"   # 1500/1900 tick 14 px right

font=$(fc-match -f '%{file}' 'DejaVu Sans')
magick -size 900x420 plasma:'#f4ecd8'-'#e6d8b8' -blur 0x2 -fill '#2b2118' -font "$font" -pointsize 30 \
  -annotate +40+70 'ANKH-MORPORK CITY WATCH' -pointsize 22 \
  -annotate +40+125 'Pseudopolis Yard, night rota' \
  -annotate +40+175 'Tuesday 22 December: Sgt. Colon, Cpl. Nobbs' \
  -annotate +40+215 'Wednesday 23 December: Cpl. Angua, Lance-Cst. Dorfl' \
  -annotate +40+255 'Shift starts 21:00, keys from the desk sergeant' \
  -pointsize 16 -fill '#6b5a48' -annotate +40+380 'Notice 4471, posted by Cmdr. Vimes' \
  -quality 88 "$out/watch-rota.jpg"

python3 -m http.server 8731 --bind 127.0.0.1 --directory pages >/dev/null 2>&1 &
server=$!
trap 'kill $server' EXIT
sleep 1
for page in library lodgings clacks post-office; do     # shot names its files by host, so one page at a time
  ask-kit run browser shot url="http://127.0.0.1:8731/$page.html" widths=390,1440 dir="$PWD/$out" > /dev/null
  mv "$out/127.0.0.1_8731-390.png" "$out/$page-390.png"
  mv "$out/127.0.0.1_8731-1440.png" "$out/$page-1440.png"
done
ask-kit run browser shot url=http://127.0.0.1:8731/library-changed.html widths=1440 dir="$PWD/$out" > /dev/null
mv "$out/127.0.0.1_8731-1440.png" "$out/library-changed-1440.png"   # library.html with the Octeday reading room open
ls "$out"
