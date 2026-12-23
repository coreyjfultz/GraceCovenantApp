#!/usr/bin/env python3
"""
Bring the GCC hymnal (hymnal-source/, exported from the hymnal project) into the app.

    python3 scripts/hymnal/import_gcc.py            # words: writes content/hymnal/hymnal.json
    python3 scripts/hymnal/import_gcc.py --audio    # also makes the accompaniment recordings

The words, details and line timings go into content/hymnal/hymnal.json, which is built into the
app. The accompaniment is too large for that (about 37 hours of music), so each recording is made
from the hymn's MIDI, on organ and again on piano (members choose), and written to
.content-publish/hymnal-audio/. `npm run content:publish`
puts them on the church website next to the library books (app-content/hymnal/), and the app
streams them from there.

A recording plays the last line of the tune as an introduction, then the tune once for every pass
in hymnal-source/timing.json, with a breath between. Each line's start time in the recording goes
into the hymn's `sync`, so the words follow the music.

Recording names carry a hash of what they're made from (the MIDI, its timing and RENDER below), so
a changed tune gets a new name, phones fetch it afresh, and unchanged ones aren't uploaded again.

Needs, for --audio: fluidsynth, a General MIDI SoundFont (fluid-soundfont-gm), ffmpeg, and the
Python package mido.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import wave
from concurrent.futures import ProcessPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'hymnal-source')
OUT_JSON = os.path.join(ROOT, 'content', 'hymnal', 'hymnal.json')
OUT_AUDIO = os.path.join(ROOT, '.content-publish', 'hymnal-audio')
SOUNDFONT = os.environ.get('SOUNDFONT', '/usr/share/sounds/sf2/FluidR3_GM.sf2')

# Change any of these and every recording is made again under a new name.
RENDER = {
    'version': 1,
    'program': 19,  # General MIDI "Church Organ"
    'gain': 0.5,
    'bitrate': '48k',
    'rate': 44100,
}
SR = RENDER['rate']
# The other accompaniments members can choose, each a General MIDI program. The organ's recordings
# keep their names (RENDER above); each of these adds its own name to the file ("H12.….piano.m4a").
VOICES = {
    'piano': {'program': 0, 'version': 1},  # "Acoustic Grand Piano"
}


def render_for(voice):
    return RENDER if voice == 'organ' else {**RENDER, **VOICES[voice]}


def load():
    hymns = json.load(open(os.path.join(SRC, 'hymnal.json'), encoding='utf-8'))
    timing = json.load(open(os.path.join(SRC, 'timing.json'), encoding='utf-8'))
    for t in timing.values():
        for p in t['passes']:
            # The export ends a few passes just as their last line begins (#138, #218, #401): play
            # those to the end of the tune, so the line has its music.
            if p['lines'] and p['end_seconds'] <= max(l['seconds'] for l in p['lines']):
                p['end_seconds'] = t['pass_length_seconds']
    return hymns, timing


# ───────────────────────────── timing ─────────────────────────────

def gap_seconds(t):
    """A breath between the introduction and each stanza: one beat, within reason."""
    return min(1.2, max(0.6, 60.0 / t['tempo']['beats_per_minute']))


def intro_span(t):
    """The introduction: the tune's last line (or last two, if one is very short), in seconds."""
    p = t['passes'][0]
    starts = sorted({l['seconds'] for l in p['lines']})
    end = p['end_seconds']
    start = starts[-1]
    if end - start < 4 and len(starts) > 1:
        start = starts[-2]
    return start, end


def plan(t):
    """Where each part of the recording comes from, and when each sung line starts in it."""
    gap = gap_seconds(t)
    a, b = intro_span(t)
    segments = [(a, b)]
    at = (b - a) + gap
    intro = round(at, 2)
    sung = []  # (stanza index, line index, seconds into the recording)
    for p in t['passes']:
        for l in p['lines']:
            if not l['repeat']:
                sung.append((l['stanza'], l['line'], round(at + l['seconds'], 2)))
        segments.append((0.0, p['end_seconds']))
        at += p['end_seconds'] + gap
    return segments, gap, intro, sung


