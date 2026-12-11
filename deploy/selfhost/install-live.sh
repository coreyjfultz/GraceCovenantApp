#!/usr/bin/env bash
# Turn on live streaming on the church server (docs/LIVE_STREAMING.md).
#
#   bash deploy/selfhost/install-live.sh /opt/supabase-project
#
# Run it from a checkout of this repository, on the server, after install-app.sh. It
#   1. copies the streaming server's settings and the relay into the Supabase project folder,
#   2. writes .env.live with the address and key the relay uses to reach the app's database
#      (the same ones the server functions use),
#   3. asks for the Cloudflare R2 bucket the app and website play from (optional; you can run it
#      again later to add it, see docs/LIVE_STREAMING.md),
#   4. adds docker-compose.live.yml to the project and starts the two services,
#   5. fills in the addresses in the app and prints what to put in OBS.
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
cp "$HERE/live/relay/Dockerfile" "$HERE/live/relay/relay.mjs" "$HERE/live/relay/s3.mjs" live/relay/
cp "$HERE/docker-compose.live.yml" .
ip=$(hostname -I | awk '{print $1}')
# The in-building feed tells phones to reach the server at its address on the church network.
printf 'MTX_WEBRTCADDITIONALHOSTS=%s\n' "$ip" > .env.mediamtx

# ── 2. How the relay reaches the database ──────────────────────────────────────────────────
if [ ! -f .env.live ]; then
  url=$(docker compose exec -T functions printenv SUPABASE_URL | tr -d '\r')
  key=$(docker compose exec -T functions printenv SUPABASE_SERVICE_ROLE_KEY | tr -d '\r')
  [ -n "$url" ] && [ -n "$key" ] || { echo "Couldn't read SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the functions service. Is Supabase running?" >&2; exit 1; }
  umask 077
  printf 'SUPABASE_URL=%s\nSUPABASE_SERVICE_ROLE_KEY=%s\n' "$url" "$key" > .env.live
  echo "Created .env.live (private: it holds the server's service key)."
fi

# ── 3. Cloudflare R2: where the app and the website play the stream from ──────────────────
# The keys are typed here on the server and kept only in .env.live, never anywhere else.
public_url=''
if ! grep -q '^R2_SECRET_ACCESS_KEY=.' .env.live && [ -t 0 ]; then
  echo
  read -r -p "Set up Cloudflare R2 for the app and website now? (docs/LIVE_STREAMING.md) [y/N] " yn
  if [[ "$yn" =~ ^[Yy] ]]; then
    read -r -p "  Cloudflare account ID: " r2_account
    read -r -p "  Bucket name: " r2_bucket
    read -r -p "  Access Key ID: " r2_id
    read -r -s -p "  Secret Access Key (not shown): " r2_secret; echo
    read -r -p "  The bucket's public address, e.g. https://live.gracecovenant-church.com: " public_url
    if [ -n "$r2_account" ] && [ -n "$r2_bucket" ] && [ -n "$r2_id" ] && [ -n "$r2_secret" ]; then
      umask 077
      sed -i '/^R2_/d' .env.live
      printf 'R2_ACCOUNT_ID=%s\nR2_BUCKET=%s\nR2_ACCESS_KEY_ID=%s\nR2_SECRET_ACCESS_KEY=%s\n' "$r2_account" "$r2_bucket" "$r2_id" "$r2_secret" >> .env.live
      echo "  Saved in .env.live."
    else
      echo "  Something was left empty; skipped. Run this again to add it."
      public_url=''
    fi
  fi
fi

# ── 4. Start it ────────────────────────────────────────────────────────────────────────────
grep -qE '^COMPOSE_FILE=.*docker-compose\.live\.yml' .env || sh run.sh config add live
docker compose up -d --build mediamtx live-relay

# ── 5. Addresses in the app, and OBS ───────────────────────────────────────────────────────
PSQL=(docker compose exec -T db psql -U postgres -d postgres -tA)
"${PSQL[@]}" -c "update public.live_settings set ingest_url = 'rtmp://$ip:1935' where id = 1 and ingest_url = ''" > /dev/null
"${PSQL[@]}" -c "update public.live_settings set room_url = 'http://$ip:8889/room' where id = 1 and room_url = ''" > /dev/null
public_url=${public_url%/}
if [[ "$public_url" =~ ^https://[^[:space:]\']+$ ]]; then
  "${PSQL[@]}" -c "update public.live_settings set playback_url = '$public_url/church/index.m3u8' where id = 1 and playback_url = ''" > /dev/null
fi
echo
if grep -q '^R2_SECRET_ACCESS_KEY=.' .env.live; then
  sleep 5 # the relay checks the bucket as it starts
  docker compose logs --tail 20 live-relay 2>/dev/null | grep -E 'R2:' | tail -1 || true
fi
echo
echo "Live streaming is on."
echo "In OBS: Settings → Stream → Service: Custom…"
echo "  Server:     rtmp://$ip:1935"
echo "  Stream key: church?key=<the stream key>"
echo "Admins see the full stream key in the app: More → Live streaming."
echo "Add YouTube, Facebook and the rest there too. Then start streaming in OBS."
echo "In the building (church Wi-Fi): http://$ip:8889/room, less than a second behind."
