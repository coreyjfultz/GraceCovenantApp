#!/usr/bin/env bash
# Makes grace-live.zip, the website plugin (docs/LIVE_STREAMING.md), ready for
# WordPress → Plugins → Add New → Upload Plugin. Bundles hls.js from node_modules,
# so run `npm ci` first.
#
#   bash deploy/wordpress/build-grace-live.sh   →  dist/grace-live.zip
set -euo pipefail
cd "$(dirname "$0")/../.."

HLS=node_modules/hls.js
[ -f "$HLS/dist/hls.light.min.js" ] || { echo "hls.js isn't installed: run npm ci first." >&2; exit 1; }

OUT=dist/grace-live-build
rm -rf "$OUT" && mkdir -p "$OUT/grace-live"
cp deploy/wordpress/grace-live/grace-live.php deploy/wordpress/grace-live/grace-live.js deploy/wordpress/grace-live/readme.txt "$OUT/grace-live/"
cp "$HLS/dist/hls.light.min.js" "$OUT/grace-live/"
cp "$HLS/LICENSE" "$OUT/grace-live/LICENSE-hls.js.txt"

rm -f dist/grace-live.zip
(cd "$OUT" && zip -qr ../grace-live.zip grace-live)
rm -rf "$OUT"
echo "Made dist/grace-live.zip"
