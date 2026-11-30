#!/usr/bin/env python3
"""
build-ryle-gospels.py — J. C. Ryle's Expository Thoughts on the Gospels for Mark, Luke and John,
from archive.org OCR of 19th-century printings, as verse-keyed commentary files
(content/commentaries/ryle/MRK.cmt, LUK.cmt, JHN.cmt; Matthew is built by
build-library-ryle-boston-baxter-perkins.mjs --commentary from CCEL).

    python3 -I scripts/content/build-ryle-gospels.py <rawDir> [--only MRK,LUK,JHN] [--out-dir dir]
                                                       [--report]

  --report   also list the most frequent words not in the vocabulary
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
        {'name': 'Mark', 'chapters': (1, 16), 'scans': ['expositorythough02ryle', 'saintmark0000ryle', 'expositorythough00ryleuoft', 'expositorythough00ryleiala']},
    ],
    'LUK': [
        {'name': 'Luke I', 'chapters': (1, 10), 'scans': ['expositorythoug07rylegoog', 'expositorythoug06rylegoog']},
        {'name': 'Luke II', 'chapters': (11, 24), 'scans': ['saintluke0002ryle', 'expositorythough0000ryle_p5i8', 'expositorythoug03rylegoog', 'expositorythoug05rylegoog', 'bub_gb_550CAAAAQAAJ']},
    ],
    'JHN': [
        {'name': 'John I', 'chapters': (1, 6), 'scans': ['expositorythough05ryle', 'expositorythoug02rylegoog', 'saintjohn0000ryle']},
        {'name': 'John II', 'chapters': (7, 12), 'scans': ['expositorythough06ryle', 'expositorythoug01rylegoog']},
        {'name': 'John III', 'chapters': (13, 21), 'scans': ['expositorythough07ryle', 'expositorythoug00rylegoog']},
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
        c.update(w.lower() for w in re.findall(r'[A-Za-zæœÆ]+', s))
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
    # writers Ryle quotes in his notes (from his own list of commentators consulted)
    for name in NAMES.split():
        c[name.lower()] += 5
    _VOCAB = c
    return c

NAMES = '''Pearce Maldonatus Barradius Gualter Heinsius Pellican Campbell Calovius Spanheim Scholefield Flacius Gomarus
Schottgen Schoettgen Aretius Corderius Surenhusius Clarius Hesychius Hobbes Theophylact Euthymius Brentius Bucer Bullinger
Beza Chemnitius Piscator Cocceius Calvin Bengel Olshausen Stier Jansenius Lapide Quesnel Stella Novarinus Trapp Mayer
Cartwright Lightfoot Baxter Ness Leigh Hammond Poole Whitby Burkitt Gill Scott Barnes Davidson Alford Wordsworth Ford Watson
Burgon Major Musculus Ecolampadius Zuingle Zwingle Lampe Tholuck Hengstenberg Lucke Ellicott Doddridge Macknight Parkhurst
Suicer Schleusner Grotius Wetstein Kuinoel Rosenmuller Tittmann Hutcheson Dyke Arrowsmith Rollock Bullinger Lyranus Aquinas
Toletus Ribera Salmeron Cajetan Erasmus Bucer Zanchius Polus Glassius Lightfoot Raphelius Elsner Kypke Krebs Wolfius
Schleiermacher Cestius Hesychius Montanus Vatablus Pricaeus Drusius Casaubon Bochart Selden Burgon Ryle Helmingham Stradbroke'''

def known(w, n=2):
    lw = w.lower()
    v = vocab()
    if len(lw) == 1:
        return lw in ('a', 'i', 'o')
    if len(lw) == 2:
        n = max(n, 200)
    elif len(lw) == 3:
        n = max(n, 20)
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
class Kjv:
    def __init__(self, book):
        self.toks, self.counts = kjv_tokens(book)
        self.words = [t[0] for t in self.toks]
        self.tri = defaultdict(list)
        for k in range(len(self.words) - 2):
            self.tri[(self.words[k], self.words[k + 1], self.words[k + 2])].append(k)
        self.vlen = Counter(t[1:] for t in self.toks)
        self.vfirst = {}
        self.vlast = {}
        for k, t in enumerate(self.toks):
            self.vfirst.setdefault(t[1:], k)
            self.vlast[t[1:]] = k
    def g(self, cv):
        return vkey(cv, self.counts)


def vkey(cv, counts):
    """Global verse number of (chapter, verse)."""
    return sum(counts[:cv[0] - 1]) + cv[1]

def vnext(cv, counts):
    c, v = cv
    return (c, v + 1) if v < counts[c - 1] else (c + 1, 1)

def vprev(cv, counts):
    c, v = cv
    return (c, v - 1) if v > 1 else (c - 1, counts[c - 2])


HEADING_RE = re.compile(r"^(?:[A-Za-z]{2,3}\W{0,2}\s*)?[A-Za-z]{3,5}[.,]?\s+[IVXLCYl1|\[\]]{1,7}[.,]?\s*[\dSlIOo]{1,3}\b")
def heading_lines(lines):
    """Lines that look like a section heading ("MARK IV. 21—25.", "NOTES. LUKE I. 1—4."), not a
    running head ("MARK, CHAP. IV. 67")."""
    out = set()
    for li, l in enumerate(lines):
        t = l.strip()
        if 6 <= len(t) <= 45 and HEADING_RE.match(t) and not re.search(r'C\s*H\s*A\s*P|VER', t.upper()) \
                and not re.search(r'[a-z]{4,}', t[6:]):
            out.add(li)
    return out


def kjv_chains(sw, K, barrier=None):
    """Runs of scan word trigrams that follow the KJV in order: [[(i, k), ...], ...]. A run does
    not cross a barrier (barrier[i] counts the headings before scan word i)."""
    chains, done = [], []
    for i in range(len(sw) - 2):
        keep = []
        for ch in chains:
            (keep if i - ch[-1][0] <= 40 else done).append(ch)
        chains = keep
        hits = K.tri.get((sw[i], sw[i + 1], sw[i + 2]))
        if not hits or len(hits) > 40:
            continue
        for k in hits:
            best = None
            for ch in chains:
                li, lk = ch[-1]
                di, dk = i - li, k - lk
                if 0 < di <= 40 and 0 < dk <= di + 8 and di - dk <= 30 and (barrier is None or barrier[i] == barrier[li]):
                    if best is None or len(ch) > len(best):
                        best = ch
            if best is not None:
                best.append((i, k))
            else:
                chains.append([(i, k)])
    # each scan word belongs to one KJV word: longer chains claim their words first, so a
    # phrase repeated in the KJV ("let him hear") does not also count for its other occurrence
    out, claimed = [], set()
    for c in sorted(done + chains, key=len, reverse=True):
        c = [(i, k) for i, k in c if i not in claimed]
        if len(c) >= 3:
            out.append(c)
            claimed.update(i for i, _ in c)
    return out


def skippable_lines(lines):
    """Page furniture and footnotes (a footnote runs from its mark to the foot of the page)."""
    out = set()
    infoot = False
    for li, l in enumerate(lines):
        t = l.strip()
        if is_furniture(t):
            out.add(li)
            infoot = False
        elif infoot or (FOOTNOTE_RE.match(t) and len(t) >= 40):
            out.add(li)
            infoot = True
    return out


def find_regions(stoks, K, heads=(), skip=()):
    """Group chains that lie together in the scan (a two-column passage is often read out of
    order) into regions; each region gets the verses it covers."""
    sw = [('#' if li in skip else w) for w, li in stoks]   # no matches inside footnotes
    eff, n = [], 0
    for _, li in stoks:
        eff.append(n)
        if li not in skip:
            n += 1
    hs = sorted(heads)
    import bisect
    barrier = [bisect.bisect_right(hs, li) for _, li in stoks]
    chains = sorted(kjv_chains(sw, K, barrier), key=lambda c: c[0][0])
    regions, open_ = [], []
    for ch in chains:
        i0, i1 = ch[0][0], ch[-1][0] + 2
        g0, g1 = K.g(K.toks[ch[0][1]][1:]), K.g(K.toks[ch[-1][1] + 2][1:])
        open_ = [r for r in open_ if eff[i0] <= eff[min(r['i1'], len(eff) - 1)] + 15]
        for r in sorted(open_, key=lambda r: -len(r['chains'])):
            if g0 >= r['g'] - 45 and g1 <= r['g'] + 45:
                r['chains'].append(ch)
                r['i1'] = max(r['i1'], i1)
                break
        else:
            r = {'i0': i0, 'i1': i1, 'g': g0, 'chains': [ch]}
            regions.append(r)
            open_.append(r)
    def span_of(chs):
        cov = set()
        for ch in chs:
            for i, k in ch:
                cov.update((k, k + 1, k + 2))
        per = Counter(K.toks[k][1:] for k in cov)
        present = sorted((cv for cv in per if per[cv] >= 0.4 * K.vlen[cv]), key=K.g)
        if not present:
            return None
        # the best run of present verses (gaps of up to two verses allowed)
        runs = [[present[0]]]
        for cv in present[1:]:
            if K.g(cv) - K.g(runs[-1][-1]) <= 3:
                runs[-1].append(cv)
            else:
                runs.append([cv])
        run = max(runs, key=lambda run: sum(per[cv] for cv in run))
        return run[0], run[-1], per

    out = []
    for r in regions:
        chs = sorted(r['chains'], key=lambda c: c[0][0])
        sp = span_of(chs)
        if not sp:
            continue
        # drop chains at either end that lie outside the passage or add (almost) nothing to the
        # rest: stray matches, and quotations in the exposition just before or after the passage
        while len(chs) > 1:
            a, b, per = sp
            ka, kb = K.vfirst[a], K.vlast[b]
            for idx in (0, len(chs) - 1):
                mine = {k + d for _, k in chs[idx] for d in (0, 1, 2)}
                rest = {k + d for c in chs if c is not chs[idx] for _, k in c for d in (0, 1, 2)}
                inside = {k for k in mine if ka <= k <= kb}
                small = len(chs[idx]) < 0.4 * sum(len(c) for c in chs if c is not chs[idx])
                if idx == 0:
                    i_end, i_next = min(chs[0][-1][0] + 2, len(eff) - 1), chs[1][0][0]
                    gap = eff[i_next] - eff[i_end]
                    headed = barrier[i_next] != barrier[i_end]     # a section heading between them
                before = idx == 0 and max(mine) < min(rest) and (headed or (small and gap >= 3))
                if idx == len(chs) - 1 and idx > 0:
                    gap2 = eff[chs[idx][0][0]] - eff[min(max(i for c in chs[:-1] for i, _ in c) + 2, len(eff) - 1)]
                    before = before or (small and gap2 >= 3 and max(mine) < min(rest))   # a quotation after the passage
                if len(inside) < 0.5 * len(mine) or len(inside - rest) <= 0.2 * len(inside) or before:
                    chs.pop(idx)
                    sp = span_of(chs) or sp
                    break
            else:
                break
        a, b, per = sp
        ka, kb = K.vfirst[a], K.vlast[b]
        inside = [i + d for c in chs for i, k in c for d in (0, 1, 2) if ka <= k + d <= kb] or [i for c in chs for i, k in c]
        i0 = min(inside)
        i1 = max(inside)
        span = []
        cv = a
        while True:
            span.append(cv)
            if cv == b:
                break
            cv = vnext(cv, K.counts)
        words = sum(K.vlen[cv] for cv in span)
        covered = sum(min(per[cv], K.vlen[cv]) for cv in span)
        missing = [cv for cv in span if per[cv] < 0.4 * K.vlen[cv]]
        out.append({'i0': i0, 'i1': i1, 'start': a, 'end': b, 'words': words, 'covered': covered,
                    'cov': covered / words, 'missing': missing, 'l0': stoks[i0][1], 'l1': stoks[min(i1, len(stoks) - 1)][1],
                    'chains': chs})
    return out


def select_passages(regions, K):
    """Choose the printed passages among the regions: increasing in the scan and in the text,
    maximising the verse words covered (quotations in the exposition are short and fall out)."""
    rs = [r for r in regions if r['covered'] >= 8 and r['cov'] >= 0.6]
    n = len(rs)
    if not n:
        return []
    best, prev = [0.0] * n, [-1] * n
    for j in range(n):
        best[j] = rs[j]['covered']
        gj = K.g(rs[j]['start'])
        for i in range(j):
            # sections normally follow one another; a few share a verse (Luke iv. 14–22, 22–32)
            follows = K.g(rs[i]['end']) < gj or (K.g(rs[i]['end']) == gj and rs[j]['end'] != rs[j]['start'] and rs[j]['covered'] >= 40)
            if rs[i]['i1'] <= rs[j]['i0'] and follows and best[i] + rs[j]['covered'] > best[j]:
                best[j], prev[j] = best[i] + rs[j]['covered'], i
    j = max(range(n), key=lambda x: best[x])
    out = []
    while j >= 0:
        out.append(rs[j])
        j = prev[j]
    return out[::-1]


ROMAN_RE = re.compile(r'M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})')
def roman_value(s):
    v = {'I': 1, 'V': 5, 'X': 10, 'L': 50, 'C': 100, 'D': 500, 'M': 1000}
    n = 0
    for i, ch in enumerate(s):
        a, b = v[ch], v.get(s[i + 1], 0) if i + 1 < len(s) else 0
        n += -a if a < b else a
    return n


# ───────────────────────────── one scan ─────────────────────────────
class Scan:
    def __init__(self, ident, K, chapters=None):
        self.id = ident
        self.chapters = chapters
        with open(ia_path(ident), encoding='utf-8', errors='replace') as f:
            self.lines = f.read().replace('\r', '').split('\n')
        self.heads = heading_lines(self.lines)
        self.stoks = scan_tokens(self.lines)
        self.regions = find_regions(self.stoks, K, self.heads, skippable_lines(self.lines))
        self.passages = select_passages(self.regions, K)
        if chapters:
            self.passages = [p for p in self.passages if chapters[0] <= p['start'][0] and p['end'][0] <= chapters[1]]
        self.absorb_by_headings(K)
        lens = sorted(len(re.sub(r'\s+', ' ', l.strip())) for l in self.lines if len(l.split()) >= 6)
        self.width = lens[int(len(lens) * 0.6)] if lens else 60   # a full line of the exposition
        end = len(self.lines)
        if self.passages:
            for li in range(self.passages[-1]['l1'], len(self.lines)):
                if re.match(r'^\s*THE\s+E\s*N\s*D\b', self.lines[li]) or re.search(r'Date\s+Due|Princeton Theological|THEOLOGY LIBRARY|In leaving the Gospel|ALPHABETICAL|BROADWAY|CARTER\s*&|NEW\s+BOOKS|CATALOGUE|PUBLISHED\s+BY|STEAM\s+PRESS|TAVERN|IPSWICH|\bPRICE\b', self.lines[li]):
                    end = li
                    break
        self.end = end


    def heading_of(self, p):
        """(first, last) verse printed in the heading above a passage, when it can be read."""
        for li in range(p['l0'], max(-1, p['l0'] - 8), -1):
            t = self.lines[li].strip()
            m = re.search(r'([IVXLC]{1,7})[.,]\s*(\d{1,2})\s*[—–-]+\s*(\d{1,2})\b', t)
            if li in self.heads or m:
                if m and len(t) <= 45:
                    return int(m.group(2)), int(m.group(3))
                m = re.search(r'([IVXLC]{1,7})[.,]\s*(\d{1,2})\.?\s*$', t)
                if m and len(t) <= 45:
                    return int(m.group(2)), int(m.group(2))
        return None

    def printed_headings(self, K):
        """(chapter, first, last) of the section headings that read cleanly."""
        out = []
        for li in sorted(self.heads):
            t = self.lines[li].strip().replace('Y', 'V')
            m = re.search(r'\b([IVXLC]{1,7})[.,]\s*(\d{1,2})\s*[—–-]+\s*(\d{1,2})\.?\s*$', t)
            if not m or not ROMAN_RE.fullmatch(m.group(1)):
                continue
            c, a, b = roman_value(m.group(1)), int(m.group(2)), int(m.group(3))
            if self.chapters and not (self.chapters[0] <= c <= self.chapters[1]):
                continue
            if 1 <= c <= len(K.counts) and 1 <= a < b <= K.counts[c - 1] and b - a <= 40:
                out.append((c, a, b))
        return out

    def absorb_by_headings(self, K):
        """A passage broken by a footnote or a page is found as two; its heading joins them. So
        does a verse split between two pieces (the second piece starting in mid-verse)."""
        ps = self.passages
        i = 0
        while i < len(ps) - 1:
            p, q = ps[i], ps[i + 1]
            if q['start'] == p['end'] and q['l0'] - p['l1'] < 80 and q.get('chains'):
                k0 = min(k for c in q['chains'] for _, k in c)
                if k0 > K.vfirst[q['start']] + 3:
                    p['pieces'] = (p.get('pieces') or [dict(p)]) + [q]
                    p['end'] = q['end']
                    p['l1'] = max(p['l1'], q['l1'])
                    p['i1'] = max(p['i1'], q['i1'])
                    p['covered'] += q['covered']
                    ps.pop(i + 1)
                    continue
            h = self.heading_of(p)
            c = p['start'][0]
            if h and h[0] == p['start'][1] and q['start'][0] == c and q['end'][0] == c and h[1] <= K.counts[c - 1] \
                    and q['start'][1] <= h[1] and q['end'][1] <= h[1] and h[1] >= p['end'][1] and not self.heading_of(q):
                p['pieces'] = (p.get('pieces') or [dict(p)]) + [q]
                p['end'] = (c, max(h[1], q['end'][1]))
                p['l1'] = max(p['l1'], q['l1'])
                p['i1'] = max(p['i1'], q['i1'])
                p['covered'] += q['covered']
                ps.pop(i + 1)
                continue
            i += 1


# ───────────────────────────── sections ─────────────────────────────
def consensus(scans, K):
    """Section ranges agreed by the scans: a verse starts a section when more scans begin a
    section there than run a section through it; the end is the one most scans give."""
    starts = Counter()
    ends = defaultdict(Counter)
    for sc in scans:
        for p in sc.passages:
            starts[p['start']] += 1
            ends[p['start']][p['end']] += 1
    # the printed headings, where they can be read, also vote: "V. 30—39" is against a section
    # starting at v. 36
    heads = [sc.printed_headings(K) for sc in scans]
    accepted = []
    for st in sorted(starts, key=K.g):
        against = 0
        for sc, hs in zip(scans, heads):
            if any(p['start'] != st and K.g(p['start']) < K.g(st) <= K.g(p['end']) for p in sc.passages) \
                    and not any(p['start'] == st for p in sc.passages):
                against += 1
            if any(c == st[0] and a < st[1] <= b for c, a, b in hs) and not any(c == st[0] and a == st[1] for c, a, b in hs):
                against += 1
        if starts[st] > against or (starts[st] == against and any(p['start'] == st for p in scans[0].passages)):
            accepted.append(st)
    secs = []
    for i, st in enumerate(accepted):
        nxt = accepted[i + 1] if i + 1 < len(accepted) else None
        cands = [e for e in ends[st] if nxt is None or K.g(e) <= K.g(nxt)]
        # the longest end that most scans support (a scan that missed the last verse gives a short end)
        best = max(cands, key=lambda e: (ends[st][e], K.g(e))) if cands else ends[st].most_common(1)[0][0]
        if nxt is not None and K.g(best) < K.g(nxt) - 1:
            # a passage whose last verses were misread in every scan: the next section decides
            best = vprev(nxt, K.counts)
        secs.append((st, best))
    return secs


FOOTNOTE_RE = re.compile(r'^\s*(?:\*|†|‡|t|f|\+)\s+["“‘\'A-Z(]')
def _fuzzy(tok, word, maxd):
    t = tok.upper().translate(str.maketrans('0815Z7B*', 'OSSISTS '))
    return edit1(t.strip(), word) <= maxd

class _NotesHead:
    """The heading of the Notes that follow an exposition in Luke and John ("NOTES. LUKE I. 1—4."),
    however it was read ("Nores. Luxe", "KOTES. LXTKB n.", "iToTES. Luke", "NcTTBS. Lux*")."""
    def match(self, t):
        t = t.strip()
        if len(t) > 70 or (len(t) > 45 and not is_furniture(t[:len(t) // 2])):
            return False
        toks = re.findall(r'[A-Za-z0-9*]+', t)
        if len(toks) > 2 and len(toks[0]) == 1 and toks[0][0] in 'NKI':
            toks = [toks[0] + toks[1]] + toks[2:]     # "N ores. Luxe"
        for n in range(len(toks) - 1):
            a, b = toks[n], toks[n + 1]
            if not (4 <= len(a) <= 7 and a[0] in 'NKIi' and 3 <= len(b) <= 6 and b[0] in 'LJMl'):
                continue
            if _fuzzy(a, 'NOTES', 3) and any(_fuzzy(b, w, 3) for w in ('LUKE', 'JOHN', 'MARK')) \
                    and (_fuzzy(a, 'NOTES', 2) or re.search(r'\d', t)) and re.search(r'\d|[IVXLC]{1,5}\b', ' '.join(toks[n + 2:])):
                return True
        return False
NOTES_RE = _NotesHead()

def is_furniture(t):
    """Running heads, page numbers, signature marks and scanner notices."""
    t = t.strip()
    if not t:
        return False
    if re.search(r'Digiti[sz]ed\s+by|Google|Internet\s+Archive|archive\.org', t):
        return True
    if re.fullmatch(r'[\W\d_]*', t) or re.fullmatch(r'[A-Z]{1,2}\W{0,2}\d{0,2}\W?', t) or re.fullmatch(r'[Il1]{2,3}|[Il1\d]{1,3}\d[Il1\d]{0,2}', t):
        return True
    letters = re.sub(r'[^A-Za-z]', '', t)
    if len(t) <= 70 and letters:
        up = sum(1 for c in letters if c.isupper())
        if up / len(letters) >= 0.55 and re.search(r'EXP|THOU|OUGHT|[COG0Q]\s*(?:H|II|I\s*I)\s*A\s*P|\bVER\b|\bV[EB]R\.', t.upper()):
            return True
    if len(t) <= 45 and re.match(r'^\d{1,3}\s+E\s*X\s*P|^E\s*X\s*P\w*\s+T\s*H\w*\W{0,3}\d{0,3}$', t, re.I):
        return True     # "170 EXPOSITORY THOUGHTS." however read
    m = re.match(r'^\W{0,2}([A-Za-z]{3,5})\s*[,.]', t)
    if m and len(t) <= 45 and m.group(1)[:1].isupper() and any(_fuzzy(m.group(1), b, 1) for b in ('LUKE', 'JOHN', 'MARK')) \
            and (re.search(r'\d', t) or re.search(r'C\s*H\s*A', t.upper())):
        return True     # running head "JOHN, CHAP. VII. 17"
    if len(t) <= 4 and re.search(r'\d', t) and re.fullmatch(r'[\dIlOoSGBZ]{2,4}\.?', t):
        return True
    if re.fullmatch(r'(?:Vol|VOL)\.?\s*[IVXl1]+\.?\s*\w{0,3}', t):
        return True
    return False


def section_spans(sc, secs, K):
    """For one scan: the lines of each section's exposition (and notes), or None where this scan
    has no clean text for the section (a missing page, a passage it did not find)."""
    out = []
    # passage pieces of each section in this scan
    pieces = []
    for st, en in secs:
        a, b = K.g(st), K.g(en)
        mine = [r for r in sc.passages if a <= K.g(r['start']) and K.g(r['end']) <= b]
        # pieces of a two-column passage the scan read out of order (not chosen as passages)
        extra = [r for r in sc.regions if r not in sc.passages and a <= K.g(r['start']) and K.g(r['end']) <= b
                 and r['cov'] >= 0.7 and r['covered'] >= 30 and r['start'] != r['end']]
        pieces.append((mine, extra))
    for n, (st, en) in enumerate(secs):
        mine, extra = pieces[n]
        if not mine or mine[0]['start'] != st:
            out.append(None)
            continue
        mine = sorted((x for r in mine for x in (r.get('pieces') or [r])), key=lambda r: r['l0'])
        last = mine[0]['l1']
        for r in mine[1:]:
            if r['l0'] <= last + 3:
                last = max(last, r['l1'])
        later = [r for r in mine if r['l0'] > last]     # pieces after part of the exposition
        stop = sc.end
        if n + 1 < len(secs):
            nm = pieces[n + 1][0]
            if not nm or nm[0]['start'] != secs[n + 1][0]:
                # the next section is missing in this scan: our text would run into it
                out.append(None)
                continue
            stop = nm[0]['l0']
            for li in range(stop - 1, max(last, stop - 6), -1):
                if li in sc.heads:
                    stop = li
                    break
        if stop <= last:
            out.append(None)
            continue
        drop = set()
        for r in extra:
            if r['l0'] > last + 3:
                # a piece of the passage read out of order, inside the exposition: drop its
                # short (column-width) lines
                for li in range(r['l0'], r['l1'] + 1):
                    if len(sc.lines[li].strip()) < 0.8 * sc.width:
                        drop.add(li)
            else:
                last = max(last, r['l1'])
        for r in later:
            drop.update(range(r['l0'], r['l1'] + 1))
            x = r['l1'] + 1
            while x < stop and (not sc.lines[x].strip() or _passage_tail(sc, x, st, en, K)):
                drop.add(x)
                x += 1
        li = last + 1
        # verse words left on the last line(s) of the passage block
        while li < stop and (not sc.lines[li].strip() or _passage_tail(sc, li, st, en, K)):
            li += 1
        body = [x for x in range(li, stop) if x not in drop and not (x in sc.heads and not NOTES_RE.match(sc.lines[x]))]
        out.append({'first': mine[0]['l0'], 'last': last, 'stop': stop, 'lines': body})
    return out


def _passage_tail(sc, li, st, en, K):
    """True for a short line just after a passage block that is still verse text (a final line
    whose words were too badly read to be matched)."""
    t = sc.lines[li].strip()
    if not t:
        return False
    if is_furniture(t):
        return True
    if len(t) >= 0.75 * sc.width:
        return False
    if re.match(r'^[a-z]', t) and len(t) < 0.6 * sc.width and len(t.split()) <= 3:
        return True
    ws = [norm_word(w) for w in re.findall(r'[A-Za-z]+', t)]
    if not ws or len(ws) > 9:
        return False
    a, b = K.vfirst[st], K.vlast[en]
    pool = set(K.words[a:b + 1])
    return sum(w in pool for w in ws) >= 0.5 * len(ws) and not re.match(r'^[A-Z"“]', t)


# ───────────────────────────── text of a section ─────────────────────────────
def clean_lines(sc, idxs, footnotes=True):
    """Drop page furniture and footnotes; return the lines with None for a paragraph break.
    Footnotes are set in smaller type, so their lines are longer than those of the text: a
    footnote is a run of long lines (or one long line opening with a footnote mark) ending at
    the foot of a page."""
    L = [sc.lines[li].strip() for li in idxs]
    n = len(L)
    norm = [re.sub(r'\s+', ' ', t) for t in L]
    furn = [is_furniture(t) for t in L]
    long_ = [len(t) >= 1.1 * sc.width + 1 and not furn[i] for i, t in enumerate(norm)]
    def nxt(i):
        j = i + 1
        while j < n and not L[j]:
            j += 1
        return j if j < n else None
    drop = [False] * n
    if footnotes:
        i = 0
        while i < n:
            k = nxt(i)
            marked = FOOTNOTE_RE.match(L[i]) or re.match(r'^[*♦†‡]', L[i])
            if (long_[i] and ((k is not None and long_[k]) or marked)) or (marked and k is not None and long_[k]):
                j = i
                while j < n:
                    if furn[j]:
                        break
                    if not L[j] or long_[j]:
                        j += 1
                        continue
                    k = nxt(j)
                    k2 = nxt(k) if k is not None else None
                    if k is None or furn[k] or long_[k] or (k2 is not None and long_[k2] and not furn[k]):
                        j += 1
                        continue
                    break
                for x in range(i, j):
                    drop[x] = True
                i = max(j, i + 1)
            else:
                i += 1
        # a line left between parts of a footnote, or between a footnote and the foot of the page
        for _ in range(2):
            for i in range(n):
                if drop[i] or furn[i] or not L[i]:
                    continue
                p = i - 1
                while p >= 0 and not L[p]:
                    p -= 1
                k = nxt(i)
                if p >= 0 and drop[p] and (k is None or drop[k] or furn[k]):
                    drop[i] = True
    out = []
    for i, t in enumerate(L):
        if drop[i] or furn[i]:
            if drop[i]:
                DROPPED.update(norm_word(w) for w in re.findall(r'[A-Za-z]+', t))
            continue
        out.append(t if t else None)
    return out

DROPPED = Counter()   # words of the footnotes removed from the base text of the current section


def join_para(ls):
    s = ''
    for l in ls:
        if not s:
            s = l
            continue
        m = re.search(r'([A-Za-z]+)\s*[-­]\s*$', s)
        m2 = re.match(r'([a-z]+)', l)
        if m and m2:
            a, b = m.group(1), m2.group(1)
            if known(a + b) or not (known(a) and known(b)):
                s = s[:m.start(1)] + a + l
            else:
                s = s[:m.end(1)] + '-' + l
        else:
            s = s.rstrip() + ' ' + l
    return s


def paragraphs(lines):
    paras, cur = [], []
    for l in lines + [None]:
        if l is None:
            if cur:
                paras.append(join_para(cur))
                cur = []
        else:
            cur.append(l)
    out = []
    for p in paras:
        p = re.sub(r'\s+', ' ', p).strip()
        if not p:
            continue
        # a paragraph broken by a page or column break
        if out and (not re.search(r'[.?!]\W{0,4}$', out[-1]) or re.match(r'^[a-z]', p)) and not NOTES_RE.match(p):
            out[-1] = join_para([out[-1], p])
        else:
            out.append(p)
    return out


TOK_RE = re.compile(r"[A-Za-zæœÆ]+(?:['’][A-Za-z]+)*|\S")
def tokens(paras):
    """[(kind, text, space_before)] with kind 'w' word, 'p' other, '¶' paragraph break."""
    out = []
    for n, p in enumerate(paras):
        if n:
            out.append(('¶', '¶', True))
        prev_end = None
        for m in TOK_RE.finditer(p):
            sp = prev_end is None or m.start() > prev_end
            kind = 'w' if re.match(r'[A-Za-zæœÆ]', m.group()) else 'p'
            out.append((kind, m.group(), sp))
            prev_end = m.end()
    return rejoin(out)


def rejoin(toks):
    """Join a word the OCR broke in two ("th-e", "saT, e", "w s") when only the joined form is a word."""
    out = []
    i = 0
    while i < len(toks):
        t = toks[i]
        if t[0] == 'w':
            j = i + 1
            if j < len(toks) and toks[j][0] == 'p' and toks[j][1] in "-,:’'.;" and j + 1 < len(toks) and toks[j + 1][0] == 'w':
                j += 1
            if j < len(toks) and toks[j][0] == 'w' and (j == i + 1 or True):
                a, b = t[1], toks[j][1]
                if (not is_known(a) or not is_known(b)) and is_known(a + b) and len(b) <= 4 and not b[:1].isupper():
                    out.append(('w', a + b, t[2]))
                    i = j + 1
                    continue
        out.append(t)
        i += 1
    return out


def section_text(sc, span, notes=True):
    """(exposition tokens, notes tokens) of one section in one scan."""
    cut = None
    for n, li in enumerate(span['lines']):
        l = sc.lines[li].strip()
        if l and NOTES_RE.match(l) and len(l) <= 60:
            cut = n
            break
    lines = span['lines']
    if cut is None and notes:
        # a heading read too badly to know: the notes begin with "1.—[…]"
        for n, li in enumerate(lines):
            if re.match(r'^\W{0,2}\d{1,2}\s*[.,]\s*[—–-]+\s*[\[{(|]', sc.lines[li].strip()):
                k = n - 1
                while k >= 0 and not sc.lines[lines[k]].strip():
                    k -= 1
                cut = k if k >= 0 and len(sc.lines[lines[k]].strip()) <= 45 else n - 1
                break
    expo = paragraphs(clean_lines(sc, lines[:cut] if cut is not None else lines))
    notes = paragraphs(clean_lines(sc, lines[cut + 1:], footnotes=False)) if cut is not None else []
    return tokens(expo), tokens(notes)


# ───────────────────────────── merging the scans ─────────────────────────────
def wkey(t):
    return '¶' if t[0] == '¶' else t[1].lower().replace('’', "'")

def freq(w):
    return vocab().get(w.lower().replace('’', "'").split("'")[0], 0)

def is_known(w):
    w = w.replace('’', "'")
    if "'" in w:
        return all(known(x) or x.lower() in ('s', 't', 'd', 'll', 've', 're') for x in w.split("'") if x)
    return known(w)

def like_case(src, w):
    if src[:1].isupper() and src[1:2].isupper() and len(src) > 1:
        return w.upper()
    if src[:1].isupper():
        return w[:1].upper() + w[1:]
    return w

def edit1(a, b):
    a, b = a.lower(), b.lower()
    if abs(len(a) - len(b)) > 2:
        return 9
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
        prev = cur
    return prev[-1]


STATS = Counter()
FIXES = Counter()
SECTION_TRI = set()
SEEN5 = set()   # KJV word trigrams of the passage of the section being merged

def merge(streams, base_dropped=None):
    """Merge one section's text from several scans (best first) into one token list. Text the
    base scan removed as a footnote is not put back from another scan."""
    streams = [s for s in streams if s is not None]
    base_dropped = base_dropped or Counter()
    if not streams:
        return []
    base = streams[0]
    nw = len(streams) - 1
    bidx = [i for i, t in enumerate(base) if t[0] != 'p']
    bkey = [wkey(base[i]) for i in bidx]
    one = defaultdict(Counter)        # base word → readings of the other scans
    spans = defaultdict(list)         # (b0, b1) → word lists offered for that base span
    ins = defaultdict(list)           # base word position → token lists the other scans have before it
    lacks = Counter()                 # base word → number of scans that lack it
    for w in streams[1:]:
        widx = [i for i, t in enumerate(w) if t[0] != 'p']
        wk = [wkey(w[i]) for i in widx]
        sm = difflib.SequenceMatcher(None, bkey, wk, autojunk=False)
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == 'equal':
                for d in range(i2 - i1):
                    one[i1 + d][w[widx[j1 + d]][1]] += 1
            elif tag == 'replace' and i2 - i1 == j2 - j1:
                for d in range(i2 - i1):
                    one[i1 + d][w[widx[j1 + d]][1]] += 1
            elif tag == 'replace':
                if i2 - i1 <= 4 and j2 - j1 <= 4:
                    spans[(i1, i2)].append([w[widx[j]][1] for j in range(j1, j2)])
                if j2 - j1 > i2 - i1 + 6:
                    ins[i2].append(w[widx[j1 + (i2 - i1)]: widx[j2 - 1] + 1])
                if i2 - i1 > j2 - j1 + 6:
                    for d in range(j2 - j1, i2 - i1):
                        lacks[i1 + d] += 1
            elif tag == 'insert':
                ins[i1].append(w[widx[j1]: widx[j2 - 1] + 1])
            elif tag == 'delete':
                for d in range(i1, i2):
                    lacks[d] += 1
    out = []
    pos = {b: n for n, b in enumerate(bidx)}
    SEEN5.clear()
    bw = [wkey(base[i]) for i in bidx if base[i][0] == 'w']
    SEEN5.update(tuple(bw[x:x + 5]) for x in range(len(bw) - 4))
    skip_until = -1
    def emit_insert(n):
        offers = ins.get(n)
        if not offers:
            return
        ws = offers[0]
        words = [t for t in ws if t[0] == 'w']
        if not words:
            return
        first = {wkey(t) for t in words}
        support = sum(1 for o in offers if len(first & {wkey(t) for t in o if t[0] == 'w'}) >= 0.5 * len(first))
        allknown = all(is_known(t[1]) for t in words)
        big = len(words) >= 12
        was_note = sum(1 for t in words if base_dropped.get(wkey(t).replace("'", ''), 0)) >= 0.7 * len(words)
        if big and n == len(bidx) and re.search(r'[.?!]\W{0,3}$', ''.join(t[1] for t in base[-3:])):
            return    # past the end of a complete text: the start of the notes or the next section
        ws_ = [norm_word(t[1]) for t in words]
        if big and len(ws_) > 3 and sum((ws_[x], ws_[x + 1], ws_[x + 2]) in SECTION_TRI for x in range(len(ws_) - 2)) > 0.5 * (len(ws_) - 2):
            return    # the printed passage, read out of place in another scan
        lead = n == 0 and len(words) <= 12 and bidx and base[bidx[0]][1][:1].islower()   # the base lost its first words
        if lead:
            # the reading with most real words, not running into the passage (a paragraph break)
            cand = [o for o in offers if not any(t[0] == '¶' for t in o)] or offers
            ws = max(cand, key=lambda o: sum(is_known(t[1]) for t in o if t[0] == 'w'))
            words = [t for t in ws if t[0] == 'w']
        if lead or (big and support * 2 >= nw and not was_note and sum(is_known(t[1]) for t in words) >= 0.85 * len(words)) or \
                (allknown and len(words) <= 4 and support * 2 >= nw) :
            if big:
                sh = {tuple(wkey(t) for t in words[x:x + 5]) for x in range(len(words) - 4)}
                if len(sh & SEEN5) > 0.4 * max(1, len(sh)):
                    return    # already in the text (offered by two scans at different places)
                SEEN5.update(sh)
            if big and os.environ.get('SHOW_INSERTS'):
                print('    insert:', ' '.join(t[1] for t in ws[:30]), '…' if len(ws) > 30 else '')
            out.extend(ws)
            STATS['inserted words'] += len(words)
    for i, t in enumerate(base):
        if t[0] == 'p':
            if i <= skip_until:
                continue
            out.append(t)
            continue
        n = pos[i]
        emit_insert(n)
        if i <= skip_until:
            continue
        if t[0] == '¶':
            out.append(t)
            continue
        # a run of base words that every other scan lacks
        if nw and lacks[n] == nw:
            m = n
            while m < len(bidx) and lacks[m] == nw:
                m += 1
            run = [base[bidx[x]][1] for x in range(n, m) if base[bidx[x]][0] == 'w']
            junk = sum(not is_known(w) for w in run) >= 0.5 * max(1, len(run))
            if (nw >= 2 and (len(run) <= 6 or junk)) or junk:
                STATS['dropped words'] += len(run)
                skip_until = bidx[m - 1]
                continue
        w = t[1]
        # a span the other scans read as a different number of words
        sp = next(((k, v) for k, v in spans.items() if k[0] == n), None)
        if sp:
            (b0, b1), offers = sp
            mine = [base[bidx[x]][1] for x in range(b0, b1)]
            good = [o for o in offers if all(is_known(x) for x in o)]
            if good and not all(is_known(x) for x in mine):
                for k, x in enumerate(good[0]):
                    out.append(('w', like_case(w, x) if k == 0 else x, True if k else t[2]))
                STATS['span fixes'] += 1
                skip_until = bidx[b1 - 1]
                continue
        rd = one.get(n, Counter())
        if is_known(w):
            same = lambda a, b: a.lower().replace('’', "'") == b.lower().replace('’', "'")
            alt = Counter()
            for x, c in rd.items():
                if not same(x, w) and is_known(x):
                    alt[x.lower().replace('’', "'")] += c
            alt = [(c, x) for x, c in alt.items()]
            if alt:
                c, x = max(alt)
                agree = sum(v for k, v in rd.items() if same(k, w))
                variant = w.lower().replace('u', '') == x.replace('u', '') or "'" in x or "'" in w.replace('’', "'")
                ok = edit1(w, x) <= 2 and not variant and freq(x) * 2 >= freq(w)
                if ok and ((c > agree + 1) or (c > agree and nw >= 2)):
                    w = like_case(t[1], x.lower() if not x[:1].isupper() or t[1][:1].isupper() else x)
                    STATS['real-word fixes'] += 1
                    if os.environ.get('SHOW_FIXES'):
                        FIXES[(t[1], w, nw)] += 1
        else:
            alt = Counter({x: c for x, c in rd.items() if is_known(x)})
            if alt:
                x = alt.most_common(1)[0][0]
                w = like_case(t[1], x.lower() if not (x[:1].isupper() and not t[1][:1].isupper() and x.lower() != x) else x)
                STATS['unknown fixed'] += 1
            else:
                STATS['unknown left'] += 1
        out.append(('w', w, t[2]))
    emit_insert(len(bidx))
    return out


# ───────────────────────────── rendering ─────────────────────────────
OCR_SUBS = [('tv', 'w'), ('iv', 'w'), ('vv', 'w'), ('li', 'h'), ('ii', 'u'), ('ii', 'n'), ('rn', 'm'), ('m', 'rn'), ('c', 'e'), ('e', 'c'),
            ('o', 'e'), ('e', 'o'), ('a', 'o'), ('o', 'a'), ('h', 'b'), ('b', 'h'), ('u', 'n'), ('n', 'u'), ('i', 'l'), ('l', 'i'),
            ('f', 's'), ('s', 'f'), ('1', 'l'), ('l', 't'), ('t', 'l'), ('0', 'o'), ('y', 'v'), ('v', 'y'), ('cl', 'd'), ('ri', 'n'),
            ('in', 'm'), ('k', 'h'), ('lc', 'k'), ('ni', 'm'), ('fi', 'h'), ('j', 'g'), ('g', 'q'), ('x', 'z'), ('I', 'l'), ('J', 'I'),
            ('S', 's'), ('Q', 'G'), ('G', 'C'), ('E', 'R'), ('B', 'R'), ('K', 'R'), ('Y', 'V'), ('U', 'O'), ('tli', 'th'), ('wli', 'wh'),
            ('aud', 'and'), ('se', 'æ'), ('ze', 'æ'), ('ee', 'æ'), ('sB', 'æ'), ('ae', 'æ'), ('a', 'æ'), ('i', 'r'), ('r', 'i'), ('t', 'f'), ('f', 't'), ('d', 'cl'), ('h', 'li'), ('e', 'a'), ('a', 'e'), ('n', 'r'), ('r', 'n')]
SHORT = {'hy': 'by', 'aud': 'and', 'iu': 'in', 'tbe': 'the', 'tlie': 'the', 'thai': 'that', 'lor': 'for', 'bv': 'by', 'ihey': 'they',
         'tne': 'the', 'tjie': 'the', 'thej': 'they', 'foi': 'for', 'ot': 'of', 'oi': 'of', 'ol': 'of', 'bnt': 'but', 'tbat': 'that',
         'bim': 'him', 'bis': 'his', 'liis': 'his', 'liim': 'him', 'aiid': 'and', 'anil': 'and', 'thau': 'than', 'tho': 'the', 'aa': 'as',
         'ia': 'is', 'mj': 'my', 'grod': 'god', 'ood': 'god', 'tbe': 'the', 'ftom': 'from', 'fiom': 'from', 'thej': 'they', 'tlie': 'the', 'ana': 'and', 'nnd': 'and', 'bo': 'be', 'yon': 'you', 'lie': None}

def repair(w):
    """One confusable-letter substitution that turns an unknown word into a common one."""
    if is_known(w) or len(w) < 2:
        return w
    lw = w.lower()
    if lw in SHORT:
        r = SHORT[lw]
        return like_case(w, r) if r else w
    if len(w) < 3:
        return w
    cands = Counter()
    for a, b in OCR_SUBS:
        i = w.find(a)
        while i >= 0:
            c = w[:i] + b + w[i + len(a):]
            if freq(c) >= (3 if 'æ' in c else 10):
                cands[c.lower()] = freq(c)
            i = w.find(a, i + 1)
    if not cands:
        return w
    ranked = cands.most_common(2)
    if len(ranked) > 1 and ranked[1][1] * 3 > ranked[0][1]:
        return w
    STATS['letter repairs'] += 1
    return like_case(w, ranked[0][0])


def render(toks):
    """Token list → paragraph strings, with typographic quotes and tidy punctuation."""
    paras, cur = [], ''
    for kind, text, sp in toks:
        if kind == '¶':
            if cur.strip():
                paras.append(cur)
            cur = ''
            continue
        if kind == 'w':
            text = repair(text)
        cur += (' ' if sp and cur else '') + text
    if cur.strip():
        paras.append(cur)
    return [tidy(p) for p in paras if tidy(p)]


def tidy(s):
    s = s.replace('/\'', '"').replace("''", '"').replace(',,', ',').replace('„', '"')
    s = re.sub(r'(?<=[\w.,;:!?\u201d\u2019"\')])\s*[*\u2020\u2021\u00a7]+(?=\s|$|["\u201d,.;:)])', '', s)          # footnote marks
    s = re.sub(r'[’\'/]\*[’\']?|/[’\']', '”', s)
    s = s.replace('*', '')
    s = re.sub(r'[|\\{}<>■^~_•]', ' ', s)
    s = re.sub(r'\[\s*', '[', s)
    s = re.sub(r'\s+([,.;:!?)\]])', r'\1', s)
    s = re.sub(r'\(\s+', '(', s)
    s = re.sub(r'\s*—\s*', '—', s)
    s = re.sub(r'\s*-\s*-\s*', '—', s)
    s = re.sub(r'(?<=[a-z])\s*-\s+(?=[a-z])', '', s)   # "ne- cessary" left by a line break
    s = re.sub(r'\.\s*\.\s*\.', '...', s)
    s = re.sub(r'(?<=[a-z]) P(?=\s+[A-Z“"]|$)', '?', s)        # a misread question mark
    s = re.sub(r'\bZacch(?:æ|ae|ee|e|se|ze|sB|a|ce|œ)us\b', 'Zacchæus', s)
    s = re.sub(r'(?<![A-Za-z])(?:dc|Sc|fcc|fc|&e|<fec|<fcc|ifec|ifcc|&o|cfec)\.', '&c.', s)
    # quotation marks
    s = re.sub(r'(^|[\s(\[—])["“]\s*', lambda m: m.group(1) + '“', s)
    s = re.sub(r'\s*["”](?=[\s,.;:!?)\]—]|$)', '”', s)
    s = s.replace('"', '”')
    s = balance_quotes(s)
    s = re.sub(r"(^|[\s(\[—“])['‘]\s*(?=\w)", lambda m: m.group(1) + '‘', s)
    s = s.replace("'", '’')
    s = re.sub(r'([,;:])(?=[A-Za-z“])', r'\1 ', s)
    s = re.sub(r'\s{2,}', ' ', s).strip()
    s = re.sub(r'^[-–—,.;:]+\s*(?=[A-Z“])', '', s)
    if re.fullmatch(r'[\W\d]*', s):
        return ''
    return s


def balance_quotes(s):
    """Double quotation marks alternate: an opening mark where one is already open, set just
    after a word ("the word “is”), is a closing mark misplaced by the OCR."""
    out = []
    is_open = False
    last_open = -999
    i = 0
    while i < len(s):
        ch = s[i]
        if ch in '“”':
            prev = s[i - 1] if i else ' '
            nxt = s[i + 1] if i + 1 < len(s) else ' '
            if ch == '“' and is_open and prev == ' ' and nxt.isalpha() and 0 < len(out) - last_open < 400:
                # “word “is → “word” is
                while out and out[-1] == ' ':
                    out.pop()
                out.append('” ')
                is_open = False
                i += 1
                continue
            if ch == '“':
                is_open, last_open = True, len(out)
            else:
                is_open = False
        out.append(ch)
        i += 1
    return ''.join(out)


# ───────────────────────────── notes ─────────────────────────────
def split_notes(paras, st, en, K):
    """Notes paragraphs → {(chapter, verse): [paragraph, …]}. A note starts with its verse number
    and the words it explains in brackets ("5.—[In the days of Herod.] …"); the verse is taken
    from the number (often misread: "38.—" for 3, "%—" for 2) and the quoted words together. A
    paragraph without a number or bracket continues the note before it."""
    verses = []
    cv = st
    while True:
        verses.append(cv)
        if cv == en:
            break
        cv = vnext(cv, K.counts)
    out = defaultdict(list)
    cur = st
    for p in paras:
        p = re.sub(r'^[^\w\[“‘]{1,3}\s*(?=[A-Z][^\]]{2,60}\])', '[', p)      # a lost opening bracket
        p = re.sub(r',\s*d[oc]\.?\s*\]', ', &c.]', p)
        m = re.match(r'^\W{0,2}([0-9IlSOo%]{1,3}(?:\s*[,&]\s*[0-9IlSOo]{1,3})?)\s*[.,]?\s*[—–-]+\s*', p) \
            or re.match(r'^\W{0,2}(\d{1,3})\s*\.\s*(?=[\[{(“‘])', p)
        num = m.group(1) if m else None
        rest = p[m.end():] if m else p
        opened = re.match(r'^\s*[\[{(|“‘"\\]\s*', rest)
        lemma = None
        if m or opened:
            body = rest[opened.end():] if opened else rest
            close = re.search(r'[\]}|]', body[:140])
            if close and len(body[:close.start()].split()) <= 16:
                lemma, after = body[:close.start()].strip(), body[close.end():].strip()
            else:
                dot = re.search(r'[.?!]\s|\.\)\s?|[.!?,]?[’”]\)?\s|\)\s', body[:120])
                if dot and len(body[:dot.start()].split()) <= 12:
                    lemma, after = body[:dot.start() + 1].strip(), body[dot.end():].strip()
            if lemma is not None:
                lemma = lemma.strip(' .,;:’”\'"')
                target = note_verse(num, lemma, verses, cur, K)
                if target:
                    cur = target
                if target or m:
                    p = '[' + lemma + ('' if re.search(r'[.?!]$', lemma) else '.') + '] ' + after
        out[cur].append(tidy(p))
    return out


def note_verse(num, lemma, verses, cur, K):
    """The verse a note belongs to, from its (OCR'd) number and the words it quotes."""
    later = [v for v in verses if K.g(v) >= K.g(cur)]
    exact, near = set(), set()
    if num:
        first = re.split(r'[,&]', num)[0].strip()
        d = first.translate(str.maketrans({'I': '1', 'l': '1', 'S': '8', 'O': '0', 'o': '0', '%': '2'}))
        if d.isdigit():
            exact.add(int(d))
            for i in range(len(d)):                       # a digit too many ("38" for 3)
                if len(d) > 1 and d[:i] + d[i + 1:]:
                    near.add(int(d[:i] + d[i + 1:]))
            for a, b in (('8', '3'), ('3', '8'), ('6', '5'), ('5', '6'), ('1', '7'), ('7', '1'), ('0', '9'), ('9', '0'), ('4', '1')):
                for i, ch in enumerate(d):
                    if ch == a:
                        near.add(int(d[:i] + b + d[i + 1:]))
    lw = [norm_word(w) for w in re.findall(r'[A-Za-zæ]+', lemma or '')]
    def lscore(v):
        if not lw:
            return 0
        vw = K.words[K.vfirst[v]:K.vlast[v] + 1]
        hit = sum(w in vw for w in lw) / len(lw)
        s = ' ' + ' '.join(vw) + ' '
        pairs = sum(1 for x in range(len(lw) - 1) if f' {lw[x]} {lw[x + 1]} ' in s)
        return hit + (0.3 if len(lw) > 1 and pairs >= len(lw) - 1 else 0)
    best, bs = None, 0
    for v in later:
        sc = lscore(v) + (1.0 if v[1] in exact else 0.5 if v[1] in near else 0) - 0.01 * (K.g(v) - K.g(cur))
        if sc > bs:
            best, bs = v, sc
    return best if bs >= 0.6 else None


# ───────────────────────────── main ─────────────────────────────
def build_book(book):
    K = Kjv(book)
    entries = []
    report = []
    for vol in VOLUMES[book]:
        scans = [Scan(x, K, vol['chapters']) for x in vol['scans']]
        secs = consensus(scans, K)
        spans = [section_spans(sc, secs, K) for sc in scans]
        print(f"  {vol['name']}: {len(secs)} sections from {len(scans)} scans")
        prev = None
        for n, (st, en) in enumerate(secs):
            if prev and vnext(prev, K.counts) != st:
                report.append(f"{book} {vol['name']}: after {prev[0]}:{prev[1]} the next section starts at {st[0]}:{st[1]}")
            prev = en
            kw = K.words[K.vfirst[st]:K.vlast[en] + 1]
            SECTION_TRI.clear()
            SECTION_TRI.update(zip(kw, kw[1:], kw[2:]))
            texts = []
            base_dropped = None
            for sc, sp in zip(scans, spans):
                DROPPED.clear()
                texts.append(section_text(sc, sp[n], book != 'MRK') if sp[n] else None)
                if texts[-1] and base_dropped is None:
                    base_dropped = Counter(DROPPED)
            have = [sc.id for sc, t in zip(scans, texts) if t]
            if len(have) < 2:
                report.append(f"{book} {st[0]}:{st[1]}–{en[0]}:{en[1]}: text from {len(have)} scan(s) {have}")
            expo = render(merge([t[0] for t in texts if t], base_dropped))
            notes_toks = merge([t[1] for t in texts if t and t[1]])
            if not expo:
                report.append(f"{book} {st[0]}:{st[1]}–{en[0]}:{en[1]}: no text")
                continue
            e = {'chapter': st[0], 'verse': st[1]}
            if en != st:
                if en[0] != st[0]:
                    e['endChapter'] = en[0]
                e['endVerse'] = en[1]
            if en[0] != st[0]:
                e['title'] = f'Verses {st[0]}:{st[1]}–{en[0]}:{en[1]}'
            elif en != st:
                e['title'] = f'Verses {st[1]}–{en[1]}'
            else:
                e['title'] = f'Verse {st[1]}'
            e['blocks'] = expo
            entries.append((K.g(st), 0, e))
            if notes_toks:
                if os.environ.get('DUMP_NOTES'):
                    with open(os.environ['DUMP_NOTES'], 'a', encoding='utf-8') as f:
                        f.write(f'## {st} {en}\n' + '\n'.join(render(notes_toks)) + '\n')
                for cv, ps in split_notes(render(notes_toks), st, en, K).items():
                    ps = [x for x in ps if x]
                    if ps:
                        entries.append((K.g(cv), 1, {'chapter': cv[0], 'verse': cv[1], 'title': f'Notes — v. {cv[1]}', 'blocks': ps}))
    entries.sort(key=lambda x: (x[0], x[1]))
    # notes for the same verse from two sections (a shared verse) are joined
    out = []
    for g, kind, e in entries:
        if kind == 1 and out and out[-1].get('title') == e['title'] and (out[-1]['chapter'], out[-1]['verse']) == (e['chapter'], e['verse']):
            out[-1]['blocks'] += e['blocks']
            continue
        out.append(e)
    return out, report


def validate(book, entries):
    K = Kjv(book)
    problems = []
    last = (0, 0)
    for e in entries:
        c, v = e['chapter'], e['verse']
        if not (1 <= c <= len(K.counts) and 1 <= v <= K.counts[c - 1]):
            problems.append(f'bad verse {c}:{v}')
        if 'endVerse' in e:
            ec = e.get('endChapter', c)
            if not (1 <= ec <= len(K.counts) and 1 <= e['endVerse'] <= K.counts[ec - 1]) or (ec, e['endVerse']) <= (c, v):
                problems.append(f"bad end {c}:{v}–{ec}:{e['endVerse']}")
        if (c, v) < last:
            problems.append(f'unsorted at {c}:{v}')
        last = (c, v)
        if not e['blocks'] or any(not (b if isinstance(b, str) else b.get('text')) for b in e['blocks']):
            problems.append(f'empty block at {c}:{v}')
    return problems


def quality(entries):
    words = unknown = 0
    unk = Counter()
    for e in entries:
        for b in e['blocks']:
            txt = b if isinstance(b, str) else b['text']
            txt = re.sub(r'&c\b', '', txt)
            for w in re.findall(r"[A-Za-zæœÆ]+(?:['’][A-Za-z]+)*", txt):
                words += 1
                if re.fullmatch(r'[ivxlc]+|[A-Z]', w) or w in ('v', 'vv', 'ver', 'ch', 'chap', 'p', 'pp', 'ff', 'vol', 'Matt', 'Jer'):
                    continue    # references: "v. 5", "Matt. xii. 3"
                if not is_known(w):
                    unknown += 1
                    unk[w] += 1
    return words, unknown, unk


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    summary = {}
    for book in ONLY:
        print(f'\n{book}')
        STATS.clear()
        entries, report = build_book(book)
        problems = validate(book, entries)
        for p in problems:
            print('  ! ' + p)
        words, unknown, unk = quality(entries)
        cmt = {'book': book, 'intro': [], 'entries': entries}
        js = json.dumps(cmt, ensure_ascii=False)
        with open(os.path.join(OUT_DIR, f'{book}.cmt'), 'w', encoding='utf-8') as f:
            f.write(js + '\n')
        nsec = sum(1 for e in entries if not e['title'].startswith('Notes'))
        print(f'  → {book}.cmt: {nsec} passages, {len(entries) - nsec} note entries, {len(js.encode()) // 1024} KB')
        print(f'  {words} words, {unknown} not in the vocabulary ({100 * unknown / max(1, words):.2f}%)')
        print('  ' + ', '.join(f'{k}: {v}' for k, v in sorted(STATS.items())))
        for r in report:
            print('  · ' + r)
        if FIXES:
            print('  real-word fixes: ' + ', '.join(f'{a}>{b}/{n} {c}' for (a, b, n), c in FIXES.most_common(150)))
            FIXES.clear()
        if REPORT:
            print('  most frequent unknown words: ' + ', '.join(f'{w} {c}' for w, c in unk.most_common(80)))
        summary[book] = (nsec, len(entries) - nsec)
    update_meta()


def update_meta():
    p = os.path.join(OUT_DIR, 'meta.json')
    meta = read_json(p) if os.path.exists(p) else {}
    books = [b for b in ('MAT', 'MRK', 'LUK', 'JHN') if os.path.exists(os.path.join(OUT_DIR, f'{b}.cmt'))]
    meta.update({
        'id': 'ryle', 'title': 'Expository Thoughts on the Gospels', 'shortTitle': 'J. C. Ryle', 'author': 'J. C. Ryle', 'year': 1856,
        'description': META_DESCRIPTION,
        'source': meta.get('source', 'https://www.ccel.org/ccel/ryle/matthew.html'), 'license': 'public-domain', 'books': books,
    })
    with open(p, 'w', encoding='utf-8') as f:
        f.write(json.dumps(meta, ensure_ascii=False, indent=2) + '\n')


META_DESCRIPTION = ('Ryle’s plain, practical expositions "for family and private use", passage by passage, drawing out a few searching '
                    'lessons from each portion of the Gospels, with his verse-by-verse explanatory notes on Luke and John. Matthew (1856) '
                    'from the 1860 Carter edition; Mark (1857), Luke (1858–59) and John (1865–73) transcribed from scans of 19th-century '
                    'printings, each checked against other scans. Mark’s footnotes are omitted; expect occasional OCR misreadings.')

if __name__ == '__main__':
    main()
