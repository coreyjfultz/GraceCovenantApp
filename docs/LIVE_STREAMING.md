# Live streaming: OBS to every platform at once, from the church's own server

OBS sends **one** stream to the church server. The server passes it on to YouTube, Facebook,
Twitch, Vimeo or any other platform at the same time, puts it on Cloudflare R2 for the app and
the church website, and plays it with almost no delay to screens inside the building. It does
the job of a paid multistreaming service (Restream, a streaming add-on to a church app) without
a monthly fee.

```
                                ┌─► YouTube
                                ├─► Facebook          (each one switched on or off in the app)
OBS ──(RTMP or SRT)──► church ──┼─► Twitch, Vimeo, …
                       server   ├─► Cloudflare R2 ──► the app and the website (Watch live, [grace_live])
                                └─► in the building: phones and TVs on the church Wi-Fi, under a second behind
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

The server copies the video to the platforms and to R2 without re-encoding it, so even a modest
server copes. Only the in-building feed is re-encoded (about a third of one processor core). What
it does use is **upload bandwidth** (below).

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
| `mediamtx` | `church-live` | Takes OBS's stream (RTMP on port 1935, SRT on 8890/UDP) and plays the in-building feed (port 8889, and 8189 for the video). |
| `live-relay` | `church-live-relay` | Checks the stream key, sends the stream to each platform switched on and to R2, makes the in-building feed, and tells the app whether the church is live. |

It writes `/opt/supabase-project/.env.live` with the server's service key, so the relay can
update the app's database, and asks for the R2 bucket's keys (§4; you can skip that and run it
again later). That file is private to the server: never copy it anywhere else. After that,
`install-app.sh` keeps both services up to date on every app update.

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

## 4. Watching in the app and on the website (Cloudflare R2)

The app and the website play the stream from a **Cloudflare R2** bucket: while the church is
live, the server uploads the stream there in 2-second pieces, and everyone watching plays it
from Cloudflare. The church's internet carries **one** copy however many people watch, and it is
within Cloudflare's terms (its plans don't allow serving video through the tunnel). For a
church's audience it costs nothing: R2 gives 10 million reads a month free (50 people watching a
90-minute service is roughly 300,000), sending the video out is free, and the server deletes the
pieces after each service, so there's nothing stored.

**Set it up once** (about 15 minutes), in the Cloudflare dashboard, on the account that has
`gracecovenant-church.com`:

1. **R2 Object Storage**. The first time, Cloudflare asks to turn R2 on and for a card; the free
   allowance covers the church's use.
2. **Create bucket**: name `grace-live`, location Automatic.
3. In the bucket, **Settings → Custom Domains → Add**: `live.gracecovenant-church.com`. Cloudflare
   adds the DNS record itself.
4. Same page, **CORS Policy → Add CORS policy**, and paste:

   ```json
   [{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600 }]
   ```

   (The website and the web app play from another address, so the browser needs this.)
5. Back on **R2 Object Storage**, **Manage API tokens → Create API token**: permission **Object
   Read & Write**, **Apply to specific buckets only: `grace-live`**. Create it, and keep the page
   open: it shows the **Access Key ID** and **Secret Access Key** once. The **Account ID** is on
   the R2 overview page.
6. On the server:

   ```bash
   bash /opt/GraceCovenantApp/deploy/selfhost/install-live.sh /opt/supabase-project
   ```

   Answer **y** and paste the account ID, bucket name, the two keys (the secret isn't shown as
   you paste it) and `https://live.gracecovenant-church.com`. It saves them in `.env.live`, restarts
   the relay, prints `R2: ready` if the bucket answers, and fills in the playback address in the
   app. Don't put the keys anywhere else: not in chat, email or the repository. (To change them
   later, edit the `R2_…` lines in `/opt/supabase-project/.env.live` and run
   `docker compose up -d live-relay` there.)

The playback address in **More → Live streaming → Watching in the app and on the website** is
then `https://live.gracecovenant-church.com/church/index.m3u8`.

Watching stays hidden from members, guests and the website until **Show it to everyone** is
switched on in the same section; until then only admins and the livestream team see **Watch
live**, so it can be tried out first. The platforms get the stream either way.

The stream plays about 6–10 seconds behind the room. Nobody watching from home can tell; for
screens inside the building, use the in-building feed (§5).

### Bandwidth

Everything leaves through the church's internet connection:

- **Each platform** takes one copy: three platforms at 6 Mbps is 18 Mbps of upload.
- **R2** takes one more copy, however many people watch in the app and on the website.
- **The in-building feed** stays on the church network and uses none.

So at 6 Mbps from OBS with YouTube, Facebook and R2: about 18 Mbps of upload, plus 6 Mbps from OBS
to the server if OBS streams from outside the building. Check the church's upload speed (a speed
test from the building) before relying on it; at 720p and 3.5 Mbps it's about 11 Mbps.

### Other ways to play it in the app

The playback address can point anywhere that serves HLS, so this can change later without an app
update:

| Way | Cost | Church upload used | Notes |
|---|---|---|---|
| **Cloudflare R2** (built in, above) | Free for a church's use: 10 million reads a month free, then $0.36 per million; no charge for the video sent out | One copy, however many watch | Within Cloudflare's terms. Needs a card on file, even on the free allowance. |
| **Cloudflare Stream** | About $1 per 1,000 minutes watched (50 people × 90 minutes = $4.50 a service), plus $5 per 1,000 minutes kept | One copy | Cloudflare does the work; add it as an RTMP platform and use its playback address. |
| **YouTube in the app** | Free | None (YouTube already gets it) | YouTube's player, which may show its ads. Not built in. |
| **The tunnel** (`live.` lines in the cloudflared example) | Free | One copy per viewer | Against Cloudflare's terms for video; for a quick test only. |

