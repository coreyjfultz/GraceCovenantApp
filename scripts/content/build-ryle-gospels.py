#!/usr/bin/env python3
"""
build-ryle-gospels.py — J. C. Ryle's Expository Thoughts on the Gospels for Mark, Luke and John,
from archive.org OCR of 19th-century printings, as verse-keyed commentary files
(content/commentaries/ryle/MRK.cmt, LUK.cmt, JHN.cmt; Matthew is built by
build-library-ryle-boston-baxter-perkins.mjs --commentary from CCEL).

    python3 -I scripts/content/build-ryle-gospels.py <rawDir> [--only MRK,LUK,JHN] [--out-dir dir]
                                                       [--report] [--dump BOOK]

  <rawDir>   folder holding the downloaded OCR texts as ia/<identifier>.txt (archive.org
             "_djvu.txt"); missing ones are downloaded there with curl. Treated as data only.

Method. The passage headings in these scans ("MARK I. 1—8.") are often misread, so sections are
not found by their headings. Every section of the Expository Thoughts begins by printing its
passage in full (KJV), so the printed passages are located by aligning the OCR words against our
KJV text (content/bible/kjv): runs of word trigrams that follow the KJV in order mark a printed
passage, and the verses they cover give its exact range. The heading and running heads are only
used as a cross-check. A section's exposition runs from the end of its printed passage to the
start of the next one. In Luke and John the exposition is followed by "Notes" in small type, one
paragraph or more per verse ("5.—[In the days of Herod.] …"); these become separate entries keyed
to their verse.

Every volume exists in two or more scans (several printings from the same stereotype plates, or
the English and American settings). Each scan is cut into the same sections, the sections are
aligned word by word, and the text of the best scan is corrected by the others: a word that is
not a known word is replaced by the reading of the other scans when they agree on a known word,
and a known word is replaced when all the other scans agree on another known word that is a
likely misreading of it (have/hare, the/tho).
"""
import json, os, re, subprocess, sys, difflib
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
KJV_DIR = os.path.join(ROOT, 'content', 'bible', 'kjv', 'books')

args = sys.argv[1:]
def take(name, has_value=True):
    if name not in args:
        return None
    i = args.index(name)
    v = args[i + 1] if has_value else True
    del args[i:i + (2 if has_value else 1)]
    return v
ONLY = (take('--only') or 'MRK,LUK,JHN').split(',')
OUT_DIR = take('--out-dir') or os.path.join(ROOT, 'content', 'commentaries', 'ryle')
REPORT = take('--report', False)
DUMP = take('--dump')
RAW = os.path.abspath(args[0] if args else os.path.join(ROOT, '.cache', 'raw-books-2'))


def ia_path(ident):
    p = os.path.join(RAW, 'ia', ident + '.txt')
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        url = f'https://archive.org/download/{ident}/{ident}_djvu.txt'
        print(f'  downloading {url}')
        subprocess.run(['curl', '-sS', '-L', '--fail', '--retry', '3', '-m', '600', '-o', p, url], check=True)
    return p


# ───────────────────────────── sources ─────────────────────────────
# Each volume: the scans, best first (the first is the base text, the rest correct it).
VOLUMES = {
    'MRK': [
        {'name': 'Mark', 'scans': ['expositorythough02ryle', 'saintmark0000ryle', 'expositorythough00ryleuoft', 'expositorythough00ryleiala']},
    ],
    'LUK': [
        {'name': 'Luke I', 'scans': ['expositorythoug07rylegoog', 'expositorythoug06rylegoog']},
        {'name': 'Luke II', 'scans': ['saintluke0002ryle', 'expositorythough0000ryle_p5i8', 'expositorythoug03rylegoog', 'expositorythoug05rylegoog', 'bub_gb_550CAAAAQAAJ']},
    ],
    'JHN': [
        {'name': 'John I', 'scans': ['expositorythough05ryle', 'expositorythoug02rylegoog', 'saintjohn0000ryle']},
        {'name': 'John II', 'scans': ['expositorythough06ryle', 'expositorythoug01rylegoog']},
        {'name': 'John III', 'scans': ['expositorythough07ryle', 'expositorythoug00rylegoog']},
    ],
}
BOOK_NAME = {'MRK': 'MARK', 'LUK': 'LUKE', 'JHN': 'JOHN'}


