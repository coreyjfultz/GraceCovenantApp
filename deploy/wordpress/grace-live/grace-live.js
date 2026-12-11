/*
 * Grace Live: plays the church's own live stream (docs/LIVE_STREAMING.md) in a web page.
 *
 *   <div class="grace-live" data-src="https://live.example.org/church/index.m3u8"></div>
 *   <script src="hls.light.min.js"></script>
 *   <script src="grace-live.js"></script>
 *
 * data-src       the stream's HLS address
 * data-api       the church app's server (optional): with data-key, asks it whether the church is
 * data-key       live, the title, and where to play from, so the admin screen in the app decides
 * data-fallback  a page to show while not live, e.g. the Twitch or YouTube player (optional)
 * data-offline   the words shown while not live, when there's no fallback
 * data-title     the title (the app's title is used when data-api is given)
 * data-every     how often to check, in seconds (default 30)
 *
 * No other files and no outside services: hls.js is bundled beside this file.
 */
(function () {
  'use strict';

  var CSS =
    '.gl-wrap{max-width:100%;font-family:inherit}' +
    '.gl-box{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius:12px;overflow:hidden}' +
    '.gl-box video,.gl-box iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#000}' +
    '.gl-off{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;color:#fff;background:linear-gradient(135deg,#1d2a3a,#0e151e)}' +
    '.gl-off strong{font-size:1.25em;margin-bottom:.4em}' +
    '.gl-off span{opacity:.8;max-width:34em;line-height:1.5}' +
    '.gl-sound{position:absolute;top:12px;left:12px;padding:8px 14px;border-radius:999px;border:0;cursor:pointer;background:rgba(0,0,0,.7);color:#fff;font:600 15px system-ui,sans-serif}' +
    '.gl-bar{display:flex;align-items:center;gap:10px;margin-top:10px;min-height:1.6em}' +
    '.gl-badge{background:#c62828;color:#fff;font:700 12px/1 system-ui,sans-serif;letter-spacing:.08em;padding:4px 7px;border-radius:4px}' +
    '.gl-title{font-weight:600}';

  function css() {
    if (document.getElementById('grace-live-css')) return;
    var s = document.createElement('style');
    s.id = 'grace-live-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function setup(root) {
    if (root.__graceLive) return;
    root.__graceLive = true;
    var d = root.dataset;
    var o = {
      src: d.src || '',
      api: (d.api || '').replace(/\/+$/, ''),
      key: d.key || '',
      fallback: d.fallback || '',
      offline: d.offline || 'We\u2019re not live right now.',
      title: d.title || '',
      every: Math.max(10, Number(d.every) || 30) * 1000,
    };

    root.innerHTML = '';
    root.classList.add('gl-wrap');
    var box = el('div', 'gl-box');
    var bar = el('div', 'gl-bar');
    root.appendChild(box);
    root.appendChild(bar);

    var playing = null; // the address being played
    var hls = null;
    var video = null;
    var misses = 0;
    var shown = ''; // 'live' | 'off'

    function showBar(live, title) {
      bar.innerHTML = '';
      if (live) bar.appendChild(el('span', 'gl-badge', 'LIVE'));
      if (title) bar.appendChild(el('span', 'gl-title', title));
    }

    function stop() {
      if (hls) hls.destroy();
      hls = null;
      if (video) {
        video.removeAttribute('src');
        try { video.load(); } catch (_e) { /* already gone */ }
      }
      video = null;
      playing = null;
    }

    function offline(title) {
      if (shown === 'off') return;
      shown = 'off';
      stop();
      box.innerHTML = '';
      if (o.fallback) {
        var f = el('iframe');
        f.src = o.fallback;
        f.allowFullscreen = true;
        f.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture');
        f.title = title || 'Live stream';
        box.appendChild(f);
        bar.innerHTML = '';
      } else {
        var off = el('div', 'gl-off');
        off.appendChild(el('strong', '', title || 'Live stream'));
        off.appendChild(el('span', '', o.offline));
        box.appendChild(off);
        showBar(false, '');
      }
    }

    function live(url, title) {
      showBar(true, title);
      if (shown === 'live' && playing === url) return;
      shown = 'live';
      stop();
      box.innerHTML = '';
      video = el('video');
      video.controls = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      box.appendChild(video);
      var v = video;
      var sound = el('button', 'gl-sound', '\uD83D\uDD07 Tap for sound');
      sound.type = 'button';
      sound.style.display = 'none';
      sound.onclick = function () {
        v.muted = false;
        v.play().catch(function () {});
      };
      v.addEventListener('volumechange', function () {
        sound.style.display = v.muted ? '' : 'none';
      });
      box.appendChild(sound);
      // Browsers may refuse to start with sound until the page is tapped: start silent instead.
      var start = function () {
        v.play().catch(function () {
          v.muted = true;
          v.play().catch(function () {});
        });
      };
      playing = url;
      // hls.js first: some browsers claim to play HLS themselves and then can't.
      if (window.Hls && window.Hls.isSupported()) {
        var Hls = window.Hls;
        hls = new Hls({ liveSyncDurationCount: 3 });
        var h = hls;
        h.loadSource(url);
        h.attachMedia(v);
        h.on(Hls.Events.MANIFEST_PARSED, start);
        h.on(Hls.Events.ERROR, function (_e, data) {
          if (!data.fatal || hls !== h) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) h.recoverMediaError();
          else setTimeout(function () { if (hls === h) h.loadSource(url); }, 3000);
        });
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = url;
        start();
      } else {
        var a = el('a', 'gl-off', 'Open the live stream');
        a.href = url;
        box.appendChild(a);
      }
    }

    // Is the church live? Asks the app's server if given, else looks for the stream itself.
    function status() {
      if (o.api && o.key) {
        // A publishable key (sb_...) goes only in the apikey header; an older anon key also as a token.
        var headers = { apikey: o.key, 'Content-Type': 'application/json' };
        if (o.key.indexOf('sb_') !== 0) headers.Authorization = 'Bearer ' + o.key;
        return fetch(o.api + '/rest/v1/rpc/live_now', {
          method: 'POST',
          headers: headers,
          body: '{}',
          cache: 'no-store',
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            var n = Array.isArray(j) ? j[0] : j;
            var url = (n && n.playback_url) || o.src;
            return { live: !!(n && n.is_live && url), url: url, title: (n && n.title) || o.title };
          });
      }
      if (!o.src) return Promise.resolve({ live: false, url: '', title: o.title });
      return fetch(o.src, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) { return { live: t.indexOf('#EXTM3U') === 0, url: o.src, title: o.title }; });
    }

    function check() {
      status()
        .then(function (s) {
          if (s.live) {
            misses = 0;
            live(s.url, s.title);
          } else if (++misses >= 2 || shown !== 'live') {
            // Wait for a second miss before taking a playing stream down: a blip isn't the end.
            offline(s.title);
          }
        })
        .catch(function () {
          if (shown !== 'live') offline(o.title);
        });
    }

    offline(o.title);
    check();
    setInterval(check, o.every);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) check();
    });
  }

  function all() {
    css();
    var list = document.querySelectorAll('.grace-live');
    for (var i = 0; i < list.length; i++) setup(list[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all);
  else all();
  window.GraceLive = { setup: setup };
})();
