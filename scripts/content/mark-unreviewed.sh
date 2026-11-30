#!/usr/bin/env bash
# Keep newly converted library books out of the app until they are checked.
# Every content/library/*.book that is not in the current catalog (the books
# already reviewed and indexed) is added to content/.pending, except the ids
# given as arguments — the books you have just reviewed.
#   scripts/content/mark-unreviewed.sh [reviewed-id …]
set -euo pipefail
cd "$(dirname "$0")/../.."
indexed=$(node -e 'for (const b of require("./content/library/catalog.json")) console.log(b.id)')
for f in content/library/*.book; do
  id=$(basename "$f" .book)
  keep=0
  for r in "$@"; do [ "$r" = "$id" ] && keep=1; done
  grep -qxF "$id" <<<"$indexed" && keep=1
  [ $keep = 1 ] && continue
  line="^${id}\\.book\$"
  grep -qxF "$line" content/.pending || { echo "$line" >> content/.pending; echo "pending: $id"; }
done
