# Live streaming: OBS to every platform at once, from the church's own server

OBS sends **one** stream to the church server. The server passes it on to YouTube, Facebook,
Twitch, Vimeo or any other platform at the same time, and plays it in the app and on the
church website. It does the job of a paid multistreaming service (Restream, a streaming add-on
to a church app) without a monthly fee.

```
                                ┌─► YouTube
OBS ──(RTMP or SRT)──► church ──┼─► Facebook          (each one switched on or off in the app)
                       server   ├─► Twitch, Vimeo, …
                                └─► the app and the website (Watch live, the [grace_live] player)
```

- **Admins**, and members given a role that allows **Live streaming** (docs/ROLES.md), run it
  from the app: **More → Live streaming**. It shows whether the church is live and how each
  platform is doing, what to type into OBS, the platforms to send to, and the title and address
  the app and website play from.
- **Everyone else** sees nothing of it until the livestream team turns on **Show it to everyone**.
  Then members and guests see a red **LIVE NOW** card on Home while the church is live, and
  **More → Watch live**; the app checks every minute and when it is opened.
- **The website** gets a WordPress plugin, **Grace Live**: put `[grace_live]` where the player
  goes. While the church isn't live, it can keep showing the player that's there now (Twitch),
  so it can replace it without anything changing until the first live service.

The server doesn't re-encode the video; it copies it, so even a modest server copes. What it
does use is **upload bandwidth** (below).

## 1. Turn it on (on the server)

After an app update that includes it:

```bash
cd /opt/GraceCovenantApp
sudo git pull
bash deploy/selfhost/install-app.sh /opt/supabase-project    # adds the live-streaming tables
bash deploy/selfhost/install-live.sh /opt/supabase-project   # starts the streaming services
```

`install-live.sh` only needs running once. It adds two services to the Supabase project:

| Service | Container | What it does |
|---|---|---|
| `mediamtx` | `church-live` | Takes OBS's stream (RTMP on port 1935, SRT on 8890/UDP) and serves it for watching (HLS on port 8888). |
| `live-relay` | `church-live-relay` | Checks the stream key, sends the stream to each platform switched on, and tells the app whether the church is live. |

It writes `/opt/supabase-project/.env.live` with the server's service key, so the relay can
update the app's database. That file is private to the server: never copy it anywhere else.
After that, `install-app.sh` keeps both services up to date on every app update.

They start with Supabase after a reboot, like everything else on the server.

## 2. OBS

In the app, open **More → Live streaming** and copy the server and stream key. In OBS:
**Settings → Stream → Service: Custom…**