def read_json(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


# ───────────────────────────── vocabulary ─────────────────────────────
_VOCAB = None
def vocab():
    """Word counts from transcribed (not OCR'd) texts in the repository."""
    global _VOCAB
    if _VOCAB is not None:
        return _VOCAB
    c = Counter()
    def add(s):
        c.update(w.lower() for w in re.findall(r'[A-Za-z]+', s))
    def blocks_text(bs):
        return ' '.join(b if isinstance(b, str) else b.get('text', '') for b in bs)
    lib = os.path.join(ROOT, 'content', 'library')
    for f in sorted(os.listdir(lib)):
        if not f.endswith('.book'):
            continue
        try:
            b = read_json(os.path.join(lib, f))
        except Exception:
            continue
        if re.search(r'archive\.org|textcreationpartnership', b.get('source', '')):
            continue
        for ch in b.get('chapters', []):
            add(blocks_text(ch.get('blocks', [])))
    for cid in ('mhc', 'calvin', 'spurgeon-treasury'):
        d = os.path.join(ROOT, 'content', 'commentaries', cid)
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if f.endswith('.cmt'):
                for e in read_json(os.path.join(d, f)).get('entries', []):
                    add(blocks_text(e.get('blocks', [])))
    mat = os.path.join(ROOT, 'content', 'commentaries', 'ryle', 'MAT.cmt')
    if os.path.exists(mat):
        for e in read_json(mat)['entries']:
            add(blocks_text(e['blocks']) * 1)
    for f in os.listdir(KJV_DIR):
        for ch in read_json(os.path.join(KJV_DIR, f))['chapters']:
            add(' '.join(ch))
    _VOCAB = c
    return c

def known(w, n=2):
    lw = w.lower()
    v = vocab()
    if v.get(lw, 0) >= n:
        return True
    if lw.endswith("s") and v.get(lw[:-1], 0) >= n * 2:
        return True
    return False


# ───────────────────────────── KJV ─────────────────────────────
def norm_word(w):
    return w.lower().replace('æ', 'ae').replace('œ', 'oe')

def kjv_tokens(book):
    """[(word, chapter, verse)] for the whole book, and the verse counts."""
    d = read_json(os.path.join(KJV_DIR, f'{book}.json'))
    toks = []
    for ci, ch in enumerate(d['chapters'], 1):
        for vi, txt in enumerate(ch, 1):
            for w in re.findall(r"[A-Za-zæœÆŒ]+", txt):
                toks.append((norm_word(w), ci, vi))
    return toks, [len(ch) for ch in d['chapters']]


# ───────────────────────────── scan tokens ─────────────────────────────
def scan_tokens(lines):
    """Word tokens of an OCR text as (word, line), joining words hyphenated at a line end."""
    toks = []
    carry = None  # (fragment, line) of a word broken at the end of the previous line
    for li, line in enumerate(lines):
        ws = list(re.finditer(r"[A-Za-zæœ]+", line))
        if not ws:
            continue
        for j, m in enumerate(ws):
            w = norm_word(m.group())
            if j == 0 and carry:
                w = carry[0] + w
                li0 = carry[1]
                carry = None
                toks.append((w, li0))
                continue
            if j == len(ws) - 1 and re.match(r'\s*[-—]\s*$', line[m.end():]) and line[m.end():].strip() == '-':
                carry = (w, li)
                continue
            toks.append((w, li))
        if carry and carry[1] != li:
            toks.append(carry)
            carry = None
    if carry:
        toks.append(carry)
    return toks


# ───────────────────────────── printed passages ─────────────────────────────
def find_passages(lines, book):
    """Locate the printed KJV passages: [(first_line, last_line, (c1,v1), (c2,v2), coverage)]."""
    ktoks, counts = kjv_tokens(book)
    kw = [t[0] for t in ktoks]
    tri = defaultdict(list)
    for k in range(len(kw) - 2):
        tri[(kw[k], kw[k + 1], kw[k + 2])].append(k)
    stoks = scan_tokens(lines)
    sw = [t[0] for t in stoks]
    chains = []   # [start_i, start_k, last_i, last_k, hits(list of (i,k))]
    done = []
    for i in range(len(sw) - 2):
        hits = tri.get((sw[i], sw[i + 1], sw[i + 2]))
        # retire stale chains
        keep = []
        for ch in chains:
            (keep if i - ch[2] <= 60 else done).append(ch)
        chains = keep
        if not hits or len(hits) > 40:
            continue
        for k in hits:
            best = None
            for ch in chains:
                di, dk = i - ch[2], k - ch[3]
                if 0 < di <= 60 and 0 < dk <= di + 25 and abs(dk - di) <= 25:
                    if best is None or len(ch[4]) > len(best[4]):
                        best = ch
            if best is not None:
                best[2], best[3] = i, k
                best[4].append((i, k))
            else:
                chains.append([i, k, i, k, [(i, k)]])
    done += chains
    out = []
    for ch in done:
        if len(ch[4]) < 4:
            continue
        cov = set()
        for i, k in ch[4]:
            cov.update((k, k + 1, k + 2))
        per = Counter()
        tot = Counter()
        k0, k1 = min(k for _, k in ch[4]), max(k for _, k in ch[4]) + 2
        for k in range(k0, k1 + 1):
            cv = ktoks[k][1:]
            tot[cv] += 1
        verses = sorted(tot)
        # verse word totals over the full verse
        full = Counter(t[1:] for t in ktoks if t[1:] in tot)
        for k in cov:
            per[ktoks[k][1:]] += 1
        good = [cv for cv in verses if per[cv] >= 0.5 * full[cv]]
        if not good:
            continue
        words = sum(full[cv] for cv in good)
        covered = sum(per[cv] for cv in good)
        i0, i1 = ch[4][0][0], ch[4][-1][0] + 2
        out.append({'l0': stoks[i0][1], 'l1': stoks[i1][1], 'i0': i0, 'i1': i1, 'start': good[0], 'end': good[-1],
                    'cov': covered / max(1, words), 'words': words, 'hits': len(ch[4])})
    out.sort(key=lambda b: b['l0'])
    return out, stoks, counts


def vkey(cv, counts):
    """Global verse number of (chapter, verse)."""
    return sum(counts[:cv[0] - 1]) + cv[1]

def vnext(cv, counts):
    c, v = cv
    return (c, v + 1) if v < counts[c - 1] else (c + 1, 1)

def vprev(cv, counts):
    c, v = cv
    return (c, v - 1) if v > 1 else (c - 1, counts[c - 2])


def select_passages(cands, counts):
    """Merge chains belonging to one printed passage, then choose the passages: increasing in
    the scan and in the text, maximising the verse words covered (quotations in the exposition
    are shorter and fall out)."""
    cands = sorted(cands, key=lambda b: (b['i0'], b['i1']))
    merged = []
    for b in cands:
        b = dict(b)
        for m in reversed(merged[-6:]):
            near = b['i0'] <= m['i1'] + 40
            adv = vkey(b['end'], counts) > vkey(m['end'], counts) and vkey(b['start'], counts) <= vkey(m['end'], counts) + 1 \
                and vkey(b['start'], counts) >= vkey(m['start'], counts)
            if near and adv:
                m['i1'] = max(m['i1'], b['i1'])
                m['end'] = b['end']
                m['words'] += b['words']
                m['hits'] += b['hits']
                m['parts'].append(b)
                break
        else:
            b['parts'] = [b]
            merged.append(b)
    merged = [m for m in merged if m['words'] >= 10 and m['cov'] >= 0.6]
    n = len(merged)
    best = [0.0] * n
    prev = [-1] * n
    for j in range(n):
        best[j] = merged[j]['words'] * merged[j]['cov']
        for i in range(j):
            if merged[i]['i1'] < merged[j]['i0'] and vkey(merged[i]['end'], counts) < vkey(merged[j]['start'], counts):
                s = best[i] + merged[j]['words'] * merged[j]['cov']
                if s > best[j]:
                    best[j], prev[j] = s, i
    if not n:
        return []
    j = max(range(n), key=lambda x: best[x])
    out = []
    while j >= 0:
        out.append(merged[j])
        j = prev[j]
    return out[::-1]
