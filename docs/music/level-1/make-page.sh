#!/bin/sh
# The level 1 song page as it is published: song.html as index.html, with the game's recorded layers
# beside it as chase/*.mp4 (the host serves .mp4 names and not .m4a) and the page's own extra sounds
# as extra/*.mp4 (made by make-extra.mjs, kept in git as extra/*.m4a). Writes docs/music/level-1/out,
# which is not in git. Publish that folder's files; for a silent look, serve it and open index.html?mute.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
rm -rf "$here/out"
mkdir -p "$here/out/chase" "$here/out/extra"
cp "$here/song.html" "$here/out/index.html"
for f in "$root"/public/music/chase/*.m4a; do cp "$f" "$here/out/chase/$(basename "$f" .m4a).mp4"; done
for f in "$here"/extra/*.m4a; do [ -e "$f" ] && cp "$f" "$here/out/extra/$(basename "$f" .m4a).mp4"; done
ls "$here/out" "$here/out/chase" "$here/out/extra"
