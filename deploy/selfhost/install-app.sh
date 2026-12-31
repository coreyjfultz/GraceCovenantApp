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
#   4. (re)creates the notification hooks (prayer, messages, serving, tasks, new members) and the
#      daily-verse, reminder and finance schedules,
#   5. restarts sign-in, so it picks up the church's email wording (docker-compose.church.yml),
#   6. updates live streaming, if it has been turned on (install-live.sh).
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
grep -q '^YOUVERSION_APP_KEY=' .env.functions || printf '\n# The NASB 1995: the App Key from platform.youversion.com (docs/NASB.md).\nYOUVERSION_APP_KEY=\n' >> .env.functions
grep -q '^ESV_API_KEY=' .env.functions || printf '\n# The ESV: the key from api.esv.org (docs/ESV.md).\nESV_API_KEY=\n' >> .env.functions
grep -q '^FINANCE_KEY=' .env.functions || { echo; sed -n '/^# ── Finances/,/^FINANCE_KEY=/p' "$HERE/env.functions.example"; } >> .env.functions
# Locks the bank links kept in the database. Made once, and never changed: a new one means linking again.
[ -n "$(envget .env.functions FINANCE_KEY)" ] || sed -i "s/^FINANCE_KEY=.*/FINANCE_KEY=$(openssl rand -hex 32)/" .env.functions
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

# ── 4. Notification hooks, and the daily-verse, reminder and finance schedules ──────────────────────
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

drop trigger if exists church_notify_report on public.message_reports;
create trigger church_notify_report after insert on public.message_reports
  for each row execute function supabase_functions.http_request(
    '$FN/notify', 'POST', '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}', '{}', '5000');

drop trigger if exists church_notify_serving on public.volunteer_signups;
create trigger church_notify_serving after insert on public.volunteer_signups
  for each row execute function supabase_functions.http_request(
    '$FN/notify', 'POST', '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}', '{}', '5000');

-- New members waiting for approval (to pastors and admins), and members once approved: push (notify).
-- Guests don't wait for approval, so they send nothing until they ask to become members.
-- "Waiting" is sent once the person can sign in: when their profile is made (Google, Microsoft,
-- Apple) or when they confirm their email address (password accounts); notify checks which.
create or replace function church_admin.notify_member() returns trigger
language plpgsql security definer set search_path = public as \$f\$
declare kind text;
begin
  if tg_table_schema = 'auth' then
    if old.email_confirmed_at is null and new.email_confirmed_at is not null then kind := 'new_member'; end if;
  elsif tg_op = 'INSERT' then
    -- Only if already confirmed; otherwise the confirmation (above) sends it, so it goes once.
    if not new.approved and new.role <> 'guest' and exists (select 1 from auth.users u where u.id = new.id and u.email_confirmed_at is not null) then
      kind := 'new_member';
    end if;
  elsif old.role = 'guest' and new.role = 'member' and not new.approved then
    kind := 'new_member';
  elsif new.approved and not old.approved then
    kind := 'member_approved';
  end if;
  if kind is not null then
    perform net.http_post(
      url := '$FN/notify',
      body := jsonb_build_object('type', 'INSERT', 'table', kind, 'record', jsonb_build_object('id', new.id)),
      headers := '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}'::jsonb);
  end if;
  return new;
end \$f\$;

drop trigger if exists church_notify_member on public.profiles;
create trigger church_notify_member after insert or update of approved, role on public.profiles
  for each row execute function church_admin.notify_member();
drop trigger if exists church_notify_confirmed on auth.users;
create trigger church_notify_confirmed after update of email_confirmed_at on auth.users
  for each row execute function church_admin.notify_member();

-- Tasks: to the person one is given to, and to whoever gave it when they check it off.
create or replace function church_admin.notify_task() returns trigger
language plpgsql security definer set search_path = public as \$f\$
declare kind text;
begin
  if new.assigned_to is null then return new; end if;
  if tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to then kind := 'task_assigned';
  elsif auth.uid() = new.assigned_to and ((old.done_at is null and new.done_at is not null) or new.last_done_at is distinct from old.last_done_at) then kind := 'task_done';
  end if;
  if kind is not null then
    perform net.http_post(
      url := '$FN/notify',
      body := jsonb_build_object('type', 'INSERT', 'table', kind, 'record', jsonb_build_object('id', new.id)),
      headers := '{"Content-Type":"application/json","x-webhook-secret":"$WEBHOOK_SECRET"}'::jsonb);
  end if;
  return new;
