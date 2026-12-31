#!/usr/bin/env bash
# Put one secret into the server functions' settings, without it showing on the screen or staying
# in the command history, then restart the functions so they use it.
#
#   bash deploy/selfhost/set-secret.sh /opt/supabase-project YOUVERSION_APP_KEY
set -euo pipefail

PROJECT=${1:?usage: set-secret.sh <supabase-project-folder> <NAME>}
NAME=${2:?usage: set-secret.sh <supabase-project-folder> <NAME>}
KNOWN="YOUVERSION_APP_KEY ESV_API_KEY ANTHROPIC_API_KEY STRIPE_RESTRICTED_KEY PLAID_CLIENT_ID PLAID_SECRET PLAID_ENV"
case " $KNOWN " in *" $NAME "*) ;; *) echo "This sets only: $KNOWN" >&2; exit 1;; esac
cd "$PROJECT"
[ -f .env.functions ] || { echo "No .env.functions in $PROJECT: run install-app.sh first." >&2; exit 1; }

read -rsp "Paste $NAME, then press Enter (nothing will show): " VALUE; echo
VALUE=$(printf %s "$VALUE" | tr -d '[:space:]')
[ -n "$VALUE" ] || { echo "Nothing was pasted; nothing changed." >&2; exit 1; }
case "$VALUE" in *[!A-Za-z0-9._~+/=-]*) echo "That has characters a key doesn't have; nothing changed. Copy it again." >&2; exit 1;; esac
# The church's giving is only ever read, so only a key that can't do more is taken.
if [ "$NAME" = STRIPE_RESTRICTED_KEY ]; then
  case "$VALUE" in rk_*) ;; *) echo "That isn't a restricted key (they start with rk_); nothing changed. See docs/FINANCES.md." >&2; exit 1;; esac
fi
if [ "$NAME" = PLAID_ENV ]; then
  case "$VALUE" in production|sandbox) ;; *) echo "PLAID_ENV is production or sandbox; nothing changed." >&2; exit 1;; esac
fi

umask 077
NEW=$(mktemp ./.env.functions.XXXXXX)
trap 'rm -f "$NEW"' EXIT
grep -v "^$NAME=" .env.functions > "$NEW" || true
printf '%s=%s\n' "$NAME" "$VALUE" >> "$NEW"
cat "$NEW" > .env.functions   # keeps the file's owner and permissions
sh run.sh recreate functions
echo "Saved $NAME (${#VALUE} characters)."