- **Server:** `rtmp://192.168.1.50:1935` (the church server's address; the app shows it)
- **Stream key:** `church?key=…` (the app shows it; it's masked until you tap the eye)

**Settings → Output** (Output Mode: Advanced), suggested:

| | 1080p | 720p (easier on the internet connection) |
|---|---|---|
| Video bitrate | 6000 Kbps | 3500 Kbps |
| Keyframe interval | **2 s** | **2 s** |
| Rate control | CBR | CBR |
| Audio | AAC, 160 Kbps | AAC, 160 Kbps |

The 2-second keyframe interval matters: YouTube and Facebook ask for it, and the app and
website start playing sooner with it.

**SRT instead of RTMP** copes better with a weak or Wi-Fi connection between OBS and the
server. The app shows the SRT address; paste it as the Server and leave the key empty.

**Anyone with the stream key can broadcast as the church.** If it gets out, tap **Make a new
key** and paste the new one into OBS.

### Where OBS is

- **On the church network** (the usual case): nothing more to do.
- **Somewhere else** (a remote location): on the church router, forward TCP port **1935** (and
  UDP **8890** for SRT) to the server, and in OBS use the church's public address instead of
  `192.168.1.50`. The server is a VirtualBox machine on a bridged network, so the router reaches
  it directly. If the Ubuntu firewall is on (`sudo ufw status`), allow the ports:
  `sudo ufw allow 1935/tcp && sudo ufw allow 8890/udp`.

## 3. The platforms

**More → Live streaming → Also send it to → Add.** Pick the platform; the server address is
filled in for YouTube, Facebook, Twitch and Vimeo. Paste the platform's **stream key**:

| Platform | Where the stream key is |
|---|---|
| YouTube | YouTube Studio → Go live → Stream. Choose a **reusable** stream key so it doesn't change every week. |
| Facebook | Live Producer → Streaming software. Turn on **Use a persistent stream key**. |
| Twitch | Creator Dashboard → Settings → Stream → Primary stream key |
| Vimeo | The live event → Connect with RTMP |
| X, Kick, others | Their studio pages give an RTMP server address and a key: choose **Other** and paste both. |

Switch each one on or off with its switch; while live, the change takes effect within about 15
seconds. Start streaming in OBS and every platform switched on starts too; stop in OBS and they
all stop.

The status at the top of the screen shows each one: **Sending**, **Connecting…**, or **Trying
again…**. The server keeps trying every few seconds to a minute. "Trying again" usually means a
wrong stream key, or a platform that wants the live event created first.

Platform stream keys are only visible to admins and the livestream team, and the server never
writes them to its logs.

## 4. Watching in the app and on the website

The app and website play the stream from the server through the internet, so it needs a public
web address. With the Cloudflare Tunnel already used for `app.` (docs/SELF_HOSTING.md §6):

```bash
cloudflared tunnel route dns church-app live.gracecovenant-church.com
sudo nano /etc/cloudflared/config.yml     # un-comment the live.example.org lines; use live.gracecovenant-church.com
sudo systemctl restart cloudflared
```

Only the stream itself goes out (`/church/…`); the streaming server's other addresses stay
inside. Then in **More → Live streaming → Watching in the app and on the website**, set the
playback address to `https://live.gracecovenant-church.com/church/index.m3u8` and save.

Watching stays hidden from members, guests and the website until **Show it to everyone** is
switched on in the same section; until then only admins and the livestream team see **Watch
live**, so it can be tried out first. The platforms get the stream either way.

The stream plays about 6–10 seconds behind the room.

### Bandwidth, and the limits of serving video yourself

Everything leaves through the church's internet connection:

- **Each platform** takes one copy: three platforms at 6 Mbps is 18 Mbps of upload.
- **Each person watching in the app or on the website** takes one more copy: 20 people at
  3.5 Mbps is 70 Mbps.

So check the church's upload speed (a speed test from the building) before relying on it. YouTube
and Facebook carry any size of audience at no cost to the church's connection; the church's own
player suits a small number of people watching at once.

**Cloudflare's terms.** Cloudflare's plans other than Enterprise don't allow serving video
through its network (the tunnel included) unless the video is hosted on one of its own services
(Stream, R2). A small church stream through the tunnel is unlikely to be noticed, but it is against
the terms, and Cloudflare could limit it. The playback address can point anywhere, so it can
change without updating the app:

| Way | Cost | Church upload used | Notes |
|---|---|---|---|
| **Cloudflare R2** (not built yet): the server copies the stream's short video pieces to an R2 bucket, and viewers play them from there | Free for a church's use: 10 million reads a month free, then $0.36 per million; no charge for the video sent out | One copy, however many watch | Within Cloudflare's terms. Needs a Cloudflare R2 bucket (a card on file, even on the free tier). |
| **Cloudflare Stream** | About $1 per 1,000 minutes watched (50 people × 90 minutes = $4.50 a service), plus $5 per 1,000 minutes kept (it records every stream) | One copy | Within the terms; Cloudflare does the work. |
| **YouTube in the app**: play the church's YouTube live inside the app | Free | None (YouTube already gets it) | Any audience size. YouTube's player, which may show its ads. |
| **The church's own address without Cloudflare**: a DNS-only record, the router forwarding port 443, a certificate on the server | Free | One copy per viewer | Shows the church's internet address; the router must allow it. |

## 5. The website plugin (Grace Live)

Make the plugin file:

```bash
npm ci                                      # once
bash deploy/wordpress/build-grace-live.sh   # → dist/grace-live.zip
```

In WordPress: **Plugins → Add New → Upload Plugin**, choose `grace-live.zip`, **Activate**. Then
**Settings → Grace Live**:

- **Stream address:** `https://live.gracecovenant-church.com/church/index.m3u8`
- **App server** and **public key** (optional but better): `https://app.gracecovenant-church.com`
  and the app's publishable key (the one in `.env.production`; never the service key). Then the
  website asks the app whether the church is live, and uses the title and playback address set
  in the app.
- **While not live, show:** the player to show the rest of the time, e.g. the Twitch player
  already on the site: `https://player.twitch.tv/?channel=gracecovenantchurch&parent=gracecovenant-church.com`.
  Leave it empty to show a short note instead.

Put `[grace_live]` where the player should go: in Elementor, a **Shortcode** widget in place of
the Twitch embed. With the Twitch player as the fallback, the page looks the same as now until
the church first goes live from its own server. Settings can also be given in the shortcode:
`[grace_live fallback="https://…"]`.

The player checks every 30 seconds, plays with a **LIVE** badge and the title, and goes back
to the fallback a minute after the stream ends. Browsers may start it silent until it's tapped;
it shows **Tap for sound** then. It uses no outside services: hls.js comes with the plugin.

**Not WordPress?** The same player works on any page:

```html
<div class="grace-live"
     data-src="https://live.gracecovenant-church.com/church/index.m3u8"
     data-fallback="https://player.twitch.tv/?channel=gracecovenantchurch&parent=gracecovenant-church.com"></div>
<script src="hls.light.min.js"></script>
<script src="grace-live.js"></script>
```

(`data-api`, `data-key`, `data-title`, `data-offline` and `data-every` work as in the settings;
see the top of `deploy/wordpress/grace-live/grace-live.js`.)

## When something's wrong

| What you see | What to check |
|---|---|
| OBS: "Failed to connect to server" | The server address; that the server is on; port 1935 if OBS is outside the church. |
| OBS connects, then disconnects at once | The stream key: copy it again from the app (the whole `church?key=…`). |
| App: "The streaming server hasn't checked in lately" | `cd /opt/supabase-project && docker compose ps live-relay mediamtx`, then `docker compose logs --tail 50 live-relay`. |
| A platform stays on "Trying again…" | Its stream key and server address; some platforms need the live event created first. |
| The app or website shows "Not live" while OBS is streaming | The playback address in the app, and the tunnel's `live.` lines (open the address in a browser: it should download a short text file). |

To restart the streaming services: `cd /opt/supabase-project && docker compose restart mediamtx live-relay`.

## How it works (for whoever maintains it)

- `supabase/migrations/20261217000000_live_streaming.sql`: `live_settings` (title, OBS address,
  playback address, stream key), `live_destinations` (the platforms) and `live_status` (what the
  relay reports), all admin-only; the relay alone writes the status. `live_now()` tells anyone
  whether the church is live (it counts as live only if the relay reported in the last two
  minutes), with the title and playback address, and never the keys.
- `deploy/selfhost/live/mediamtx.yml`: [MediaMTX](https://github.com/bluenviron/mediamtx)
  takes the stream at the path `church` and asks the relay (`/auth`) whether to accept it.
  Watching needs no key.
- `deploy/selfhost/live/relay/relay.mjs` (Node, no packages; runs with ffmpeg): checks the
  stream key, watches MediaMTX's API for the stream starting and stopping, runs one
  `ffmpeg -c copy` per platform switched on, restarts them with back-off when they fail,
  re-reads the platforms every 15 seconds, and reports to `live_status`.
- `docker-compose.live.yml` adds both to the Supabase project; `install-live.sh` installs it.
- App: `src/app/admin/live.tsx` (admins), `src/app/live/index.tsx` (watching),
  `src/lib/live.ts` (is it live), `src/components/live/LivePlayer*.tsx` (expo-video on phones,
  hls.js in browsers and the Windows app).
- Website: `deploy/wordpress/grace-live/`.
