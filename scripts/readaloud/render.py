#!/usr/bin/env python3
"""
Read the devotionals and the chosen library books aloud with the same voice as the audio Bible
(Kokoro, "Lewis"), one recording per reading or chapter, noting when each paragraph starts.

    npm run -s readaloud:text                                         # what to say (prepare.ts), first
    python3 scripts/readaloud/render.py --group 3 --of 40             # one share of it
    python3 scripts/readaloud/render.py --only b/all-of-grace/0 d/jay/1-1-morning

Needs the same things as scripts/audiobible/render.py. The "Read aloud" GitHub workflow renders the
shares in parallel; scripts/readaloud/collect.mjs then writes content/readaloud/lewis.json. A
recording's name carries a hash of its words and of the settings below, so it only changes, and is
only uploaded again, when what is read changes.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
WORK = os.path.join(ROOT, '.content-publish', 'readaloud')

VOICE, LANG, SPEED = 'bm_lewis', 'en-gb', 0.95
# Seconds of quiet after each kind of part, between sentences, and where a long sentence is taken in pieces.
GAPS = {'title': 1.0, 'h': 0.8, 'sig': 0.9, 'v': 0.45, 'p': 0.7, 'q': 0.7}
SENTENCE, CLAUSE, TAIL = 0.32, 0.16, 1.2
LONGEST = 320  # characters given to the voice at once; it loses its way in longer runs
BITRATE = '40k'
# Bump when the reading changes in a way the settings above don't show.
RENDER = 'read-1'


def pieces(text):
    """Cut a paragraph into (words, quiet after) at sentences, and long sentences at ; : — and commas."""
    out = []
    for s in re.split(r"(?<=[.!?…])(?<!\bMr\.)(?<!\bDr\.)(?<!\bMrs\.)(?<!\b[A-Z]\.)[”’\"')]*\s+(?=[“‘\"'(\[A-Z0-9])", text):
        for cut in (r'(?<=[;:—])\s*', r'(?<=,)\s+', r'\s+'):
            if len(s) <= LONGEST:
                break
            parts, run = [], ''
            for bit in (b for sub in s.split('\n') for b in re.split(cut, sub) if b):
                if run and len(run) + len(bit) + 1 > LONGEST:
                    parts.append(run)
                    run = bit
                else:
                    run = f'{run} {bit}' if run else bit
            s = '\n'.join(parts + [run])
            if all(len(x) <= LONGEST for x in s.split('\n')):
                break
        bits = [b for b in s.split('\n') if re.search(r'\w', b)]
        out += [(b, CLAUSE) for b in bits[:-1]] + [(b, SENTENCE) for b in bits[-1:]]
    return out


def file_name(key, parts):
    h = hashlib.sha1(json.dumps([RENDER, VOICE, LANG, SPEED, GAPS, SENTENCE, CLAUSE, TAIL, LONGEST, BITRATE, parts]).encode()).hexdigest()[:10]
    return f'{key}.{h}.m4a'


def share(lines, group, of):
    """Deal the readings out, longest first, so every share takes about as long."""
    loads, out = [0] * of, []
    for l in sorted(lines, key=lambda l: (-l['words'], l['key'])):
        g = loads.index(min(loads))
        loads[g] += l['words']
        if g == group:
            out.append(l)
    return out


def render(kokoro, line, out_dir, np, sf):
    key, parts = line['key'], line['parts']
    name = file_name(key, parts)
    dest = os.path.join(out_dir, 'audio', name)
    timing = os.path.join(out_dir, 'timings', f"{key.replace('/', '~')}.json")
    if os.path.exists(dest) and os.path.exists(timing) and json.load(open(timing))['file'] == name:
        return json.load(open(timing))
    sr, t, sound, starts = 24000, 0.0, [], []
    for kind, text in parts:
        starts.append(round(t, 1))  # a part that isn't read starts with the next one
        said = pieces(text) if text else []
        for i, (words, gap) in enumerate(said):
            audio, sr = kokoro.create(words, voice=VOICE, speed=SPEED, lang=LANG)
            quiet = GAPS.get(kind, 0.7) if i == len(said) - 1 else gap
            sound += [audio.astype(np.float32), np.zeros(int(quiet * sr), dtype=np.float32)]
            t += len(audio) / sr + int(quiet * sr) / sr
    sound.append(np.zeros(int(TAIL * sr), dtype=np.float32))
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
        sf.write(wav.name, np.concatenate(sound), sr)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-ac', '1', '-c:a', 'aac', '-b:a', BITRATE, '-movflags', '+faststart', dest + '.tmp.m4a'], check=True)
    os.replace(dest + '.tmp.m4a', dest)
    entry = {'key': key, 'file': name, 'duration': round(t + TAIL, 1), 'starts': starts}
    os.makedirs(os.path.dirname(timing), exist_ok=True)
    json.dump(entry, open(timing, 'w'))
    return entry


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--group', type=int)
    ap.add_argument('--of', type=int)
    ap.add_argument('--only', nargs='*', help='e.g. b/all-of-grace/0 d/jay (everything under it)')
    ap.add_argument('--out', default=WORK)
    ap.add_argument('--models', default=os.path.join(ROOT, '.content-publish', 'kokoro'))
    ap.add_argument('--list', action='store_true', help='only say what the share holds')
    a = ap.parse_args()

    lines = [json.loads(l) for l in open(os.path.join(WORK, 'say.jsonl'))]
    if a.only:
        lines = [l for l in lines if any(l['key'] == o or l['key'].startswith(o.rstrip('/') + '/') for o in a.only)]
    if a.of:
        lines = share(lines, a.group, a.of)
    print(f"{len(lines)} readings, {sum(l['words'] for l in lines)} words", flush=True)
    if a.list:
        return

    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(os.path.join(a.models, 'kokoro-v1.0.onnx'), os.path.join(a.models, 'voices-v1.0.bin'))
    for i, line in enumerate(lines, 1):
        e = render(kokoro, line, a.out, np, sf)
        print(f"{i}/{len(lines)} {line['key']} {e['duration']:.0f}s", flush=True)


if __name__ == '__main__':
    sys.exit(main())
