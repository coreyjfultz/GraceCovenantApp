=== Grace Live ===
Requires at least: 5.8
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPL-2.0-or-later

Plays the church's own live stream on the website.

== Description ==

The church streams from OBS to its own server, which sends the stream on to YouTube, Facebook
and the rest at once and plays it on the website and in the app (see docs/LIVE_STREAMING.md in
the app's repository). This plugin is the website's player.

Put [grace_live] where the player should go: a page, a post, or an Elementor Shortcode widget.
Set it up under Settings → Grace Live.

While the church is live on its own server, the player shows it with a LIVE badge. The rest of
the time it shows another player you choose (for example the Twitch player already on the
site) or a short note. So it can replace that player without anything changing until the
church first goes live from its own server.

It checks every 30 seconds, using no outside services: hls.js is bundled with the plugin.

== Changelog ==

= 1.0.0 =
* First version.

== Third-party code ==

hls.light.min.js is hls.js (https://github.com/video-dev/hls.js), Copyright (c) 2017
Dailymotion, licensed under the Apache License 2.0 (LICENSE-hls.js.txt).
