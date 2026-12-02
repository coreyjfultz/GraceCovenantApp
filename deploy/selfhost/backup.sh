#!/usr/bin/env bash
# Back up the church app server and copy the backup off-site.
#
#   bash backup.sh /opt/supabase-project            # nightly: database dump + sermon files (no downtime)
#   bash backup.sh /opt/supabase-project --full     # weekly: stops Supabase ~2 minutes and copies
#                                                   # everything (database files, keys, settings)
#
# Backups go to /var/backups/church-app and, if an rclone remote named "offsite" exists,
# to offsite:church-app/. Set that remote up as an *encrypted* (crypt) remote — the backups
# contain members' accounts, prayer requests, messages and the server's secret keys.
# Keeps 14 nightly and 8 weekly backups locally; set OFFSITE_KEEP_DAYS for the off-site copy.
set -euo pipefail

PROJECT=${1:?usage: backup.sh <supabase-project-folder> [--full]}
MODE=${2:-}
PROJECT=$(cd "$PROJECT" && pwd)
DEST=${BACKUP_DIR:-/var/backups/church-app}
OFFSITE=${OFFSITE_REMOTE:-offsite:church-app}
OFFSITE_KEEP_DAYS=${OFFSITE_KEEP_DAYS:-60}
STAMP=$(date +%Y-%m-%d_%H%M)
umask 077
mkdir -p "$DEST/nightly" "$DEST/weekly"
cd "$PROJECT"

if [ "$MODE" = "--full" ]; then
  # A cold copy of the whole project: the database's own files (with Supabase's internal
  # schemas and roles), stored files, .env and .env.functions, plus the database settings
  # volume that holds its encryption key. Restoring it brings back the server exactly.
  OUT="$DEST/weekly/church-app-full-$STAMP.tar.gz"
  CFG=$(docker volume ls -q | grep -E '(^|_)db-config$' | head -1 || true)
  sh run.sh stop
  trap 'sh run.sh start' EXIT
  if [ -n "$CFG" ]; then
    docker run --rm -v "$CFG":/cfg:ro -v "$PROJECT":/out alpine tar -C /cfg -czf /out/db-config.tar.gz .
  fi
  tar -C "$(dirname "$PROJECT")" -czf "$OUT" "$(basename "$PROJECT")"
  rm -f "$PROJECT/db-config.tar.gz"
  sh run.sh start
  trap - EXIT
  ls -1t "$DEST"/weekly/*.tar.gz | tail -n +9 | xargs -r rm -f
else
  # A logical dump of the database (restorable into a fresh install of the same Supabase
  # version) and the uploaded files, taken while everything keeps running.
  OUT="$DEST/nightly/church-app-$STAMP.tar.gz"
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  docker compose exec -T db pg_dump -U supabase_admin -d postgres -Fc > "$WORK/database.dump"
  [ -s "$WORK/database.dump" ] || { echo "Database dump is empty" >&2; exit 1; }
  cp .env "$WORK/env"; cp .env.functions "$WORK/env.functions" 2>/dev/null || true
  tar -C "$WORK" -czf "$OUT" . -C "$PROJECT/volumes" storage
  ls -1t "$DEST"/nightly/*.tar.gz | tail -n +15 | xargs -r rm -f
fi
echo "Backup written: $OUT ($(du -h "$OUT" | cut -f1))"

if command -v rclone >/dev/null && rclone listremotes | grep -q "^${OFFSITE%%:*}:$"; then
  rclone copy "$OUT" "$OFFSITE/$(basename "$(dirname "$OUT")")/"
  rclone delete --min-age "${OFFSITE_KEEP_DAYS}d" "$OFFSITE"
  echo "Copied off-site to $OFFSITE"
else
  echo "WARNING: no rclone remote '${OFFSITE%%:*}' — this backup is only on this server." >&2
fi