## 5. In the building: the near-instant feed

The app and website run several seconds behind, which is fine at home but odd in the building:
a TV in the foyer or nursery, or a phone in the overflow room, would lag behind the sound coming
through the wall. The server also plays the stream **less than a second behind** to anything on
the church's own network, in the browser, at:

```
http://192.168.1.50:8889/room          (the server's address on the church network)
```

`install-live.sh` fills that address in, and while the church is live, **Watch live** in the app
shows **In the church building? → Open the in-building feed**. Admins can change it under
**Watching in the app and on the website → In-building feed** (empty: not offered).

- **For a TV or overflow room**, open the address in the TV's browser, or a laptop or
  streaming stick plugged into it, and bookmark it. If it starts silent, tap or click the video
  for sound. It keeps waiting while the church isn't live and starts by itself.
- **It only works on the network the server is on.** Phones on a **guest Wi-Fi** usually can't
  reach it: guest networks (on eero too) keep guests away from the church's own devices. Use the
  main Wi-Fi for the screens that need it.
- **Give the server a fixed address** on the router (on eero: Settings → Network settings →
  Reservations & port forwarding → the server → Reserve IP). Otherwise its address can change
  after a power cut, and the bookmark with it. If it does change, run `install-live.sh` again and
  update the address in the app.
- **Never forward ports 8889 or 8189 on the router.** The feed is for inside the building; from
  outside, people watch in the app.
- If the Ubuntu firewall is on: `sudo ufw allow 8889/tcp && sudo ufw allow 8189`.

It is about a 720p picture at 2.5 Mbps on the local network. Browsers can't play OBS's stream this
fast as it is (its AAC sound and B-frames aren't allowed in WebRTC), so the relay re-encodes this
one copy, using about a third of one processor core for a 1080p stream. To turn it off, add
`ROOM_FEED=off` to `/opt/supabase-project/.env.live` and run `docker compose up -d live-relay`
there. (`ROOM_FEED=copy` skips re-encoding the picture if OBS is set to no B-frames: in OBS's
x264 options `bframes=0`, or Max B-frames 0 for a hardware encoder.)

## 6. The website plugin (Grace Live)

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
| The app or website shows "Not live" while OBS is streaming | The playback address in the app (open it in a browser while live: it should download a short text file), and the "App & website (R2)" line in the app's status. |
| "App & website (R2)" says "Upload failed" | The R2 keys in `.env.live`: the token needs Object Read & Write on that bucket. `docker compose logs --tail 50 live-relay` shows R2's answer. |
| The stream plays in the app but not on the website | The bucket's CORS policy (§4 step 4). |
| The in-building feed doesn't open | The phone or TV is on the same network as the server (not guest Wi-Fi), and the address matches the server's current address. |

To restart the streaming services: `cd /opt/supabase-project && docker compose restart mediamtx live-relay`.

## How it works (for whoever maintains it)

- `supabase/migrations/20261217000000_live_streaming.sql`: `live_settings` (title, OBS address,
  playback address, stream key), `live_destinations` (the platforms) and `live_status` (what the
  relay reports), all admin-only; the relay alone writes the status. `live_now()` tells anyone
  whether the church is live (it counts as live only if the relay reported in the last two
  minutes), with the title and playback address, and never the keys.
  `20261219000000_live_room.sql` adds the in-building address (`room_url`), shown under the
  same rule as the playback address.
- `deploy/selfhost/live/mediamtx.yml`: [MediaMTX](https://github.com/bluenviron/mediamtx)
  takes the stream at the path `church` and asks the relay (`/auth`) whether to accept it.
  Watching needs no key. The path `room` is the in-building feed (WebRTC on 8889; RTSP on 8554
  only inside the server, for the relay to publish it).
- `deploy/selfhost/live/relay/relay.mjs` (Node, no packages; runs with ffmpeg): checks the
  stream key, watches MediaMTX's API for the stream starting and stopping, runs one
  `ffmpeg -c copy` per platform switched on, restarts them with back-off when they fail,
  re-reads the platforms every 15 seconds, and reports to `live_status` (the platforms by id,
  plus `r2` and `room`).
  - **R2**: one more ffmpeg writes 2-second HLS pieces into memory (`/tmp/live`); the relay
    uploads each to `church/s/<run>/sNNNNN.ts` (cached for an hour), then its own playlist of the
    last six to `church/index.m3u8` (never cached), deletes pieces half a minute after they leave
    the playlist, ends the playlist when OBS stops and clears everything a minute later (and
    whatever is left when it starts). If that ffmpeg restarts, the playlist marks a break so
    players carry on. `relay/s3.mjs` signs the requests (AWS Signature Version 4, which R2
    speaks), with no packages; it was checked against botocore's signatures.
  - **Room**: ffmpeg re-encodes to H.264 without B-frames (x264 ultrafast, zerolatency, up to
    720p, 2.5 Mbps, keyframe every 2 s) and Opus sound, and publishes it to MediaMTX over RTSP
    with the stream key as its password.
- `docker-compose.live.yml` adds both to the Supabase project; `install-live.sh` installs it
  and writes `.env.mediamtx` (the server's address on the church network, which MediaMTX gives
  phones for the WebRTC video).
- App: `src/app/admin/live.tsx` (admins), `src/app/live/index.tsx` (watching),
  `src/lib/live.ts` (is it live), `src/components/live/LivePlayer*.tsx` (expo-video on phones,
  hls.js in browsers and the Windows app).
- Website: `deploy/wordpress/grace-live/`.
