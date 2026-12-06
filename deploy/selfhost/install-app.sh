#!/usr/bin/env bash
# Install (or update) the Grace Covenant app's server side into a self-hosted Supabase.
#
#   bash deploy/selfhost/install-app.sh /opt/supabase-project
#
# Run it from a checkout of this repository, on the server, after Supabase is installed and
# running (docs/SELF_HOSTING.md, step 4). Safe to run again after every app update: it
#   1. creates .env.functions (the functions' secrets) if it doesn't exist yet,
#   2. copies the app's server functions into Supabase and enables the church override,
#   3. applies any database migrations not applied before,
#   4. (re)creates the prayer/message notification hooks and the daily-verse schedule,
#   5. restarts sign-in, so it picks up the church's email wording (docker-compose.church.yml).
set -euo pipefail

PROJECT=${1:?usage: install-app.sh <supabase-project-folder>}
PROJECT=$(cd "$PROJECT" && pwd)
REPO=$(cd "$(dirname "$0")/../.." && pwd)
HERE="$REPO/deploy/selfhost"

[ -f "$PROJECT/docker-compose.yml" ] && [ -f "$PROJECT/.env" ] || { echo "No Supabase project in $PROJECT" >&2; exit 1; }
[ -d "$REPO/supabase/migrations" ] || { echo "Run this from a checkout of the app repository" >&2; exit 1; }
cd "$PROJECT"

# Read one VAR=value line from an env file (without running the file as a script).
envget() { grep -E "^$2=" "$1" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }

# ── 1. The functions' secrets ──────────────────────────────────────────────────────────────
if [ ! -f .env.functions ]; then
  cp "$HERE/env.functions.example" .env.functions
  sed -i "s/^WEBHOOK_SECRET=.*/WEBHOOK_SECRET=$(openssl rand -hex 32)/" .env.functions
  sed -i "s/^CRON_SECRET=.*/CRON_SECRET=$(openssl rand -hex 32)/" .env.functions
  chmod 600 .env.functions
  echo "Created .env.functions with new secrets. Check CHURCH_TIMEZONE in it."
fi
# Settings added in later app versions, for servers set up before them.
grep -q '^ANTHROPIC_API_KEY=' .env.functions || sed -n '/^# ── Sermon Workshop/,$p' "$HERE/env.functions.example" >> .env.functions
WEBHOOK_SECRET=$(envget .env.functions WEBHOOK_SECRET)
CRON_SECRET=$(envget .env.functions CRON_SECRET)
[ -n "$WEBHOOK_SECRET" ] && [ -n "$CRON_SECRET" ] || { echo "WEBHOOK_SECRET and CRON_SECRET must be set in .env.functions" >&2; exit 1; }
case "$WEBHOOK_SECRET$CRON_SECRET" in *[!A-Za-z0-9_-]*) echo "Use only letters, digits, - and _ in the secrets" >&2; exit 1;; esac

# ── 2. Server functions and the church override ────────────────────────────────────────────
cp "$HERE/docker-compose.church.yml" .
grep -qE '^COMPOSE_FILE=.*docker-compose\.church\.yml' .env || sh run.sh config add church
# Every function in the repository (bible, daily-verse, notify, sermon-assist, …) and their
# shared code. Supabase's own "main" and "hello" functions are left alone.
for dir in "$REPO"/supabase/functions/*/; do
  fn=$(basename "$dir")
  rm -rf "volumes/functions/$fn"
  cp -r "$dir" "volumes/functions/$fn"
done
sh run.sh recreate functions

# ── 3. Database migrations ─────────────────────────────────────────────────────────────────
PSQL=(docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -c "create schema if not exists church_admin;
  create table if not exists church_admin.migrations (name text primary key, applied_at timestamptz not null default now());"
for f in "$REPO"/supabase/migrations/*.sql; do
  name=$(basename "$f")
  done_already=$("${PSQL[@]}" -tA -c "select 1 from church_admin.migrations where name = '$name'")
  if [ "$done_already" = "1" ]; then continue; fi
  echo "Applying $name"
  { echo "begin;"; cat "$f"; echo; echo "insert into church_admin.migrations (name) values ('$name');"; echo "commit;"; } | "${PSQL[@]}"
done

# ── 4. Notification hooks and the daily-verse schedule ─────────────────────────────────────
# The database calls the functions service directly on the internal Docker network.
FN=http://functions:9000
"${PSQL[@]}" <<SQL
create extension if not exists pg_net;
create extension if not exists pg_cron;

drop trigger if exists church_notify_prayer on public.prayer_requests;
create trigger church_notify_prayer after insert on public.prayer_requests
  for each row execute function supabase_functions.http_request(
    '$FN/notify', 'POST', '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}', '{}', '5000');

drop trigger if exists church_notify_message on public.messages;
create trigger church_notify_message after insert on public.messages
  for each row execute function supabase_functions.http_request(
    '$FN/notify', 'POST', '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}', '{}', '5000');

drop trigger if exists church_notify_serving on public.volunteer_signups;
create trigger church_notify_serving after insert on public.volunteer_signups
  for each row execute function supabase_functions.http_request(
    '$FN/notify', 'POST', '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}', '{}', '5000');

-- 10:30 UTC is 6:30 AM Eastern in winter. Change the time here, then run this script again.
select cron.unschedule(jobid) from cron.job where jobname = 'daily-verse';
select cron.schedule('daily-verse', '30 10 * * *',
  \$\$ select net.http_post(url := '$FN/daily-verse', headers := '{"x-cron-secret":"$CRON_SECRET"}'::jsonb) \$\$);
SQL

# ── 5. Sign-in, with the church's email templates ──────────────────────────────────────────
sh run.sh recreate auth

echo
echo "Done. App server installed into $PROJECT."
echo "Publishable key for the app (EXPO_PUBLIC_SUPABASE_ANON_KEY): $(envget .env SUPABASE_PUBLISHABLE_KEY)"
echo "Server address for the app (EXPO_PUBLIC_SUPABASE_URL):        $(envget .env SUPABASE_PUBLIC_URL)"
[ -n "$(envget .env.functions ANTHROPIC_API_KEY)" ] || echo "Claude (Sermon Workshop) is off: put an API key in ANTHROPIC_API_KEY in $PROJECT/.env.functions, then run this again."

