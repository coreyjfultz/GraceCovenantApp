# Hosting the app's server at the church

This guide runs the app's server on a virtual machine (VM) on the church's own computer,
instead of Supabase's hosted service. The app is the same either way; only its server address
and key change.

**What runs on the server:** member accounts and sign-in, the church database (sermons, events,
sign-ups, prayer requests, groups, messages, members' synced notes, pastors' sermon
preparations), live chat, sermon-audio files, and the small server functions (daily verse,
push notifications, NASB, and Claude for the Sermon Workshop). It is
[Supabase](https://supabase.com), which is open source, run in Docker.

**What doesn't:** the Bible, library, commentaries, devotionals and hymnal are built into the
app on each phone. If the server is down, members can still read everything; only chat,
prayer requests, sign-ups and syncing pause.

```
 Members' phones ──HTTPS──▶ app.<your-domain> ──▶ Cloudflare ══ tunnel ══▶ church VM :8000
                                                                           (Supabase in Docker)
 Admins at church ──────────────────────────────────────────────────────▶ http://<VM-IP>:8000
                                                                           (dashboard, LAN only)
```

Plan on an afternoon for the first install. You will need:

- [ ] The church computer, with hardware virtualization turned on in its BIOS/UEFI.
- [ ] A domain name the church controls (for example the church website's domain).
- [ ] A free [Cloudflare](https://dash.cloudflare.com/sign-up) account.
- [ ] An email-sending service for sign-up and password emails (free tiers of
      [Brevo](https://www.brevo.com), [Resend](https://resend.com) or Amazon SES are plenty).
- [ ] Somewhere off-site for backups (Backblaze B2, Google Drive, OneDrive/SharePoint, …).
- [ ] A UPS (battery backup) for the computer and the router.

The scripts this guide uses are in `deploy/selfhost/`.

> **Testing note.** The scripts in `deploy/selfhost/` were written against Supabase's
> self-hosting files as of December 2026 (release `self-hosted/v0.8.6`) and syntax-checked,
> but not run against a live Supabase server. Go through steps 1–10 once, then do the
> restore drill in step 11 before telling the congregation the app is live.

---

## 1. Create the virtual machine

| Setting | Value |
|---|---|
| Operating system | Ubuntu Server 24.04 LTS ([download](https://ubuntu.com/download/server)) |
| CPU | 4 virtual cores (2 works) |
| Memory | 8 GB, fixed (not dynamic) |
| Disk | 120 GB, on the computer's larger drive. Sermon audio is what grows (≈50–100 MB per sermon). |
| Network | Bridged / external switch, so the VM gets its own address on the church network |

**Windows (Hyper-V, on Windows Pro):**
- **Create it:** Hyper-V Manager → New → Virtual Machine, **Generation 2**.
- **Network:** under Virtual Switch Manager, create an **External** switch first, then connect the VM to it.
- **Secure Boot:** in the VM's Settings → Security, set the template to **Microsoft UEFI Certificate Authority**. Ubuntu won't boot otherwise.
- **Start with the computer:** in Settings → Automatic Start Action, choose **Always start this virtual machine automatically**.
- **Shut down cleanly:** in Settings → Automatic Stop Action, choose **Shut down the guest operating system**.

**Windows (VirtualBox, on Windows Home or Pro):**
- **Create it:** New → name `church-app`, the Ubuntu Server ISO, type Linux / Ubuntu (64-bit).
  Tick **Skip Unattended Installation**, so you install Ubuntu yourself in step 2. Use the
  sizes above; a dynamically allocated VDI disk is fine.
- **Network:** Settings → Network → Adapter 1 → **Bridged Adapter**, on the computer's
  wired network card. (The default, NAT, hides the VM from the church network.)
- **Don't mix it with Hyper-V.** If Hyper-V, WSL 2 or "Virtual Machine Platform" is turned on
  in Windows Features, VirtualBox still runs but more slowly. Turn them off unless something
  else on the computer needs them.
- **Starting it with Windows:** see step 8, "VirtualBox".

**Proxmox or another hypervisor:** use the same sizes, and turn on "start at boot".

**So it comes back after a power cut:**
- **The computer:** in the BIOS/UEFI, set **Restore on AC power loss → Power On**.
- **The VM's address:** in the router, give the VM a **DHCP reservation** so its address never changes, e.g. `192.168.1.50`.
- **Power:** plug the computer and the router into the UPS.

## 2. Install Ubuntu

Install Ubuntu Server with the defaults, choosing **Install OpenSSH server** when asked. Then log in
(at the console, or `ssh you@192.168.1.50` from another computer) and run:

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y unattended-upgrades git rclone      # automatic security updates, git, backup tool
sudo timedatectl set-timezone America/New_York          # your time zone
sudo ufw allow from 192.168.0.0/16 to any port 22       # SSH only from the church network
sudo ufw enable
```

Leave the router's port forwarding alone. Nothing needs to be opened to the internet; Cloudflare's
tunnel (step 6) connects outward.

## 3. Get the app's repository onto the server

```bash
sudo mkdir -p /opt && cd /opt
sudo git clone https://github.com/coreyjfultz/GraceCovenantApp.git
```

The repository is private, so git asks for a username and password. Use your GitHub username
and a [personal access token](https://github.com/settings/tokens) with read access to the
repository as the password.

## 4. Install Supabase

Supabase's install script installs Docker and generates every password and key. Download it,
look it over, then run it:

```bash
cd /opt
sudo curl -fsSL https://supabase.link/setup.sh -o supabase-setup.sh   # /opt belongs to root, hence sudo
less supabase-setup.sh                  # read what it does (space to scroll, q to quit)
sudo sh supabase-setup.sh
```

When it asks for addresses, answer (with your domain in place of `example.org`):

| Prompt | Answer |
|---|---|
| `SUPABASE_PUBLIC_URL` | `https://app.example.org` |
| `API_EXTERNAL_URL` | `https://app.example.org/auth/v1` |
| `SITE_URL` | the church website, e.g. `https://example.org` |
| `PROXY_DOMAIN` | leave the default (not used; Cloudflare does this job) |

Because the script ran with `sudo`, give your own account Docker access and the project
folder (later steps write to it without `sudo`):

```bash
sudo usermod -aG docker $USER
sudo chown -R $USER: /opt/supabase-project
exit                       # then log back in; `groups` should now list docker
```

Then start it:

```bash
cd /opt/supabase-project
sh run.sh start
docker compose ps          # after a minute every service should say "(healthy)"
sh run.sh secrets          # shows the generated keys and the dashboard password
```

Save the output of `sh run.sh secrets` in the church's password manager.

**Email.** Edit `/opt/supabase-project/.env` (`nano .env`) and set the sending service's details:

```ini
SMTP_ADMIN_EMAIL=app@example.org        # the "from" address
SMTP_HOST=smtp-relay.brevo.com          # from your email service
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
SMTP_SENDER_NAME=Grace Covenant Church
ENABLE_EMAIL_AUTOCONFIRM=false
```

then `sh run.sh recreate auth`.

The emails use the church's own wording (`supabase/functions/email-templates`, enabled by
`install-app.sh`). A forgotten password is reset with a 6-digit code typed into the app (Sign in →
**Forgot your password?**). An invitation sent from the dashboard tells the person to do the same
to choose their password. Check the "from" address carefully: Brevo rejects mail from any
address it hasn't verified, and shows the reason in **Transactional → Logs**.

The dashboard (Supabase Studio) is at `http://192.168.1.50:8000` from any computer on the church
network. It asks for the `DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD` from `.env`.
To change that password, edit `DASHBOARD_PASSWORD` in `.env`, then `sudo sh run.sh recreate api-gw`
(the gateway in front of the dashboard; older Supabase versions called it `kong`).

## 5. Install the app's server side

```bash
cd /opt/GraceCovenantApp
sudo git pull
bash deploy/selfhost/install-app.sh /opt/supabase-project
```

This does four things:
1. **Secrets:** creates `/opt/supabase-project/.env.functions`, the server functions' secrets.
   Check `CHURCH_TIMEZONE` in that file.
2. **Server functions:** installs the app's functions (daily verse, notifications, NASB,
   and the Sermon Workshop's Claude helper).
3. **Database:** creates all the app's tables and security rules.
4. **Automatic jobs:** sets up the prayer-request and message notifications, and the daily
   verse at 6:30 AM Eastern. To change the time, edit the `cron.schedule` line in the script.

At the end it prints the **server address** and the **publishable key** the app needs. Run the
same command again after every app update.

**Claude for the Sermon Workshop (optional).** Get an API key from the
[Claude Console](https://console.anthropic.com) (API keys → Create key). Put it in the
secrets file, then run the install again so the functions pick it up:

```bash
sudo nano /opt/supabase-project/.env.functions      # ANTHROPIC_API_KEY=sk-ant-...
bash deploy/selfhost/install-app.sh /opt/supabase-project
```

The same file sets the model (`SERMON_ASSIST_MODEL`) and each pastor's daily limit
(`SERMON_ASSIST_DAILY_LIMIT`, 60 by default). Without a key, the Workshop works and only its
Claude buttons say Claude isn't set up. The server needs to reach `api.anthropic.com` (it can,
unless the church firewall blocks outgoing connections).

**Live streaming (optional).** To stream from OBS through the server to YouTube, Facebook and
the rest at once, to the app and website (through Cloudflare R2) and to screens in the building, run `bash deploy/selfhost/install-live.sh
/opt/supabase-project` once after this step. See `docs/LIVE_STREAMING.md`.

## 6. Give it a secure web address (Cloudflare Tunnel)

Phones only talk to servers over HTTPS. A Cloudflare Tunnel provides HTTPS without opening any
ports on the church router, and without a static IP address.

1. **Move the domain's DNS to Cloudflare.** Add the domain to Cloudflare (free plan) and change
   its nameservers at the registrar as Cloudflare instructs. Cloudflare copies the existing DNS
   records. Before switching, check that the website and email records (A, CNAME, MX, TXT)
   came across, so the church website and email keep working.
2. **Install `cloudflared` on the server.** Use Cloudflare's instructions for Ubuntu at
   https://pkg.cloudflare.com, then run:
   ```bash
   cloudflared tunnel login                          # opens a link; approve it for your domain
   cloudflared tunnel create church-app              # prints the tunnel ID and a credentials file
   cloudflared tunnel route dns church-app app.example.org
   sudo mkdir -p /etc/cloudflared
   sudo cp ~/.cloudflared/<TUNNEL-ID>.json /etc/cloudflared/
   sudo cp /opt/GraceCovenantApp/deploy/selfhost/cloudflared-config.example.yml /etc/cloudflared/config.yml
   sudo nano /etc/cloudflared/config.yml             # put in the tunnel ID, file name and app.example.org
   sudo cloudflared service install                  # runs it at every boot
   ```
3. **Check it** from a phone with Wi-Fi off. Open `https://app.example.org/auth/v1/health`;
   it should show a short message from the server, such as `No API key found in request`, which
   means the server answered. A browser error page means it did not. Open
   `https://app.example.org/`; it should say *Not Found*. That is deliberate: the tunnel only
   passes the app's own requests, and keeps the dashboard off the internet.

**Sermon audio.** Upload sermon files from the dashboard at church (`http://192.168.1.50:8000` →
Storage → sermons), not through the public address: Cloudflare's free plan limits uploads to
100 MB. Members listening is fine. If listening ever grows very large, Cloudflare's terms
discourage serving lots of audio on the free plan; then put sermons on YouTube or a podcast host
and link them instead.

## 7. Backups

The backup script makes two kinds of backup:

- **Nightly, at 2:15 AM, with no downtime:** a database dump, the uploaded sermon files and
  the settings.
- **Weekly, early Monday at 3:30 AM:** a full copy of everything. The server stops for a few
  minutes while it's taken. This is the easiest backup to restore from.

Backups are kept in `/var/backups/church-app` (14 nightly, 8 weekly) and copied off-site.

1. **Set up an encrypted off-site destination** with rclone. The backups contain members'
   accounts, prayer requests, messages and the server's keys, so they must be encrypted.
   ```bash
   sudo rclone config
   ```
   1. Create a remote for your storage, e.g. `b2`, `drive` or `onedrive`. Call it `cloud`.
   2. Create a second remote of type **crypt** named **`offsite`**, pointing at
      `cloud:church-app-backups`.
   3. Give it a strong password and write the password down somewhere safe, away from the
      server. Without that password, the off-site backups can't be read by anyone, including you.
2. **Turn on the schedule:**
   ```bash
   sudo cp /opt/GraceCovenantApp/deploy/selfhost/systemd/church-backup*.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now church-backup.timer church-backup-full.timer
   sudo systemctl start church-backup.service && journalctl -u church-backup -n 20   # first run now
   ```
   The last lines should say *Backup written* and *Copied off-site*.

## 8. Always on: starts by itself after any reboot or power cut

The goal: nobody ever has to log in to the church computer or the VM to start anything. Each
layer starts the next one by itself.

```
power returns → computer turns on (BIOS) → Windows starts → Hyper-V starts the VM
  → Ubuntu starts → Docker → the app server (church-app.service) → Cloudflare tunnel
  → every 5 minutes, a health check restarts anything that stopped
```

**On the church computer (Windows).** With **Hyper-V** (Windows 10/11 Pro), VMs run as a
Windows service, so they start at boot even if nobody signs in. With **VirtualBox**, see
"VirtualBox instead of Hyper-V" after this list.

1. **Turn on after a power cut:** restart the computer, enter the BIOS/UEFI setup (usually F2,
   F10, F12 or Del at the logo) and set **Restore on AC Power Loss** (also called "AC Recovery" or
   "After Power Failure") to **Power On**.
2. **Never sleep:** Settings → System → Power → *Screen and sleep*: set "When plugged in, put my
   device to sleep after" to **Never**. (The screen may still turn off; that's fine.) In
   PowerShell (as administrator): `powercfg /change standby-timeout-ac 0` and
   `powercfg /change hibernate-timeout-ac 0`.
3. **Start the VM with Windows:** Hyper-V Manager → right-click the VM → Settings →
   **Automatic Start Action** → *Always start this virtual machine automatically*, with a startup
   delay of **60 seconds** (lets Windows finish starting first). **Automatic Stop Action** →
   *Shut down the guest operating system*. In PowerShell (administrator), the same:
   ```powershell
   Set-VM -Name "church-app" -AutomaticStartAction Start -AutomaticStartDelay 60 -AutomaticStopAction ShutDown
   ```
4. **Windows updates:** Windows restarts itself for updates; that's fine, because everything
   comes back on its own. To keep restarts out of service times: Settings → Windows Update →
   Advanced options → **Active hours** → e.g. 6 AM–10 PM.
5. **Keep the IP fixed:** the router's DHCP reservation for the VM (step 1) keeps
   `http://<VM-IP>:8000` (the dashboard) at the same address.

**Inside the VM (Ubuntu).** Ubuntu itself starts the server:

```bash
sudo systemctl enable docker                     # Docker at boot (normally already on)
sudo cp /opt/GraceCovenantApp/deploy/selfhost/systemd/church-app*.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now church-app.service church-app-check.timer
sudo systemctl is-enabled cloudflared            # the tunnel (step 6) — should say "enabled"
```

- `church-app.service` starts Supabase at every boot.
- `church-app-check.timer` looks every 5 minutes and restarts any part that has stopped (you
  can see what it did with `journalctl -u church-app-check`).
- Security updates install themselves (`unattended-upgrades`, step 2). If one needs a reboot,
  Ubuntu doesn't reboot on its own unless you turn that on:
  `echo 'Unattended-Upgrade::Automatic-Reboot "true"; Unattended-Upgrade::Automatic-Reboot-Time "03:00";' | sudo tee /etc/apt/apt.conf.d/52church-reboot`

**Test it before going live — the reboot drill:**
1. Unplug the church computer (yes, really) while the app is open on your phone.
2. Plug it back in, and don't touch anything.
3. Within about 5 minutes the app should work again (sign in, open chat).
4. If not: check the BIOS setting (computer didn't turn on), Hyper-V's start action or the
   VirtualBox autostart service (VM didn't start), or `sudo systemctl status church-app
   cloudflared` inside the VM.

**Know when it's down:** a free monitor such as [UptimeRobot](https://uptimerobot.com) can check
the server every 5 minutes and alert you by email or on your phone. Use a **keyword** monitor on
`https://app.example.org/functions/v1/email-templates/confirmation` (the welcome email's wording,
which isn't private), with the church's name as the keyword, alerting when it does **not** exist.

**If the VM freezes (VirtualBox):** `deploy/selfhost/windows/server-watch.ps1` checks the server from
the Windows computer every 2 minutes. When the VM has stopped answering for 10 minutes, it saves a
picture of the VM's screen, VirtualBox's log and Windows' recent events in `C:\VMs\watch`, then
restarts the VM. In PowerShell **as administrator** on the church computer:

```powershell
$f = "$env:TEMP\server-watch.ps1"
Invoke-WebRequest https://raw.githubusercontent.com/coreyjfultz/GraceCovenantApp/main/deploy/selfhost/windows/server-watch.ps1 -OutFile $f -UseBasicParsing
powershell -ExecutionPolicy Bypass -File $f -Install
```

It asks for the password of the Windows account that owns the VM, then shows its first check.
Run it again after changing that password, or with `-Address` if the server's address changes.
`-Remove` takes it off.

- It leaves the VM alone when someone has shut it down, when the internet is out, and when Ubuntu
  still answers on the church network (during the weekly backup, for example).
- It restarts the VM at most 3 times in 24 hours, 30 minutes apart.
- `C:\VMs\watch\log.txt` says what it saw: **FROZEN** means Ubuntu itself had stopped, and **ALIVE**
  means only its network had failed.

**VirtualBox instead of Hyper-V.** Do items 1, 2, 4 and 5 above. Instead of item 3, use
VirtualBox's autostart service, which starts the VM when Windows boots, before anyone signs in:

1. The Windows account that owns the VM must have a password (the service won't install
   for an account without one).
2. In PowerShell **as administrator**:
   ```powershell
   cd "C:\Program Files\Oracle\VirtualBox"
   .\VBoxManage.exe modifyvm "church-app" --autostart-enabled on --autostart-delay 60
   .\VBoxAutostartSvc.exe install --user=$env:USERNAME      # asks for that account's password
   ```
3. Check it with the reboot drill below. If the VM doesn't come back, use the fallback: set
   Windows to sign in to that account automatically, and add a Task Scheduler task "At log
   on" that runs
   `"C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" startvm "church-app" --type headless`.

VirtualBox doesn't always shut the VM down cleanly when Windows restarts for updates. The
database is built to recover from that, and the nightly backups cover the rest. To be
safer, set **Active hours** (item 4) wide, and before planned restarts shut the VM down
first (`sudo poweroff` inside it).

## 9. Connect the app

Put the values `install-app.sh` printed into `.env.production` in the app repository, and
commit it:

```ini
EXPO_PUBLIC_SUPABASE_URL=https://app.example.org
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
```

Both are public by design: the key ships inside every copy of the app, and the security rules
protect the data. Never put the server's `SERVICE_ROLE_KEY` or `JWT_SECRET` there.

Every production build then uses the server: the phone apps, the website (`npm run build:web`)
and the Windows app (`docs/DESKTOP.md`). `npm start` stays in demo mode unless you also put
the values in `.env`.

**Sign up as the pastor straight away.** The first account created becomes the pastor and is
approved automatically. Everyone after that waits for an admin's approval (More → Admin →
Members).

Push notifications go through Expo's service as before; see `SETUP.md` → "Push notifications",
step 1. The server-side parts of that step were done by `install-app.sh`.

## 10. Keeping it running

| When | What |
|---|---|
| Automatically | Ubuntu installs security updates; Docker restarts Supabase after a reboot; backups run nightly and weekly. |
| Monthly | Check that backups are reaching the off-site storage. Update Supabase: `cd /opt/supabase-project && sudo systemctl start church-backup-full && sh update.sh && sh run.sh pull && sh run.sh recreate`, then run `install-app.sh` again. |
| After each app update | `cd /opt/GraceCovenantApp && sudo git pull && bash deploy/selfhost/install-app.sh /opt/supabase-project` |
| Twice a year | The restore drill below. |

Useful commands, run in `/opt/supabase-project`:
- `docker compose ps`: the health of each service.
- `docker compose logs --tail 60 auth`: the last lines of one service's log, here sign-in.
  (`sh run.sh logs auth` follows the log live and never finishes; stop it with Ctrl+C.)
- `sh run.sh restart`: restart everything.
- `df -h`: disk space.

## 11. Restoring (practise this once before going live)

**From a weekly full backup (simplest).** This works on the same server, or on a new VM set up
as in step 2 with Docker installed ([Docker's Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/)):

```bash
cd /opt && sudo tar -xzf church-app-full-YYYY-MM-DD_HHMM.tar.gz       # recreates /opt/supabase-project
cd /opt/supabase-project
docker volume create supabase-project_db-config
docker run --rm -v supabase-project_db-config:/cfg -v "$PWD":/in alpine tar -C /cfg -xzf /in/db-config.tar.gz
sh run.sh start
```

To fetch a backup from off-site first, run `rclone copy offsite:weekly/<file> .`.

**From a nightly backup.** Use this when you need something newer than the last weekly backup:

1. **Install fresh Supabase.** Do steps 4–5 on a fresh install of the same Supabase version,
   but before the first `sh run.sh start`, replace `.env` and `.env.functions` with the copies
   in the backup (`env`, `env.functions`) so the keys match.
2. **Restore the database:**
   ```bash
   docker compose exec -T db pg_restore -U supabase_admin -d postgres --clean --if-exists < database.dump
   ```
   Some "already exists" messages are normal.
3. **Restore the sermon files** by copying the backup's `storage` folder to
   `/opt/supabase-project/volumes/storage`.
4. **Finish:** run `install-app.sh` again, then `sh run.sh restart`.

**The drill:** restore the latest weekly backup onto a spare VM, change the app's `.env` to
point at it, and check that you can sign in and see this week's prayer requests.

## Moving between hosted and self-hosted

The app doesn't care where its server is. To move later in either direction, restore a backup
on the new server (or import a database dump into a hosted Supabase project), then change the
two values in step 9 and publish an app update.
