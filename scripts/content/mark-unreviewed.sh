#!/usr/bin/env bash
# Add every library book that isn't committed yet to content/.pending, except the ids passed
# as arguments (the ones just reviewed). Run right before `npm run content:index` while
# conversion jobs are still writing new books.
cd "$(dirname "$0")/../.."
for f in $(git ls-files --others --exclude-standard content/library | grep '\.book$' | sed 's#content/library/##; s#\.book$##'); do
  keep=0; for id in "$@"; do [ "$id" = "$f" ] && keep=1; done
  [ $keep = 1 ] && continue
  line="^${f}\\.book\$"
  grep -qxF "$line" content/.pending || { echo "$line" >> content/.pending; echo "pending: $f"; }
done
