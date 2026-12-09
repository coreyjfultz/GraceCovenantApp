#!/usr/bin/env python3
"""
Read the King James Bible aloud with a natural computer voice (Kokoro, "Lewis"), one recording per
chapter, and note when each verse starts so the app can highlight it and start from any verse.

    python3 scripts/audiobible/render.py --group 3 --of 24     # one share of the Bible
    python3 scripts/audiobible/render.py --chapters PSA.23 JHN.1   # a few chapters, to listen to

Needs: pip install kokoro-onnx==0.6.1 soundfile numpy; ffmpeg; the voice model files in --models
(kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0).
The whole Bible is about 75 hours of audio: the "Audio Bible" GitHub workflow renders it in shares,
in parallel. Then scripts/audiobible/collect.mjs writes content/bible/audio/kjv-lewis.json.

Each file's name carries a hash of its words and of the settings below, so a recording changes name
(and is uploaded again) only when its chapter or the reading changes.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
KJV = os.path.join(ROOT, 'content', 'bible', 'kjv')

VOICE, LANG, SPEED = 'bm_lewis', 'en-gb', 0.92
GAP_AFTER_TITLE, GAP_BETWEEN_VERSES, TAIL = 0.9, 0.6, 1.2  # seconds of quiet
BITRATE = '48k'
# Bump when the reading changes in a way the settings above don't show (pronunciations, say).
RENDER = 'lewis-1'

# Old spellings the voice would say wrongly.
SAY = {
    'shew': 'show', 'shewed': 'showed', 'shewest': 'showest', 'sheweth': 'showeth', 'shewing': 'showing',
    'shewn': 'shown', 'shewbread': 'showbread',
}

ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split()


def words(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ('' if n % 10 == 0 else '-' + ONES[n % 10])
    rest = n % 100
    return ONES[n // 100] + ' hundred' + ('' if rest == 0 else ' and ' + words(rest))


def spoken_book(name):
    m = re.match(r'([123]) (.+)', name)
    return f"{['', 'First', 'Second', 'Third'][int(m.group(1))]} {m.group(2)}" if m else name


def title(book, chapter):
    if book['id'] == 'PSA':
        return f'Psalm {words(chapter)}.'
    if book['chapters'] == 1:
        return f"{spoken_book(book['name'])}."
    return f"{spoken_book(book['name'])}, chapter {words(chapter)}."


def readable(text):
    # LORD, GOD, "I AM", "MENE, MENE, TEKEL": capitals the voice would spell out, read as words.
    text = re.sub(r"\b[A-Z][A-Z’']+\b", lambda m: m.group(0).capitalize(), text)
    return re.sub(r"\b[A-Za-z]+\b", lambda m: SAY.get(m.group(0).lower(), m.group(0)), text)


def load_bible():
    meta = json.load(open(os.path.join(KJV, 'meta.json')))
    books = []
    for b in meta['books']:
        data = json.load(open(os.path.join(KJV, 'books', f"{b['id']}.json")))
        books.append({**b, 'verses': data['chapters']})
    return books


def all_chapters(books):
    return [(b, i + 1) for b in books for i in range(len(b['verses']))]


def share(chapters, group, of):
    """Split the Bible, in order, into `of` shares of about the same number of words."""
    sizes = [sum(len(v.split()) for v in b['verses'][c - 1]) for b, c in chapters]
    total, target, out, acc, g = sum(sizes), sum(sizes) / of, [], 0, 0
    for (b, c), n in zip(chapters, sizes):
        if g == group:
            out.append((b, c))
        acc += n
        if acc >= target * (g + 1) and g < of - 1:
            g += 1
    return out


def file_name(book, chapter, parts):
    h = hashlib.sha1(json.dumps([RENDER, VOICE, LANG, SPEED, GAP_AFTER_TITLE, GAP_BETWEEN_VERSES, TAIL, BITRATE, parts]).encode()).hexdigest()[:10]
    return f"{book['id']}/{book['id']}.{chapter}.{h}.m4a"


def render(kokoro, book, chapter, out_dir, np, sf):
    verses = book['verses'][chapter - 1]
    parts = [title(book, chapter)] + [readable(v) for v in verses]
    name = file_name(book, chapter, parts)
    dest = os.path.join(out_dir, 'audio', name)
    timing_path = os.path.join(out_dir, 'timings', f"{book['id']}.{chapter}.json")
    if os.path.exists(dest) and os.path.exists(timing_path):
        return json.load(open(timing_path))
    pieces, starts, t, sr = [], [], 0.0, 24000
    for i, text in enumerate(parts):
        audio, sr = kokoro.create(text, voice=VOICE, speed=SPEED, lang=LANG)
        if i > 0:
            starts.append(round(t, 2))
        pieces.append(audio.astype(np.float32))
        t += len(audio) / sr
        gap = GAP_AFTER_TITLE if i == 0 else (TAIL if i == len(parts) - 1 else GAP_BETWEEN_VERSES)
        pieces.append(np.zeros(int(gap * sr), dtype=np.float32))
        t += gap
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
        sf.write(wav.name, np.concatenate(pieces), sr)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-ac', '1', '-c:a', 'aac', '-b:a', BITRATE, '-movflags', '+faststart', dest + '.tmp.m4a'], check=True)
    os.replace(dest + '.tmp.m4a', dest)
    entry = {'file': name, 'duration': round(t, 2), 'starts': starts}
    os.makedirs(os.path.dirname(timing_path), exist_ok=True)
    json.dump(entry, open(timing_path, 'w'))
    return entry


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--group', type=int)
    ap.add_argument('--of', type=int)
    ap.add_argument('--chapters', nargs='*', help='e.g. PSA.23 JHN.1')
    ap.add_argument('--out', default=os.path.join(ROOT, '.content-publish', 'audiobible'))
    ap.add_argument('--models', default=os.path.join(ROOT, '.content-publish', 'kokoro'))
    ap.add_argument('--list', action='store_true', help='only say which chapters the share holds')
    a = ap.parse_args()

    books = load_bible()
    chapters = all_chapters(books)
    if a.chapters:
        want = set(a.chapters)
        chapters = [(b, c) for b, c in chapters if f"{b['id']}.{c}" in want]
    elif a.of:
        chapters = share(chapters, a.group, a.of)
    if a.list:
        print(f"{len(chapters)} chapters: {chapters[0][0]['id']}.{chapters[0][1]} to {chapters[-1][0]['id']}.{chapters[-1][1]}")
        return

    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(os.path.join(a.models, 'kokoro-v1.0.onnx'), os.path.join(a.models, 'voices-v1.0.bin'))
    for i, (b, c) in enumerate(chapters, 1):
        entry = render(kokoro, b, c, a.out, np, sf)
        print(f"{i}/{len(chapters)} {b['id']}.{c} {entry['duration']:.0f}s", flush=True)


if __name__ == '__main__':
    sys.exit(main())
