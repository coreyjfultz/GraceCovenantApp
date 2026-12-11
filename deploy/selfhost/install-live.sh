#!/usr/bin/env bash
# Turn on live streaming on the church server (docs/LIVE_STREAMING.md).
#
#   bash deploy/selfhost/install-live.sh /opt/supabase-project
#
# Run it from a checkout of this repository, on the server, after install-app.sh. It
#   1. copies the streaming server's settings and the relay into the Supabase project folder,
#   2. writes .env.live with the address and key the relay uses to reach the app's database
#      (the same ones the server functions use),
#   3. adds docker-compose.live.yml to the project and starts the two services,
#   4. prints what to put in OBS.
# Safe to run again; install-app.sh also refreshes it on every app update once it is on.
set -euo pipefail

PROJECT=${1:?usage: install-live.sh <supabase-project-folder>}
PROJECT=$(cd "$PROJECT" && pwd)
REPO=$(cd "$(dirname "$0")/../.." && pwd)
HERE="$REPO/deploy/selfhost"

[ -f "$PROJECT/docker-compose.yml" ] && [ -f "$PROJECT/.env" ] || { echo "No Supabase project in $PROJECT" >&2; exit 1; }
cd "$PROJECT"

# ── 1. Files ───────────────────────────────────────────────────────────────────────────────
mkdir -p live/relay
cp "$HERE/live/mediamtx.yml" live/
cp "$HERE/live/relay/Dockerfile" "$HERE/live/relay/relay.mjs" live/relay/
cp "$HERE/docker-compose.live.yml" .

# ── 2. How the relay reaches the database ──────────────────────────────────────────────────
if [ ! -f .env.live ]; then
  url=$(docker compose exec -T functions printenv SUPABASE_URL | tr -d '\r')
  key=$(docker compose exec -T functions printenv SUPABASE_SERVICE_ROLE_KEY | tr -d '\r')
  [ -n "$url" ] && [ -n "$key" ] || { echo "Couldn't read SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the functions service. Is Supabase running?" >&2; exit 1; }
  umask 077
  printf 'SUPABASE_URL=%s\nSUPABASE_SERVICE_ROLE_KEY=%s\n' "$url" "$key" > .env.live
  echo "Created .env.live (private: it holds the server's service key)."
fi

# ── 3. Start it ────────────────────────────────────────────────────────────────────────────
grep -qE '^COMPOSE_FILE=.*docker-compose\.live\.yml' .env || sh run.sh config add live
docker compose up -d --build mediamtx live-relay

# ── 4. OBS ─────────────────────────────────────────────────────────────────────────────────
PSQL=(docker compose exec -T db psql -U postgres -d postgres -tA)
ip=$(hostname -I | awk '{print $1}')
"${PSQL[@]}" -c "update public.live_settings set ingest_url = 'rtmp://$ip:1935' where id = 1 and ingest_url = ''" > /dev/null
echo
echo "Live streaming is on."
echo "In OBS: Settings → Stream → Service: Custom…"
echo "  Server:     rtmp://$ip:1935"
echo "  Stream key: church?key=<the stream key>"
echo "Admins see the full stream key in the app: More → Live streaming."
echo "Add YouTube, Facebook and the rest there too. Then start streaming in OBS."
