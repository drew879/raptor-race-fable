#!/bin/sh
# The art the game ships with, made small enough for a phone to fetch quickly.
# The originals stay in art/; run this again after any of them changes.  Needs cwebp and ffmpeg.
set -e
cd "$(dirname "$0")/.."
mkdir -p public/art
glow="$(mktemp -d)/glow.png"
cwebp -quiet -q 84 art/home/home-background.png -o public/art/home-background.webp
cwebp -quiet -q 88 -alpha_q 92 -resize 1300 0 art/home/home-title.png -o public/art/home-title.webp
for name in feathered-tail baby-bird spider-web gobi-baby-nest gobi-brooding-parent gobi-first-eggs; do
  cwebp -quiet -q 86 -alpha_q 92 -resize 640 0 "art/finds/$name.png" -o "public/art/find-$name.webp"
  # the glow behind it on the loading screens: its outline, blurred, in the finds' turquoise, on a picture
  # with 30% more room on every side so the glow has faded to nothing before the edge (src/app/loader.ts)
  ffmpeg -loglevel error -y -i "art/finds/$name.png" -frames:v 1 -vf "format=rgba,scale=256:-2,pad=iw*1.6:ih*1.6:iw*0.3:ih*0.3:color=black@0,format=rgba,alphaextract,format=gray,gblur=sigma=13:steps=3,split[a][b];[b]format=rgba,lutrgb=r=53:g=214:b=196[c];[c][a]alphamerge,format=rgba" "$glow"
  cwebp -quiet -q 80 -alpha_q 100 "$glow" -o "public/art/glow-$name.webp"
done
rm -f "$glow"
# the results screen's pieces (the blank page is used only if it is there, and is not the home painting saved under its name)
cwebp -quiet -q 86 -alpha_q 92 -resize 520 0 art/results/chick.png -o public/art/results-chick.webp
cwebp -quiet -q 86 -alpha_q 92 -resize 300 0 art/results/amber.png -o public/art/results-amber.webp
cwebp -quiet -q 86 -alpha_q 92 -resize 360 0 art/results/log.png -o public/art/results-log.webp
cwebp -quiet -q 86 -alpha_q 92 -resize 900 0 art/results/next-gobi.png -o public/art/results-next-gobi.webp
cwebp -quiet -q 86 -alpha_q 92 -resize 900 0 art/results/next-more.png -o public/art/results-next-more.webp
cwebp -quiet -q 86 -alpha_q 92 -resize 560 0 art/results/pounce.png -o public/art/results-pounce.webp
cwebp -quiet -q 84 -resize 360 0 art/journal/jehol-forest-page.png -o public/art/journal-jehol-thumb.webp
cwebp -quiet -q 86 -resize 900 0 art/journal/jehol-forest-page.png -o public/art/journal-jehol-page.webp
cwebp -quiet -q 84 -resize 360 0 art/journal/gobi-desert-page.png -o public/art/journal-gobi-thumb.webp
cwebp -quiet -q 86 -resize 900 0 art/journal/gobi-desert-page.png -o public/art/journal-gobi-page.webp
# the Levels sheet: the paper, and a small painting for each level
cwebp -quiet -q 84 -alpha_q 92 -resize 900 0 art/levels/sheet.png -o public/art/levels-sheet.webp
for name in jehol-forest gobi-desert; do
  cwebp -quiet -q 86 -alpha_q 92 -resize 420 0 "art/levels/$name.png" -o "public/art/level-$name.webp"
done
if [ -f art/results/page.png ] && ! cmp -s art/results/page.png art/home/home-background.png; then
  cwebp -quiet -q 84 art/results/page.png -o public/art/results-page.webp
fi
ls -la public/art