def order_and_sync(stanzas, t):
    """The stanzas in sung order (as indexes) and the start of every line, matching that order."""
    _, _, intro, sung = plan(t)
    blocks = []  # [stanza, [line indexes], [times]]
    for s, l, at in sung:
        if blocks and blocks[-1][0] == s and l > blocks[-1][1][-1]:
            blocks[-1][1].append(l)
            blocks[-1][2].append(at)
        else:
            blocks.append([s, [l], [at]])
    for s, lines, _ in blocks:
        if lines != list(range(len(stanzas[s]['lines']))):
            return None, None  # a stanza isn't sung whole and in order: words only, no follow-along
    return [b[0] for b in blocks], {'intro': intro, 'lines': [at for b in blocks for at in b[2]]}


def audio_name(h, t, voice='organ'):
    midi = open(os.path.join(SRC, t['midi']), 'rb').read()
    key = hashlib.sha1(midi + json.dumps([t, render_for(voice)], sort_keys=True).encode()).hexdigest()[:10]
    return f"hymnal/{h['id']}.{key}.m4a" if voice == 'organ' else f"hymnal/{h['id']}.{key}.{voice}.m4a"


# ───────────────────────────── words ─────────────────────────────

def convert(h, timing):
    psalm = h['kind'] == 'psalm'
    stanzas_src = h.get('sung_stanzas') if h.get('sung_in_halves') else h['stanzas']
    stanzas = []
    for s in stanzas_src:
        st = {'label': s['label'], 'lines': s['lines']}
        if s['label'].lower() == 'refrain':
            st['refrain'] = True
        if psalm and any(s.get('verse_numbers') or []):
            st['verses'] = s['verse_numbers']
        if any(s.get('italic') or []):
            st['italic'] = s['italic']
        stanzas.append(st)

    if psalm:
        sub = ' · '.join(x for x in [f"Part {h['part']}" if h.get('part') else None, (h.get('version') or '').capitalize() or None] if x)
        label = f"Psalm {h['number']}"
    else:
        sub = None
        label = str(h['number'])
    out = {
        'id': h['id'],
        'kind': h['kind'],
        'number': h['number'] if not psalm else h['number'],
        'label': label,
        'title': h['title'],
        'subtitle': sub,
        'section': h.get('section'),
        'subsection': h.get('subsection'),
        'author': h.get('words'),
        'composer': h.get('music'),
        'tune': h.get('tune'),
        'meter': h.get('meter'),
        'motto': h.get('scripture') if not psalm else None,
        'scripture': h.get('scripture_ref') or (f"Psalm {h['number']}" if psalm else None),
        'topics': [x for x in [h.get('section'), h.get('subsection')] if x and not psalm],
        'stanzas': stanzas,
    }
    t = timing.get(h['id']) if h.get('midi') else None
    if t:
        order, sync = order_and_sync(stanzas, t)
        out['audio'] = audio_name(h, t)
        # The same tune on other instruments, with the same timing, so `sync` fits them all.
        out['voices'] = {v: audio_name(h, t, v) for v in VOICES}
        if order is not None:
            out['order'] = order
            out['sync'] = sync
        else:
            print(f"  {h['id']}: the timing doesn't sing every stanza whole; it plays without follow-along")
    else:
        out['audioNote'] = {
            'no tune yet': 'No tune has been chosen for these words yet.',
        }.get(h.get('music_status'), 'The music for this hymn is still being prepared.')
    return {k: v for k, v in out.items() if v not in (None, [], '')}


def write_json(hymns, timing):
    # The book prints the hymns in number order (the export lists them in the Music Edition's order),
    # then the Psalter in its own order.
    ordered = sorted((h for h in hymns if h['kind'] == 'hymn'), key=lambda h: h['number']) + [h for h in hymns if h['kind'] == 'psalm']
    entries = [convert(h, timing) for h in ordered]
    book = {
        'title': 'Grace Covenant Church Hymnal',
        'subtitle': 'Hymns of the Christian faith, with the Scottish Metrical Psalter of 1650',
        'hymns': entries,
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(book, f, ensure_ascii=False, separators=(',', ':'))
    n = sum(1 for e in entries if e.get('audio'))
    s = sum(1 for e in entries if e.get('sync'))
    print(f"{len(entries)} entries ({sum(e['kind'] == 'hymn' for e in entries)} hymns, {sum(e['kind'] == 'psalm' for e in entries)} psalms); "
          f"{n} with music, {s} with follow-along → {os.path.relpath(OUT_JSON, ROOT)} ({os.path.getsize(OUT_JSON) // 1024} KB)")
    return entries


# ───────────────────────────── audio ─────────────────────────────

def voiced_midi(src, dst, program):
    import mido
    m = mido.MidiFile(src)
    channels = {msg.channel for tr in m.tracks for msg in tr if hasattr(msg, 'channel')}
    for tr in m.tracks:
        tr[:] = [msg for msg in tr if msg.type != 'program_change']
    first = next((tr for tr in m.tracks if any(not msg.is_meta for msg in tr)), m.tracks[0])
    for ch in sorted(channels):
        first.insert(0, mido.Message('program_change', program=program, channel=ch, time=0))
    m.save(dst)


def read_wav(path):
    import numpy as np
    with wave.open(path) as w:
        n, ch = w.getnframes(), w.getnchannels()
        a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32).reshape(-1, ch)
    return a.mean(axis=1) / 32768.0


