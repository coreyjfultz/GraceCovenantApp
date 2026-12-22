#!/usr/bin/env bash
# Put one secret into the server functions' settings, without it showing on the screen or staying
# in the command history, then restart the functions so they use it.
#
#   bash deploy/selfhost/set-secret.sh /opt/supabase-project YOUVERSION_APP_KEY
set -euo pipefail

PROJECT=${1:?usage: set-secret.sh <supabase-project-folder> <NAME>}
NAME=${2:?usage: set-secret.sh <supabase-project-folder> <NAME>}
case "$NAME" in YOUVERSION_APP_KEY|ANTHROPIC_API_KEY) ;; *) echo "This sets YOUVERSION_APP_KEY or ANTHROPIC_API_KEY only." >&2; exit 1;; esac
cd "$PROJECT"
[ -f .env.functions ] || { echo "No .env.functions in $PROJECT: run install-app.sh first." >&2; exit 1; }

read -rsp "Paste $NAME, then press Enter (nothing will show): " VALUE; echo
VALUE=$(printf %s "$VALUE" | tr -d '[:space:]')
[ -n "$VALUE" ] || { echo "Nothing was pasted; nothing changed." >&2; exit 1; }
case "$VALUE" in *[!A-Za-z0-9._~+/=-]*) echo "That has characters a key doesn't have; nothing changed. Copy it again." >&2; exit 1;; esac

umask 077
NEW=$(mktemp ./.env.functions.XXXXXX)
trap 'rm -f "$NEW"' EXIT
grep -v "^$NAME=" .env.functions > "$NEW" || true
printf '%s=%s\n' "$NAME" "$VALUE" >> "$NEW"
cat "$NEW" > .env.functions   # keeps the file's owner and permissions
sh run.sh recreate functions
echo "Saved $NAME (${#VALUE} characters)."
