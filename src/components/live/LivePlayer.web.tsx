import { useEffect, useRef, useState } from 'react';

/**
 * The church's live stream in a browser and the Windows app, through hls.js (loaded only when a
 * stream is opened).
 */
export function LivePlayer({ url }: { url: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    // Browsers may refuse to start a video with sound until the page is tapped: then start it
    // silent, with a button to turn the sound on.
    const start = () =>
      el.play().catch(() => {
        el.muted = true;
        setMuted(true);
        el.play().catch(() => {});
      });
    const onVolume = () => setMuted(el.muted);
    el.addEventListener('volumechange', onVolume);
    let destroy: (() => void) | null = null;
    let cancelled = false;
    // hls.js first: some browsers claim to play HLS themselves and then can't. Safari on an
    // iPhone without the media extensions hls.js needs plays it itself.
    import('hls.js').then(({ default: Hls }) => {
      if (cancelled) return;
      if (!Hls.isSupported()) {
        el.src = url;
        start();
        return;
      }
      const hls = new Hls({ liveSyncDurationCount: 3 });
      hls.loadSource(url);
      hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, start);
      // Keep trying through a short drop in the stream.
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else setTimeout(() => !cancelled && hls.loadSource(url), 3000);
      });
      destroy = () => hls.destroy();
    });
    return () => {
      cancelled = true;
      el.removeEventListener('volumechange', onVolume);
      destroy?.();
      el.removeAttribute('src');
      el.load();
    };
  }, [url]);

  return (
    <div style={{ position: 'relative' }}>
      <video
        ref={video}
        controls
        playsInline
        style={{ width: '100%', aspectRatio: '16 / 9', backgroundColor: '#000', borderRadius: 12, display: 'block' }}
      />
      {muted ? (
        <button
          type="button"
          onClick={() => {
            const el = video.current;
            if (!el) return;
            el.muted = false;
            el.play().catch(() => {});
          }}
          style={{
            position: 'absolute', top: 12, left: 12, padding: '8px 14px', borderRadius: 999, border: 0, cursor: 'pointer',
            background: 'rgba(0,0,0,0.7)', color: '#fff', font: '600 15px system-ui, sans-serif',
          }}>
          🔇 Tap for sound
        </button>
      ) : null}
    </div>
  );
}