def render_one(args):
    h, t, voice = args
    import numpy as np
    name = audio_name(h, t, voice)
    dest = os.path.join(OUT_AUDIO, os.path.basename(name))
    if os.path.exists(dest):
        return name, 'kept'
    with tempfile.TemporaryDirectory() as tmp:
        mid = os.path.join(tmp, 'tune.mid')
        voiced_midi(os.path.join(SRC, t['midi']), mid, render_for(voice)['program'])
        raw = os.path.join(tmp, 'pass.wav')
        subprocess.run(['fluidsynth', '-ni', '-g', str(RENDER['gain']), '-r', str(SR), '-F', raw, SOUNDFONT, mid],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        one = read_wav(raw)
        segments, gap, _, _ = plan(t)
        full_end = t['pass_length_seconds']
        parts = []
        for i, (a, b) in enumerate(segments):
            ia, ib = int(a * SR), int(b * SR)
            if b >= full_end - 0.01:
                # The end of the tune: let the last chord die away into the breath.
                seg = one[ia:ib + int(gap * SR)].copy()
                tail = min(len(seg) - (ib - ia), int(0.35 * SR))
            else:
                # Stopping partway through the tune (a half pass): a quick fade, then the breath.
                seg = one[ia:ib].copy()
                tail = int(0.08 * SR)
            if tail > 0:
                seg[-tail:] *= np.linspace(1, 0, tail)
            if i:
                fade_in = min(int(0.01 * SR), len(seg))
                seg[:fade_in] *= np.linspace(0, 1, fade_in)
            want = (ib - ia) + int(gap * SR)
            if len(seg) < want:
                seg = np.concatenate([seg, np.zeros(want - len(seg), dtype=np.float32)])
            parts.append(seg[:want])
        audio = np.concatenate(parts + [np.zeros(int(0.5 * SR), dtype=np.float32)])
        peak = float(np.abs(audio).max()) or 1.0
        audio = audio * (0.89 / peak)
        pcm = os.path.join(tmp, 'all.wav')
        with wave.open(pcm, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((audio * 32767).astype(np.int16).tobytes())
        part = dest + '.part'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', pcm, '-ac', '1', '-c:a', 'aac', '-b:a', RENDER['bitrate'],
                        '-movflags', '+faststart', '-f', 'mp4', part], check=True)
        os.replace(part, dest)
    return name, 'made'


def make_audio(hymns, timing, only=None):
    os.makedirs(OUT_AUDIO, exist_ok=True)
    jobs = [(h, timing[h['id']], v) for h in hymns if h.get('midi') and h['id'] in timing and (not only or h['id'] in only)
            for v in ['organ', *VOICES]]
    made = 0
    with ProcessPoolExecutor(max_workers=os.cpu_count()) as ex:
        for i, (name, what) in enumerate(ex.map(render_one, jobs), 1):
            made += what == 'made'
            if i % 25 == 0 or i == len(jobs):
                print(f"  {i}/{len(jobs)} recordings ({made} made)", flush=True)
    keep = {os.path.basename(audio_name(h, t, v)) for h, t, v in jobs}
    if not only:
        for f in os.listdir(OUT_AUDIO):
            if f.endswith('.m4a') and f not in keep:
                os.remove(os.path.join(OUT_AUDIO, f))
    total = sum(os.path.getsize(os.path.join(OUT_AUDIO, f)) for f in os.listdir(OUT_AUDIO) if f.endswith('.m4a'))
    print(f"{len(os.listdir(OUT_AUDIO))} recordings, {total / 1e6:.0f} MB in {os.path.relpath(OUT_AUDIO, ROOT)}/")


if __name__ == '__main__':
    hymns, timing = load()
    write_json(hymns, timing)
    if '--audio' in sys.argv:
        only = [a for a in sys.argv[1:] if not a.startswith('--')]
        make_audio(hymns, timing, set(only) or None)