end \$f\$;

drop trigger if exists church_notify_task on public.tasks;
create trigger church_notify_task after insert or update on public.tasks
  for each row execute function church_admin.notify_task();

-- Reminders for serving, events and tasks: whatever is due, every ten minutes.
select cron.unschedule(jobid) from cron.job where jobname = 'reminders';
select cron.schedule('reminders', '*/10 * * * *',
  \$\$ select net.http_post(url := '$FN/reminders', headers := '{"x-cron-secret":"$CRON_SECRET"}'::jsonb) \$\$);

-- Finances: gifts, bank and card transactions, and the alerts about them, every ten minutes.
select cron.unschedule(jobid) from cron.job where jobname = 'finance';
select cron.schedule('finance', '5-59/10 * * * *',
  \$\$ select net.http_post(url := '$FN/finance', headers := '{"x-cron-secret":"$CRON_SECRET"}'::jsonb, timeout_milliseconds := 120000) \$\$);

-- 10:30 UTC is 6:30 AM Eastern in winter. Change the time here, then run this script again.
select cron.unschedule(jobid) from cron.job where jobname = 'daily-verse';
select cron.schedule('daily-verse', '30 10 * * *',
  \$\$ select net.http_post(url := '$FN/daily-verse', headers := '{"x-cron-secret":"$CRON_SECRET"}'::jsonb) \$\$);
SQL

# ── 5. Sign-in, with the church's email templates ──────────────────────────────────────────
sh run.sh recreate auth

# ── 6. Live streaming, if it is on (install-live.sh): bring its files up to date ─────────────
if [ -f docker-compose.live.yml ] && [ -f .env.live ]; then
  cp "$HERE/live/mediamtx.yml" live/
  cp "$HERE/live/relay/Dockerfile" "$HERE/live/relay/relay.mjs" "$HERE/live/relay/s3.mjs" live/relay/
  cp "$HERE/docker-compose.live.yml" .
  # The server's address on the church network, for the in-building feed.
  [ -f .env.mediamtx ] || printf 'MTX_WEBRTCADDITIONALHOSTS=%s\n' "$(hostname -I | awk '{print $1}')" > .env.mediamtx
  docker compose up -d --build mediamtx live-relay
fi

echo
echo "Done. App server installed into $PROJECT."
echo "Publishable key for the app (EXPO_PUBLIC_SUPABASE_ANON_KEY): $(envget .env SUPABASE_PUBLISHABLE_KEY)"
echo "Server address for the app (EXPO_PUBLIC_SUPABASE_URL):        $(envget .env SUPABASE_PUBLIC_URL)"
[ -n "$(envget .env.functions YOUVERSION_APP_KEY)" ] || echo "The NASB 1995 is off: run  bash $HERE/set-secret.sh $PROJECT YOUVERSION_APP_KEY"
[ -n "$(envget .env.functions ESV_API_KEY)" ] || echo "The ESV is off: run  bash $HERE/set-secret.sh $PROJECT ESV_API_KEY"
[ -n "$(envget .env.functions STRIPE_RESTRICTED_KEY)" ] || echo "Finances: online gifts aren't connected (docs/FINANCES.md): run  bash $HERE/set-secret.sh $PROJECT STRIPE_RESTRICTED_KEY"
[ -n "$(envget .env.functions PLAID_SECRET)" ] || echo "Finances: the bank and cards aren't linked by themselves (docs/FINANCES.md): set PLAID_CLIENT_ID and PLAID_SECRET the same way"
[ -n "$(envget .env.functions ANTHROPIC_API_KEY)" ] || echo "Claude (Sermon Workshop) is off: put an API key in ANTHROPIC_API_KEY in $PROJECT/.env.functions, then run this again."

