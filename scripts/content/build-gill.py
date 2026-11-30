#!/usr/bin/env python3
"""
build-gill.py — John Gill's "Exposition of the Old and New Testaments" (1746–1766) as a
verse-keyed commentary (content/commentaries/gill/), built from archive.org scans of the
ORIGINAL 18th-century printings. Nothing here comes from the modernised Online Bible /
SWORD edition (© Larry Pierce) or the web copies derived from it.

Sources (archive.org, public-domain scans; we use the OCR word boxes in *_djvu.xml):

  New Testament
    primary    bim_eighteenth-century_an-exposition-of-the-new_1746_1 / _2 / _3
               (first edition, London 1746–48, 3 vols)
    secondary  bim_eighteenth-century_an-exposition-of-the-new_1774_1 / _2 / _3 / _4,
               bim_eighteenth-century_an-exposition-of-the-new_bible-nt-english-a_1776_5
               (second edition, London 1774–76, 5 vols)
    tertiary   expositionofnewt0003john (London: Mathews & Leigh 1809–11, vol. 3, Gal.–Rev.)
               bim_eighteenth-century_an-exposition-of-the-rev_1776 (Revelation, 1776)

  Old Testament (see GROUPS below; all London printings for the author, sold by G. Keith)
    Genesis–Kings, Chronicles–Song   bim_eighteenth-century_an-exposition-of-the-old_1765_1.._4 (1763–66)
                                     + expositionofoldt0002gill / 0003gill (Graduate Theological Union copies)
    Prophets                         expositionofbook0001gill / 0002gill (GTU copies, 1757–58) leading,
                                     + bim_eighteenth-century_an-exposition-of-the-boo_1758_1 / _2
    1 and 2 Chronicles are not written: Gill passes over many of their chapters with a reference to
    Samuel and Kings, and the chapters cannot be told apart reliably.

How it works
  1. Each scan's word boxes are re-flowed into reading order (two columns per page, skew
     tolerant), dropping running heads, signatures and the footnote block of each column.
  2. The scans of different printings are aligned word by word (unique 4-gram anchors +
     difflib between anchors). Where the primary scan has a hole (lines lost by the OCR) the
     other printing's words fill it; where two readings differ the one that is a real word
     (lexicon built from the KJV, the other public-domain commentaries in content/ and the
     1809 printing) wins.
  3. "Ver. N." headings are located and identified by matching Gill's quoted lemma against
     the KJV (so OCR'd verse numbers like "Ver. 2g." still land on the right verse); the
     lemma itself is replaced by the KJV words. Chapter summaries become verse 0, book
     prefaces become `intro`.
     Where two scans of a volume exist the book is built twice, each scan leading in turn, and the
     reading of each chapter that found more of Gill's verse notes is kept ('both').
  4. A last pass fixes frequent misreadings that are never real words (italic J read as F: Fesus,
     Fews; the ct ligature read as &; 'tlie'; Roman numerals with I for l).
     Long s is printed as s; otherwise Gill's 18th-century spelling is kept. Footnotes
     (mostly rabbinic references) are dropped, as is OCR garbage from Hebrew/Greek type.

Usage (python3 -I so nothing is imported from the download directory):
  python3 -I scripts/content/build-gill.py [--raw DIR] [--only NT|OT|MAT,JHN,...] [--reuse]
  (--out/--write-all/--swap are for trial runs; --repolish GROUP:BOOK+BOOK re-runs the last pass)
Downloads go to --raw (default: .cache/gill). OCR text always contains some errors.
"""
import argparse, bisect, collections, glob, json, os, re, statistics, subprocess, sys
from difflib import SequenceMatcher
from xml.etree.ElementTree import iterparse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'content', 'commentaries', 'gill')
KJV_DIR = os.path.join(ROOT, 'content', 'bible', 'kjv', 'books')

NT_BOOKS = 'MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split()
OT_BOOKS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split()
BIM = 'bim_eighteenth-century_an-exposition-of-the-'
GROUPS = [
    {'name': 'NT', 'books': NT_BOOKS,
     'primary': [BIM + 'new_1746_1', BIM + 'new_1746_2', BIM + 'new_1746_3'],
     'secondary': [[BIM + 'new_1774_1', BIM + 'new_1774_2', BIM + 'new_1774_3', BIM + 'new_1774_4',
                    BIM + 'new_bible-nt-english-a_1776_5'],
                   ['expositionofnewt0003john'],
                   [BIM + 'rev_1776']]},
]
OLD = BIM + 'old_1765_'
PROPH = BIM + 'boo_1758_'
GROUPS += [
    # Exposition of the Old Testament (London 1763–66, 4 vols) and of the Prophets (1757–58, 2 vols)
    # 'both': build twice, each scan leading in turn, and keep the better reading of each chapter
    {'name': 'OT3', 'books': '1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG'.split(), 'both': True,
     'primary': [OLD + '3', OLD + '4'], 'secondary': [['expositionofoldt0003gill']]},
    # the Prophets: the Graduate Theological Union scans read better than the microfilm, so they lead
    {'name': 'PR1', 'books': 'ISA JER LAM'.split(),
     'primary': ['expositionofbook0001gill'], 'secondary': [[PROPH + '1']]},
    {'name': 'OT1', 'books': 'GEN EXO LEV NUM'.split(), 'primary': [OLD + '1'], 'secondary': []},
    {'name': 'OT2', 'books': 'DEU JOS JDG RUT 1SA 2SA 1KI 2KI'.split(),
     'primary': [OLD + '2'], 'secondary': [['expositionofoldt0002gill']], 'both': True},
    {'name': 'PR2', 'books': 'EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split(),
     'primary': ['expositionofbook0002gill'], 'secondary': [[PROPH + '2']]},
]
CLEAN_LEX_EXTRA = ['expositionofnewt0003john']   # modern-type printing used for the lexicon

# ----------------------------------------------------------------------------- download
def ensure_pages(raw, ident):
    """Download <ident>_djvu.xml and reduce it to compact page/word JSON."""
    pj = os.path.join(raw, 'pages', ident + '.json')
    if os.path.exists(pj):
        return pj
    os.makedirs(os.path.join(raw, 'xml'), exist_ok=True)
    os.makedirs(os.path.join(raw, 'pages'), exist_ok=True)
    xml = os.path.join(raw, 'xml', ident + '.xml')
    if not os.path.exists(xml):
        url = f'https://archive.org/download/{ident}/{ident}_djvu.xml'
        print('download', url, file=sys.stderr)
        subprocess.run(['curl', '-sSfL', '--retry', '3', '-o', xml + '.part', url], check=True)
        os.replace(xml + '.part', xml)
    pages = []
    for ev, el in iterparse(xml, events=('end',)):
        if el.tag == 'OBJECT':
            words = []
            for w in el.iter('WORD'):
                c = w.get('coords').split(',')
                l, b, r, t = map(int, c[:4])
                words.append([l, t, r, b, int(w.get('x-confidence') or 0), w.text or ''])
            pages.append({'w': int(el.get('width')), 'h': int(el.get('height')), 'words': words})
            el.clear()
    json.dump(pages, open(pj, 'w'), separators=(',', ':'), ensure_ascii=False)
    return pj

def ensure_text(raw, ident):
    p = os.path.join(raw, 'txt', ident + '.txt')
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        url = f'https://archive.org/download/{ident}/{ident}_djvu.txt'
        subprocess.run(['curl', '-sSfL', '--retry', '3', '-o', p + '.part', url], check=True)
        os.replace(p + '.part', p)
    return p

# ----------------------------------------------------------------------------- page layout
ALPHA = re.compile(r'[A-Za-zſ]')
def med(xs, d=0):
    xs = list(xs)
    return statistics.median(xs) if xs else d

def page_lines(pg):
    """Reflow a page's words into lines in reading order. Returns items [(col, line)]."""
    W = pg['w']
    words = []
    for w in pg['words']:
        if not w[5].strip(): continue
        parts = [x for x in w[5].split('|')]
        if len(parts) > 1 and w[0] < 0.62 * W and w[2] > 0.38 * W and sum(1 for x in parts if x.strip()) >= 2:
            # a word box the OCR ran across the column rule ('the|looking'): split it at the rule
            tot = sum(len(x) for x in parts) + len(parts) - 1; x0 = w[0]; span = w[2] - w[0]
            for x in parts:
                x1 = x0 + span * len(x) / max(1, tot)
                if x.strip(): words.append([int(x0), w[1], int(x1), w[3], w[4], x])
                x0 = x1 + span / max(1, tot)
        else:
            words.append(w)
    good = [w for w in words if ALPHA.search(w[5]) and w[4] >= 50 and len(w[5]) >= 3]
    if len(good) < 20:
        return None
    H = med(w[3] - w[1] for w in good)
    nb = 400
    ys = sorted((w[1] + w[3]) / 2 for w in good)
    y0, y1 = ys[0], ys[-1]
    sh = max(10 * H, (y1 - y0) / 8)
    pts = []; nstrip = 0; y = y0
    while y < y1:
        sw = [w for w in good if y <= (w[1] + w[3]) / 2 < y + sh]
        y += sh
        if len(sw) < 15:
            continue
        nstrip += 1
        cov = [0] * nb
        for w in sw:
            for i in range(max(0, int(w[0] * nb / W)), min(nb - 1, int(w[2] * nb / W)) + 1):
                cov[i] += 1
        lo, hi = int(nb * 0.33), int(nb * 0.67)
        m = min(cov[lo:hi]); mid = sorted(cov[lo:hi])[(hi - lo) // 2]
        if mid > 0 and m <= 0.5 * mid:
            run = [i for i in range(lo, hi) if cov[i] == m]
            pts.append((y - sh / 2, (run[len(run) // 2] + 0.5) * W / nb, m <= 0.3 * mid))
    # two columns: a clear gutter in most strips, or a fainter one (words the OCR ran across the
    # rule) that sits in the same place down the page -- a single column has only stray rivers
    strict = [p for p in pts if p[2]]
    twocol = False
    if nstrip and len(strict) >= max(1, nstrip * 0.5):
        twocol = True; pts = strict
    elif nstrip and len(pts) >= max(1, nstrip * 0.5):
        gxs = sorted(p[1] for p in pts); g0 = gxs[len(gxs) // 2]
        if sum(1 for p in pts if abs(p[1] - g0) < 0.04 * W) >= max(1, nstrip * 0.5):
            twocol = True
    if twocol:
        gxs = sorted(p[1] for p in pts); gmed = gxs[len(gxs) // 2]
        pts = [p[:2] for p in pts if abs(p[1] - gmed) < 0.04 * W] or [(0, gmed)]
        if len(pts) >= 3:
            n = len(pts); my = sum(p[0] for p in pts) / n; mx = sum(p[1] for p in pts) / n
            vy = sum((p[0] - my) ** 2 for p in pts)
            b = sum((p[0] - my) * (p[1] - mx) for p in pts) / vy if vy else 0
            if abs(b) > 0.05: b = 0
            gfun = lambda yy: mx + b * (yy - my)
        else:
            gfun = lambda yy: gmed
    else:
        gfun = lambda yy: W / 2

    def cluster(ws):
        ws = sorted(ws, key=lambda w: (w[1] + w[3]) / 2)
        lines = []
        for w in ws:
            yc = (w[1] + w[3]) / 2
            if lines and abs(yc - lines[-1]['yc']) < 0.45 * H:
                L = lines[-1]; L['ws'].append(w); L['yc'] = med((x[1] + x[3]) / 2 for x in L['ws'])
            else:
                lines.append({'yc': yc, 'ws': [w]})
        for L in lines:
            L['ws'].sort(key=lambda w: w[0])
            L['x0'] = min(w[0] for w in L['ws']); L['x1'] = max(w[2] for w in L['ws'])
            L['text'] = ' '.join(w[5] for w in L['ws'])
        return lines

    # drop marginal notes (dates such as 'Anno Dom. 30' printed in the outer margin)
    x0a = sorted(w[0] for w in good); x1a = sorted(w[2] for w in good)
    lm = x0a[len(x0a) // 50]; rm = x1a[-1 - len(x1a) // 50]
    words = [w for w in words if w[2] > lm - 0.5 * H and w[0] < rm + 0.5 * H]
    if not twocol:
        return {'H': H, 'items': [('M', L) for L in cluster(words)]}
    words = [w for w in words if (w[3] - w[1]) < 3 * H]          # drop tall smears (edge noise)
    g2 = [w for w in good if (w[3] - w[1]) < 2 * H and len(w[5]) >= 3]
    x0s = sorted(w[0] for w in g2); x1s = sorted(w[2] for w in g2)
    cl = x0s[len(x0s) // 20]; cr = x1s[-1 - len(x1s) // 20]
    spanY = []
    for row in cluster([w for w in words if len(ALPHA.findall(w[5])) >= 2 and w[4] >= 25]):
        ws = row['ws']; yc = row['yc']; g = gfun(yc)
        left = [w for w in ws if (w[0] + w[2]) / 2 < g]; right = [w for w in ws if (w[0] + w[2]) / 2 >= g]
        cross = [w for w in ws if w[0] < g - 0.02 * W and w[2] > g + 0.02 * W and w[4] >= 60]
        if not cross and not (left and right):
            continue
        rx0 = row['x0']; rx1 = row['x1']
        rh = med([w[3] - w[1] for w in ws])
        centered = abs((rx0 + rx1) / 2 - (cl + cr) / 2) < 2.5 * H and (rx1 - rx0) < 0.85 * (cr - cl) \
            and rx0 > cl + 2 * H and rx1 < cr - 2 * H
        if (rh > 1.35 * H and cross) or centered:
            spanY.append(yc)
    S = []; Lw = []; Rw = []
    for w in words:
        yc = (w[1] + w[3]) / 2
        if any(abs(yc - y) < 0.5 * H for y in spanY): S.append(w)
        elif (w[0] + w[2]) / 2 < gfun(yc): Lw.append(w)
        else: Rw.append(w)
    Sl = cluster(S); Ll = cluster(Lw); Rl = cluster(Rw)
    # a blank band across both columns (a 'CHAP. III.' heading the OCR read only as noise) also
    # ends the columns above it: read left-above, right-above, then on below the band
    def gaps(ls):
        ys = [L['yc'] for L in ls if sum(1 for w in L['ws'] if w[4] >= 50 and len(ALPHA.findall(w[5])) >= 3) >= 2]
        return [(a, b) for a, b in zip(ys, ys[1:]) if b - a >= 2.5 * H]
    breaks = []
    for a1, b1 in gaps(Ll):
        for a2, b2 in gaps(Rl):
            lo, hi = max(a1, a2), min(b1, b2)
            if hi - lo >= 1.5 * H and not any(lo <= L['yc'] <= hi for L in Sl):
                breaks.append((lo + hi) / 2)
    bounds = sorted([(L['yc'], L) for L in Sl] + [(y, None) for y in breaks], key=lambda x: x[0])
    bounds = [(-1e9, None)] + bounds + [(1e9, None)]
    items = []
    for i in range(len(bounds) - 1):
        a, b = bounds[i][0], bounds[i + 1][0]
        if bounds[i][1] is not None: items.append(('S', bounds[i][1]))
        items += [('L', L) for L in Ll if a < L['yc'] <= b]
        items += [('R', L) for L in Rl if a < L['yc'] <= b]
    return {'H': H, 'items': items}

# ----------------------------------------------------------------------------- line records
FOOT = re.compile(r'\b(fol|p|c|l|ib|ibid|vid|sect|cap|col|ch|lib|v|ver|tom|apud|in)\.\s*[\dIVXLivxl]|\bfol\b|\bIbid\b|\bVid\b|'
                  r'\bT\. ?Bab\b|\bApud\b|\bHilch\b|\bMaimon\b|\bRabba\b|\bZohar\b|\bTargum\b|\bin loc\b|\bcol\.|\bp\.\s*\d', re.I)
HDR_CHAP = re.compile(r'^\W{0,3}C\s?H\s?A\s?P\s?[.,:]?\s*[IVXLCivxlc1]+\b')

def goodword(w):
    t = w[5]; n = len(ALPHA.findall(t))
    return w[4] >= 50 and n >= 2 and n >= 0.6 * len(t.strip('.,;:!?()[]\'"“”‘’-'))

def page_records(pg, pi):
    r = page_lines(pg)
    if not r:
        return []
    H = r['H']; items = r['items']
    for k, L in items:
        g = [w for w in L['ws'] if goodword(w)]
        L['ngood'] = len(g)
        L['junk'] = len(g) == 0 or (len(L['ws']) >= 4 and len(g) < 0.4 * len(L['ws']))
        L['gx0'] = g[0][0] if g else L['x0']
    cols = {}
    for k, L in items:
        cols.setdefault(k, []).append(L)
    body = [L for k, L in items if not L['junk'] and L['ngood'] >= 4]
    if not body:
        return []
    top = min(L['yc'] for L in body)
    info = {}
    for k, ls in cols.items():
        bl = [L for L in ls if not L['junk']]
        ys = [L['yc'] for L in bl]
        diffs = [b - a for a, b in zip(ys, ys[1:]) if b - a > 0.5 * H]
        P = min(med(diffs, 1.2 * H) if diffs else 1.2 * H, 1.6 * H)
        full = [L for L in bl if L['ngood'] >= 4]
        margin = med([L['gx0'] for L in full], bl[0]['gx0'] if bl else 0)
        rmargin = med([L['x1'] for L in full], 0)
        fstart = None
        if bl:
            lowY = top + 0.45 * (max(ys) - top)
            for i in range(len(ls) - 1, 0, -1):
                if ls[i]['yc'] < lowY: break
                if not (ls[i]['junk'] or ls[i]['yc'] - ls[i - 1]['yc'] >= 1.7 * P):
                    continue
                rest = [L for L in ls[i:] if not L['junk']]
                if not rest:
                    fstart = ls[i]['yc']; continue
                if sum(1 for L in rest if FOOT.search(L['text'])) / len(rest) >= 0.34:
                    fstart = ls[i]['yc']
                else:
                    break
        info[k] = (P, margin, rmargin, fstart)
    out = []; prev = {}
    for k, L in items:
        P, margin, rmargin, fstart = info[k]
        if L['yc'] < top - 0.4 * H:
            if not (HDR_CHAP.search(L['text']) and not re.search(r'\b(ver|v)\b\.?\s*\d', L['text'], re.I)):
                continue
        if fstart is not None and L['yc'] >= fstart - 0.2 * H:
            continue
        pv = prev.get(k)
        out.append({'page': pi, 'col': k, 'junk': L['junk'],
                    'words': [(w[5], w[4]) for w in L['ws']],
                    'indent': (L['gx0'] - margin) / H,
                    'short': (rmargin - L['x1']) / H > 2.0,
                    'gap': bool(pv is not None and L['yc'] - pv >= 1.7 * P)})
        prev[k] = L['yc']
    return out

# ----------------------------------------------------------------------------- token stream
QUOTE_START = re.compile(r'^(«|»|„|“|”|"|\'|‘|’|<<?|cc|ce|ec|e|c|66|6|©|\*|\||&|\(|\)|-|—|_|\.|,|;|:|ü|Ü|‚)+$')
SYMONLY = re.compile(r'^[^A-Za-z0-9ſ&]+$')

FB_WORDS = re.compile(r'^(?:Mr|Mrs|Rev|Esq|Dr|Capt|Mess|Miſs|Miss)\W*$')
def is_front_back(txt):
    """title pages, subscriber lists, errata and booksellers' lists at either end of a volume"""
    ws = txt.split()
    if len(ws) < 30: return False
    names = sum(1 for w in ws if FB_WORDS.match(w))
    return names >= 0.06 * len(ws) or bool(re.search(r'correct thus|ERRATA|SUBSCRIBERS|Subſcribers|SUBSCRIB', txt))

def volume_tokens(raw, ident, keep_span=True):
    """Token stream [text, conf] with markers <P> (paragraph), <GAP> (lost text), <H> (heading line), <PG> (page)."""
    pages = json.load(open(ensure_pages(raw, ident)))
    out = []; prev_rec = None
    def gap():
        if out and out[-1][0] != '<GAP>': out.append(['<GAP>', 0])
    n = len(pages)
    for pi, pg in enumerate(pages):
        recs = page_records(pg, pi)
        if recs and (pi < 60 or pi > n - 40):
            txt = ' '.join(w[0] for r in recs for w in r['words'])
            if is_front_back(txt):
                continue
            if pi > n - 40:
                m = re.search(r'\b(?:THE|The)\s+E\s?N\s?D\b|\bFINIS\b|\bEnd\s+of\s+the\s+(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|[A-Z]{4,})', txt)
                if m:     # keep the text before the end mark, drop the publisher's lists after it
                    keep = len(txt[:m.start()].split())
                    for r in recs:
                        if keep <= 0: r['words'] = []
                        elif len(r['words']) > keep: r['words'] = r['words'][:keep]
                        keep -= len(r['words']) if keep > 0 else 0
                    recs = [r for r in recs if r['words']]
                    out.append(['<PG>', pi])
                    for r in recs:
                        if not r['junk'] and r['col'] != 'S': out.extend([w[0], w[1]] for w in r['words'])
                    break
        if recs: out.append(['<PG>', pi])
        for r in recs:
            if r['junk']:
                gap(); continue
            if r['col'] == 'S':
                if keep_span:
                    out.append(['<H>', 0]); out.extend([w[0], w[1]] for w in r['words']); out.append(['<HE>', 0])
                continue
            if r['gap']: gap()
            ws = [[w[0], w[1]] for w in r['words']]
            while ws and QUOTE_START.match(ws[0][0]) and ws[0][0] not in ('&c.', '&c'):
                ws.pop(0)
            while ws and SYMONLY.match(ws[-1][0]) and ws[-1][0] not in ('.', ',', ';', ':'):
                ws.pop()
            ws = [w for w in ws if not (SYMONLY.match(w[0]) and w[0] not in ('—', '&'))]
            if not ws:
                continue
            if 0.8 < r['indent'] < 12 and (prev_rec is None or prev_rec['short']):
                out.append(['<P>', 0])
            if out and not out[-1][0].startswith('<') and re.search(r'[A-Za-zſ]-$', out[-1][0]) and re.match(r'^[a-zſ]', ws[0][0]):
                p = out.pop()
                ws[0] = [p[0][:-1] + '­' + ws[0][0], min(p[1], ws[0][1])]
            out.extend(ws)
            prev_rec = r
    return out

def to_items(toks):
    items = []; pend = set()
    for t in toks:
        if t[0].startswith('<'):
            pend.add(t[0]); continue
        items.append([t[0], t[1], pend]); pend = set()
    if pend: items.append(['', 0, pend])
    return items

# ----------------------------------------------------------------------------- lexicon
LEX = {}
CORE = re.compile(r"[^A-Za-zſ0-9'’­-]")
def core(t):
    return CORE.sub('', t).replace('ſ', 's').replace('­', '').replace('’', "'").strip("'-")
def key(t):
    return core(t).lower().replace('f', 's').replace("'", '').replace('-', '')
def freq(t):
    c = core(t).lower()
    if not c: return 0
    f = LEX.get(c, 0)
    if f == 0 and c.endswith("'s"): f = LEX.get(c[:-2], 0)
    if f == 0 and '-' in c:
        parts = [p for p in c.split('-') if p]
        if parts and all(LEX.get(p, 0) >= 3 for p in parts): f = 3
    return f
def valid(t):
    c = core(t)
    if not c: return True
    if re.fullmatch(r'[0-9]+', c): return True
    if re.search(r'[0-9]', c): return False
    if re.fullmatch(r'[IVXLC]+|[ivxlc]+', c): return True
    return freq(t) >= 3

CONF = [('f', 's'), ('b', 'h'), ('h', 'b'), ('tb', 'th'), ('bt', 'ht'), ('rn', 'm'), ('m', 'rn'), ('ii', 'u'), ('li', 'h'), ('cl', 'd'),
        ('c', 'e'), ('e', 'c'), ('1', 'l'), ('l', '1'), ('1', 'i'), ('4', 'a'), ('o', 'e'), ('e', 'o'), ('u', 'n'), ('n', 'u'), ('a', 'o'),
        ('v', 'y'), ('y', 'v'), ('i', 'l'), ('l', 'i'), ('t', 'f'), ('f', 't'), ('s', 'f'), ('k', 'h'), ('fh', 'sh'), ('fl', 'st'),
        ('ft', 'st'), ('a', 'e'), ('ri', 'n'), ('n', 'ri'), ('in', 'm'), ('vv', 'w'), ('w', 'vv'), ('8', 'S'), ('5', 's'), ('6', 'b')]
INIT = [('F', 'J'), ('Z', 'J'), ('T', 'J'), ('I', 'J'), ('7', 'J'), ('G', 'C'), ('C', 'G'), ('B', 'R'), ('R', 'B'), ('H', 'I'), ('M', 'I')]

def variants(w, depth=2):
    out = {w}; frontier = {w}
    for d in range(depth):
        nf = set()
        for x in frontier:
            for a, b in CONF:
                i = x.find(a)
                while i >= 0:
                    nf.add(x[:i] + b + x[i + len(a):]); i = x.find(a, i + 1)
            if d == 0:
                for a, b in INIT:
                    if x.startswith(a): nf.add(b + x[len(a):])
        nf -= out; out |= nf; frontier = nf
        if len(out) > 4000: break
    out.discard(w)
    return out

def clean_corpus(raw):
    """Clean (non-OCR or modern-type) English text used for the lexicon and word-pair counts."""
    WORD = re.compile(r"[A-Za-z]+(?:'[a-z]+)?")
    def toks(s): return [w.lower() for w in WORD.findall(s.replace('ſ', 's').replace('’', "'"))]
    for f in sorted(glob.glob(os.path.join(ROOT, 'content', 'commentaries', '*', '*.cmt'))):
        if os.sep + 'gill' + os.sep in f: continue
        d = json.load(open(f))
        for b in d.get('intro', []) + [b for e in d['entries'] for b in e['blocks']]:
            yield toks(b if isinstance(b, str) else b.get('text', '')), 1
    for f in sorted(glob.glob(os.path.join(KJV_DIR, '*.json'))):
        for ch in json.load(open(f))['chapters']:
            for v in ch: yield toks(v), 1
    for ident in CLEAN_LEX_EXTRA:
        for line in open(ensure_text(raw, ident)).read().split('\n\n'):
            yield toks(line), 0

BIG = {}; CONFUSABLE = set()
def sh_variants(w):
    """forms a word may take when OCR reads long s as f and italic h as b"""
    out = {w}
    for a, b in (('s', 'f'), ('h', 'b')):
        for x in list(out):
            idx = [i for i, ch in enumerate(x) if ch == a]
            for i in idx:
                out.add(x[:i] + b + x[i + 1:])
            if len(idx) >= 2:
                y = x
                for i in idx[:2]: y = y[:i] + b + y[i + 1:]
                out.add(y)
    return out

def build_lexicon(raw, streams):
    clean = collections.Counter(); m1811 = collections.Counter()
    for ts, trusted in clean_corpus(raw):
        if trusted: clean.update(ts)
        else: m1811.update(ts)
    for w, c in m1811.items():
        if c >= 3: clean[w] += c
    # Gill's own vocabulary (archaic spellings, rabbinic names) from the scans themselves
    cnt = collections.Counter(); vols = collections.defaultdict(set)
    for si, st in enumerate(streams):
        for t in st:
            c = core(t[0]).lower()
            if len(c) >= 4 and c.isalpha():
                cnt[c] += 1; vols[c].add(si)
    lex = dict(clean)
    letters = 'abcdefghijklmnopqrstuvwxyz'
    def edits1(w):
        sp = [(w[:i], w[i:]) for i in range(len(w) + 1)]
        return set([a + b[1:] for a, b in sp if b] + [a + c + b[1:] for a, b in sp if b for c in letters] + [a + c + b for a, b in sp for c in letters])
    for w, c in cnt.items():
        if c < 25 or clean.get(w, 0) >= 3 or 'f' in w or not re.search('[aeiouy]', w) or len(vols[w]) < min(2, len(streams)):
            continue
        if re.search(r'rael|aelit', w) and not w.startswith('israel'): continue
        bad = any(clean.get(v, 0) >= 3 * c or (cnt.get(v, 0) >= 2 * c and v.count('f') <= w.count('f')) for v in variants(w, 1))
        if not bad:
            bad = any(clean.get(v, 0) >= 30 * c for v in edits1(w))
        if not bad:
            lex[w] = c + clean.get(w, 0)
    return lex

def build_pairs(raw, lex):
    """word-pair counts (from clean text) for words that a misread long s / italic h turns into
    other real words (sin/fin, same/fame, his/bis)"""
    global BIG, CONFUSABLE
    conf = set()
    for w, c in lex.items():
        if c < 3 or not re.search('[sh]', w): continue
        for v in sh_variants(w):
            if v != w and lex.get(v, 0) >= 3:
                conf.add(w); conf.add(v)
    big = collections.Counter()
    for ts, _ in clean_corpus(raw):
        for a, b in zip(ts, ts[1:]):
            if a in conf or b in conf:
                big[(a, b)] += 1
    BIG = big; CONFUSABLE = conf

# ----------------------------------------------------------------------------- alignment
def lis(pairs):
    tails = []; tailidx = []; prev = [-1] * len(pairs)
    for i, (p, s) in enumerate(pairs):
        k = bisect.bisect_left(tails, s)
        if k == len(tails): tails.append(s); tailidx.append(i)
        else: tails[k] = s; tailidx[k] = i
        prev[i] = tailidx[k - 1] if k > 0 else -1
    out = []; i = tailidx[-1] if tailidx else -1
    while i >= 0: out.append(pairs[i]); i = prev[i]
    return out[::-1]

def anchors(PK, SK, n=4):
    def grams(K):
        d = {}
        for i in range(len(K) - n + 1):
            g = K[i:i + n]
            if not all(g): continue
            h = hash(tuple(g))
            d[h] = -1 if h in d else i
        return d
    gp = grams(PK); gs = grams(SK)
    pairs = sorted((v, gs[h]) for h, v in gp.items() if v >= 0 and gs.get(h, -1) >= 0)
    return lis(pairs)

def choose1(p, s):
    vp, vs = valid(p[0]), valid(s[0])
    if vp and not vs: return p
    if vs and not vp: return [s[0], s[1], p[2]]
    if vp and vs:
        if key(p[0]) == key(s[0]) or len(core(p[0])) == len(core(s[0])):
            fp, fs = freq(p[0]), freq(s[0])
            if fs > 30 * max(fp, 1) and fp < 200:
                return [s[0], s[1], p[2]]
        return p
    return p if p[1] >= s[1] - 10 else [s[0], s[1], p[2]]

def segscore(seg):
    return sum((1 if valid(t[0]) else -1) for t in seg if core(t[0]))

def merge(P, S, st, max_ins=70):
    PK = [key(t[0]) for t in P]; SK = [key(t[0]) for t in S]
    ch = anchors(PK, SK)
    out = []
    bounds = [(0, 0)] + ch + [(len(P), len(S))]

    def novel(j1, j2, i1):
        """True when S[j1:j2] is not just text P already has nearby (a scan whose columns came
        out in a different order would otherwise duplicate a passage)."""
        g = set(tuple(SK[j:j + 3]) for j in range(j1, max(j1 + 1, j2 - 2)))
        lo, hi = max(0, i1 - 2500), min(len(PK), i1 + 2500)
        near = set(tuple(PK[i:i + 3]) for i in range(lo, hi - 2))
        return len(g & near) <= 0.3 * len(g)

    def similar(i1, i2, j1, j2):
        a = set(PK[i1:i2]); b = set(SK[j1:j2])
        return len(a & b) >= 0.3 * max(1, min(len(a), len(b)))

    for (pa, sa), (pb, sb) in zip(bounds, bounds[1:]):
        if pb < pa or sb < sa: continue
        if (pb - pa) > 3000 or (sb - sa) > 3000:
            out.extend(P[pa:pb]); st['skip'] += 1; continue
        sm = SequenceMatcher(None, PK[pa:pb], SK[sa:sb], autojunk=False)
        for op, i1, i2, j1, j2 in sm.get_opcodes():
            i1 += pa; i2 += pa; j1 += sa; j2 += sa
            if op == 'equal':
                for i, j in zip(range(i1, i2), range(j1, j2)):
                    out.append(choose1(P[i], S[j])); st['eq'] += 1
            elif op == 'replace':
                pg = any('<GAP>' in P[i][2] for i in range(i1, min(i2 + 1, len(P))))
                if (i2 - i1) == (j2 - j1) and not pg:
                    for i, j in zip(range(i1, i2), range(j1, j2)):
                        out.append(choose1(P[i], S[j])); st['tok'] += 1
                else:
                    qp = segscore(P[i1:i2]); qs = segscore(S[j1:j2])
                    ok = (pg and qs >= qp and (j2 - j1) <= (i2 - i1) + max_ins and novel(j1, j2, i1)) or \
                         (qs > qp + 1 and (similar(i1, i2, j1, j2) or (i2 - i1) <= 3) and (j2 - j1) <= 2 * (i2 - i1) + 8)
                    if ok:
                        seg = [[t[0], t[1], set()] for t in S[j1:j2]]
                        keep = set().union(*[P[i][2] for i in range(i1, i2)]) - {'<GAP>'}
                        if seg: seg[0][2] = keep
                        out.extend(seg); st['rep_s'] += 1
                    else:
                        out.extend(P[i1:i2]); st['rep_p'] += 1
            elif op == 'delete':
                out.extend(P[i1:i2]); st['del'] += 1
            elif op == 'insert':
                n = j2 - j1; q = segscore(S[j1:j2])
                if i1 < len(P) and '<GAP>' in P[i1][2] and (n <= max_ins and q > 0 or q >= 0.75 * n) and novel(j1, j2, i1):
                    out.extend([[t[0], t[1], set()] for t in S[j1:j2]]); st['ins'] += 1
    return out

# ----------------------------------------------------------------------------- KJV
_kjv = {}
def kjv(b):
    if b not in _kjv:
        _kjv[b] = json.load(open(os.path.join(KJV_DIR, b + '.json')))['chapters']
    return _kjv[b]
_kk = {}
def kjv_keys(b, c, v):
    k = (b, c, v)
    if k not in _kk:
        _kk[k] = [key(w) for w in kjv(b)[c - 1][v - 1].split() if key(w)]
    return _kk[k]

def strip_kjv_blocks(items, books):
    """In the later printings each verse's KJV text is printed before the notes; replace those
    blocks by a synthetic 'Ver. N.' so they align with the first edition's headings."""
    byv = collections.defaultdict(list)
    for b in books:
        for c, ch in enumerate(kjv(b)):
            for v in range(len(ch)):
                ks = kjv_keys(b, c + 1, v + 1)
                if len(ks) >= 3: byv[v + 1].append(ks)
    out = []; i = 0; n = len(items); K = [key(t[0]) for t in items]
    while i < n:
        t = items[i]
        m = re.fullmatch(r'(\d{1,3})[.,]?', t[0])
        if m and i + 4 < n and int(m.group(1)) in byv:
            v = int(m.group(1)); head = K[i + 1:i + 5]
            best = None
            for ks in byv[v]:
                ov = sum(1 for a, b in zip(head, ks[:4]) if a == b)
                if ov >= 2 and (best is None or ov > best[0]): best = (ov, ks)
            if best:
                ks = best[1]
                win = K[i + 1:i + 1 + len(ks) + 8]
                blocks = [b for b in SequenceMatcher(None, win, ks, autojunk=False).get_matching_blocks() if b.size]
                if blocks and sum(b.size for b in blocks) >= 0.6 * len(ks):
                    out.append(['Ver.', 99, t[2]]); out.append([f'{v}.', 99, set()])
                    i = i + 1 + blocks[-1].a + blocks[-1].size
                    continue
        out.append(t); i += 1
    return out

# ----------------------------------------------------------------------------- structure
VER = re.compile(r'^[\W_]{0,2}(?:[JFy]?(?P<w>VF|V|Y|¥|y|J|F)\.|(?P<w2>V|v)[eoc][rt][.,:;]?)(?P<n>\d.*)?$')
def ver_cap(m): return (m.group('w') or m.group('w2')) != 'v'
NUMFIX = str.maketrans({'I': '1', 'l': '1', 'i': '1', 'O': '0', 'o': '0', 'g': '9', 'S': '5', 's': '5', 'Z': '2', 'z': '2', 'B': '8', 'b': '6', 'G': '6', 'q': '9'})

def parse_nums(toks):
    """numbers after 'Ver.': returns (list of ints, tokens consumed)"""
    nums = []; used = 0; s = ''
    toks = list(toks)
    if len(toks) >= 2 and re.fullmatch(r'\d', toks[0]) and re.fullmatch(r'\d[.,]?', toks[1]):
        toks = [toks[0] + toks[1]] + toks[2:]
        nums, used = parse_nums(toks)
        return nums, used + 1
    for t in toks[:4]:
        tt = t.translate(NUMFIX) if re.fullmatch(r"[0-9IlioOgSsZzBbGq]{1,3}[.,:;—–-]*[0-9IlioOgSsZzBbGq]{0,3}[.,:;]*", t) and re.search(r'\d', t.translate(NUMFIX)) else t
        m = re.fullmatch(r'(\d{1,3})([.,:;]*)(?:[—–-]+(\d{1,3})[.,:;]*)?', tt)
        if not m: break
        nums.append(int(m.group(1)))
        if m.group(3): nums.append(int(m.group(3)))
        used += 1
        if m.group(2).startswith('.') or m.group(3) or (not m.group(2)): break
    return nums, used

def lemma_end(items, j, lim=30):
    for k in range(j, min(len(items), j + lim)):
        if ']' in items[k][0] or '}' in items[k][0]:
            return k + 1
    return None

def match_score(lk, b, c, v):
    ks = kjv_keys(b, c, v)
    if not lk or not ks: return 0.0
    seg = ks[:len(lk) + 2]
    sm = SequenceMatcher(None, lk, seg, autojunk=False)
    return sum(x.size for x in sm.get_matching_blocks()) / len(lk)

_vidx = {}
def verse_index(books):
    k = tuple(books)
    if k not in _vidx:
        idx = collections.defaultdict(set)
        for b in books:
            for c, ch in enumerate(kjv(b)):
                for v in range(len(ch)):
                    for w in set(kjv_keys(b, c + 1, v + 1)[:8]):
                        idx[w].add((b, c + 1, v + 1))
        _vidx[k] = idx
    return _vidx[k]

STOP = set('and the of to that he him his it in unto for a be is was i ye said they them then'.split())

class MaxTree:
    """Fenwick tree for prefix maximum with argmax payload."""
    def __init__(self, n):
        self.n = n; self.v = [(-1.0, -1)] * (n + 1)
    def update(self, i, val):
        i += 1
        while i <= self.n:
            if val[0] > self.v[i][0]: self.v[i] = val
            i += i & -i
    def query(self, i):  # max over [0, i)
        r = (0.0, -1)
        while i > 0:
            if self.v[i][0] > r[0]: r = self.v[i]
            i -= i & -i
        return r

def find_headings(items, books):
    """Locate 'Ver. N.' headings and identify the verse each one comments on: every candidate
    heading gets KJV verses whose opening words match Gill's quoted lemma, and a maximum-score
    chain in Bible order is chosen (so a misread number or a stray 'Ver.' cannot derail it)."""
    bpos = {b: i for i, b in enumerate(books)}
    ordinal = {}; locs = []
    for b in books:
        for c, ch in enumerate(kjv(b)):
            for v in range(len(ch)):
                ordinal[(b, c + 1, v + 1)] = len(locs); locs.append((b, c + 1, v + 1))
    vidx = verse_index(books)
    cand_heads = []
    n = len(items); i = 0
    while i < n:
        m = VER.match(items[i][0])
        if not m:
            i += 1; continue
        rest = [x[0] for x in items[i + 1:i + 5]]
        if m.group('n'):
            rest = [m.group('n')] + rest
        nums, used = parse_nums(rest)
        hdr_end = max(i + 1, i + 1 + used - (1 if m.group('n') else 0))
        le = lemma_end(items, hdr_end)
        ltoks = items[hdr_end:le] if le else items[hdr_end:hdr_end + 8]
        lk = [key(x[0]) for x in ltoks if key(x[0]) and not re.fullmatch(r'(&?c|8c|kc|sc|c)', key(x[0]))][:14]
        cnt = collections.Counter()
        content = [x for x in lk[:6] if x not in STOP and x in vidx]
        need = 2 if len(content) >= 2 else 1
        content = sorted(set(content), key=lambda w: (len(vidx[w]), w))
        rare = [w for w in content if len(vidx[w]) <= 600] or content[:2]
        if len(rare) < need: need = len(rare)
        for w in rare:
            for loc in sorted(vidx.get(w, ())):     # sorted: the same result on every run
                cnt[loc] += 1
        cands = []
        cap = ver_cap(m)
        for loc, k in cnt.most_common(80):
            if k < max(need, 1): continue
            sc = match_score(lk, *loc)
            if nums and nums[0] == loc[2]: sc += 0.3
            elif nums and len(nums) == 1: sc -= 0.05
            if not cap: sc -= 0.3
            if sc >= 0.55:
                endv = None
                if len(nums) >= 2 and nums[0] == loc[2] and loc[2] < nums[1] <= min(loc[2] + 12, len(kjv(loc[0])[loc[1] - 1])):
                    endv = nums[1]
                cands.append((sc, loc, endv))
        if cands:
            cand_heads.append({'pos': i, 'body': hdr_end, 'lemma_end': le, 'cands': cands, 'lk': lk})
            i = hdr_end
        else:
            i += 1
    # weighted longest increasing chain
    tree = MaxTree(len(locs) + 1)
    back = {}
    for hk, h in enumerate(cand_heads):
        ups = []
        for ci, (sc, loc, endv) in enumerate(h['cands']):
            o = ordinal[loc]
            o_end = ordinal[(loc[0], loc[1], endv)] if endv else o
            best, prev = tree.query(o)
            ups.append((o_end, (best + sc, (hk, ci)), prev))
        for o_end, val, prev in ups:
            back[val[1]] = prev
            tree.update(o_end, val)
    best = tree.query(len(locs) + 1)
    chain = []; node = best[1]
    while node != -1 and node is not None:
        chain.append(node); node = back.get(node, -1)
    chain.reverse()
    heads = []
    chosen = set(hk for hk, ci in chain)
    for hk, ci in chain:
        h = cand_heads[hk]; sc, loc, endv = h['cands'][ci]
        heads.append({'pos': h['pos'], 'body': h['body'], 'lemma_end': h['lemma_end'], 'book': loc[0], 'ch': loc[1],
                      'v': loc[2], 'endv': endv, 'lscore': match_score(h['lk'], *loc), 'bi': bpos[loc[0]]})
    return fill_in(items, heads, locs, ordinal, bpos)

def heading_at(items, i):
    m = VER.match(items[i][0])
    if not m: return None
    rest = [x[0] for x in items[i + 1:i + 5]]
    if m.group('n'): rest = [m.group('n')] + rest
    nums, used = parse_nums(rest)
    hdr_end = max(i + 1, i + 1 + used - (1 if m.group('n') else 0))
    le = lemma_end(items, hdr_end)
    ltoks = items[hdr_end:le] if le else items[hdr_end:hdr_end + 8]
    lk = [key(x[0]) for x in ltoks if key(x[0]) and not re.fullmatch(r'(&?c|8c|kc|sc|c)', key(x[0]))][:14]
    return {'pos': i, 'body': hdr_end, 'lemma_end': le, 'nums': nums, 'lk': lk, 'cap': ver_cap(m)}

def fill_in(items, heads, locs, ordinal, bpos):
    """Second pass: between two identified headings, assign the remaining 'Ver.' headings to the
    verses in between, using the (possibly misread) number and the lemma."""
    out = []
    for k, a in enumerate(heads):
        out.append(a)
        if k + 1 >= len(heads): break
        b = heads[k + 1]
        oa = ordinal[(a['book'], a['ch'], a['endv'] or a['v'])]; ob = ordinal[(b['book'], b['ch'], b['v'])]
        if ob - oa <= 1: continue
        missing = locs[oa + 1:ob]
        last = oa
        i = a['body']
        while i < b['pos']:
            h = heading_at(items, i) if VER.match(items[i][0]) else None
            if not h or not (h['cap'] or (h['nums'] and h['lk'])):
                i += 1; continue
            best = None
            for loc in locs[last + 1:ob]:
                sc = match_score(h['lk'], *loc) if h['lk'] else 0
                if h['nums'] and h['nums'][0] == loc[2]: sc += 0.4
                sc -= 0.03 * (ordinal[loc] - last - 1)
                if best is None or sc > best[0]: best = (sc, loc)
            if best and best[0] >= 0.42:
                sc, loc = best
                nums = h['nums']; endv = None
                if len(nums) >= 2 and nums[0] == loc[2] and loc[2] < nums[1] <= len(kjv(loc[0])[loc[1] - 1]):
                    if ordinal.get((loc[0], loc[1], nums[1]), 1e9) < ob: endv = nums[1]
                out.append({'pos': h['pos'], 'body': h['body'], 'lemma_end': h['lemma_end'], 'book': loc[0], 'ch': loc[1],
                            'v': loc[2], 'endv': endv, 'lscore': match_score(h['lk'], *loc), 'bi': bpos[loc[0]]})
                last = ordinal[(loc[0], loc[1], endv or loc[2])]
                i = h['body']
            else:
                i += 1
    return lemma_search(items, sorted(out, key=lambda h: h['pos']), locs, ordinal, bpos)

def lemma_search(items, heads, locs, ordinal, bpos):
    """Third pass: a verse whose 'Ver. N.' line was lost by the OCR is found by its quoted
    opening words (Gill always begins a note with the first words of the verse)."""
    out = []
    for k, a in enumerate(heads):
        out.append(a)
        if k + 1 >= len(heads): break
        b = heads[k + 1]
        oa = ordinal[(a['book'], a['ch'], a['endv'] or a['v'])]; ob = ordinal[(b['book'], b['ch'], b['v'])]
        if ob - oa <= 1 or ob - oa > 80: continue
        start = (a['lemma_end'] or a['body']) + 3
        K = [key(x[0]) for x in items[start:b['pos']]]
        last = 0
        for o in range(oa + 1, ob):
            loc = locs[o]
            ks = kjv_keys(*loc)[:8]
            if len(ks) < 3: continue
            first = set(ks[:3])
            found = None
            rng = range(last, len(K) - 2)
            if loc[2] == 1: rng = reversed(rng)   # verse 1: skip quotations in the chapter summary
            for p in rng:
                if K[p] not in first: continue
                win = K[p:p + 9]
                mb = [x for x in SequenceMatcher(None, win, ks, autojunk=False).get_matching_blocks() if x.size]
                hit = sum(x.size for x in mb)
                if not mb or mb[0].b > 2: continue
                content = sum(1 for x in mb for j in range(x.size) if ks[x.b + j] not in STOP)
                sc = hit / min(len(ks), 8)
                etc = any(']' in x[0] or '&' in x[0] or re.fullmatch(r'[&8BKSE]c[.,]?\]?', x[0]) for x in items[start + p:start + p + 20])
                if content >= 2 and (sc >= 0.85 or (sc >= 0.6 and etc) or (sc >= 0.5 and etc and mb[0].b >= 1 and hit >= 4)):
                    found = p - mb[0].b if p - mb[0].b >= last else p
                    break
            if found is not None:
                pos = start + found
                out.append({'pos': pos, 'body': pos, 'lemma_end': lemma_end(items, pos), 'book': loc[0], 'ch': loc[1],
                            'v': loc[2], 'endv': None, 'lscore': 0.9, 'bi': bpos[loc[0]]})
                last = found + 3
    return sorted(out, key=lambda h: h['pos'])

INTRO_PAT = re.compile(r'^(in|this|the|these|here|having|after)$')
INTRO_STARTS = [['in', 'this', 'chapter'], ['this', 'chapter'], ['his', 'chapter'], ['in', 'this', 'chap'], ['this', 'psalm'],
                ['his', 'psalm'], ['the', 'contents', 'of'], ['the', 'title', 'of', 'this'], ['this', 'is', 'a', 'psalm'],
                ['n', 'this', 'chapter'], ['the', 'subject', 'of', 'this'], ['is', 'chapter'], ['hs', 'chapter'], ['tn', 'this', 'chapter'],
                ['history', 'of', 'this', 'chapter'], ['chapter', 'gives'], ['chapter', 'contains'], ['chapter', 'treats'],
                ['chapter', 'relates'], ['chapter', 'begins'], ['chapter', 'informs'], ['chapter', 'shews'], ['he', 'contents', 'of']]
def chapter_intro_start(items, lo, hi, strict=False):
    """Search back from hi (first heading of a chapter) for the start of Gill's chapter summary."""
    lo = max(lo, hi - 900)
    for k in range(hi - 1, lo, -1):
        if re.fullmatch(r'\W*PS[AL]{2,3}M?\W*', items[k][0].replace('ſ', 'S')) and k + 1 < hi and re.fullmatch(r'[IVXLC]+[.,]?', items[k + 1][0]) \
                and not (k + 2 < hi and re.fullmatch(r'\d+.*', items[k + 2][0])):
            return k + 2
        t = items[k][0]
        if re.fullmatch(r'\W*C\W?H\W?A\W?P\W*', t) or (re.fullmatch(r'\W*(?:CHA|HAP|C\W?HA)\W*', t) and k + 1 < hi and (
                re.fullmatch(r'P\W*|[IVXLC1]+\W*|\W+', items[k + 1][0]) or '<GAP>' in items[k + 1][2] or '<HE>' in items[k + 1][2])):
            j = k + 1
            while j < hi and re.fullmatch(r'P[.,]?|[IVXLCivxlc1]+[.,]?|\W+', items[j][0]): j += 1
            return j
    # summary opening words: prefer the earliest one that starts a paragraph / is set in capitals
    cands = []
    for k in range(lo, hi):
        w = [key(x[0]) for x in items[k:k + 4]]
        if any(w[:len(p)] == p for p in INTRO_STARTS):
            t = items[k][0]
            prev = items[k - 1][0] if k > 0 else '.'
            strong = (t.isupper() and len(t) > 1) or (items[k][2] & {'<P>', '<GAP>', '<PG>', '<H>'}) or w[0] in ('his', 'n')
            weak = t[:1].isupper() and re.search(r'[.:;\]]$', prev)
            if strong or weak:
                cands.append((0 if strong else 1, k))
    if not cands:
        return None
    strong = [k for r, k in cands if r == 0]
    if strict:
        return strong[-1] if strong else None
    return strong[0] if strong else cands[0][1]

TITLE_WORDS = re.compile(r'LEVITICUS|NUMBERS|DEUTERONOMY|JOSHUA|JUDGES|RUTH|SAMUEL|KINGS|CHRONICLES|EZRA|NEHEMIAH|ESTHER|JOB|ECCLESIASTES|'
                         r'SONG|CANTICLES|JEREMIAH|LAMENTATIONS|EZEKIEL|DANIEL|HOSEA|JOEL|AMOS|OBADIAH|JONAH|MICAH|NAHUM|HABAKKUK|'
                         r'ZEPHANIAH|HAGGAI|ZECHARIAH|MALACHI|MOSES|GOSPEL|EPISTLE|ACCORDING|ACTS|APOSTLES|REVELATION|ROMANS|CORINTH|GALATIANS|EPHESIANS|PHILIPPIANS|'
                         r'COLOSSIANS|THESSALON|TIMOTHY|TITUS|PHILEMON|HEBREWS|JAMES|PETER|JOHN|JUDE|BOOK|GENESIS|EXODUS|PSALMS|PROVERBS|PROPHECY|ISAIAH', re.I)

BOOK_OPEN = [['this', 'book'], ['his', 'book'], ['is', 'book'], ['hs', 'book'], ['this', 'prophecy'], ['his', 'prophecy'],
             ['this', 'epistle'], ['his', 'epistle'], ['this', 'is', 'the', 'first'], ['the', 'title', 'of', 'this', 'book']]
def book_start(items, lo, hi):
    """Start of a book's preface ('THIS book is called ...'): the earliest such paragraph opening
    in the stretch before the first chapter (titles are often lost by the OCR); else the title."""
    a = max(lo, hi - 6000)
    t = book_intro_start(items, a, hi)
    for k in range(t if t is not None else a, hi):
        w = [key(x[0]) for x in items[k:k + 5]]
        junk_book = len(w) >= 3 and w[1] == 'book' and w[2] in ('is', 'has', 'in', 'was', 'contains', 'begins', 'called') \
            and (not valid(items[k][0]) or len(core(items[k][0])) <= 2)
        if junk_book or any(w[:len(p)] == p for p in BOOK_OPEN):
            tok = items[k][0]
            prev = items[k - 1][0] if k else '.'
            if (items[k][2] & {'<P>', '<GAP>', '<PG>', '<H>', '<HE>'}) or (tok.isupper() and len(tok) > 1) or \
                    (tok[:1].isupper() and re.search(r'[.:;\]]\W*$', prev)) or w[0] in ('his', 'is', 'hs') or junk_book:
                return k
    return t

def book_intro_start(items, lo, hi):
    """Find the title heading (<H> line) of a book between lo and hi; intro starts after it."""
    found = None
    k = hi - 1
    while k > lo:
        if '<H>' in items[k][2]:
            j = k; txt = []
            while j < hi and not ('<HE>' in items[j][2] and j > k):
                txt.append(items[j][0]); j += 1
            line = ' '.join(txt).replace('ſ', 's')
            if TITLE_WORDS.search(line) and len(txt) <= 14:
                return j
        k -= 1
    return found

# ----------------------------------------------------------------------------- text cleanup
REUSE = False
_corr = {}
def correct_word(w):
    if w in _corr: return _corr[w]
    best = None; bf = 0
    for v in variants(w, 2):
        f = freq(v)
        if f > bf: best, bf = v, f
    r = best if best and bf >= 20 else None
    _corr[w] = r
    return r

PUNCT_ONLY = re.compile(r'^[.,;:!?)\]]+$')
import math
def context_fix(toks):
    """choose between sin/fin, same/fame, his/bis ... using word-pair counts from clean text"""
    cores = [core(t).lower() for t in toks]
    out = list(toks)
    for i, w in enumerate(cores):
        if not w or not re.search('[fb]', w): continue
        cands = set()
        for v in sh_variants_rev(w):
            if v == w or freq(v) >= 3: cands.add(v)
        if len(cands) < 2 and (w in cands or not cands): continue
        prev = cores[i - 1] if i > 0 else ''
        nxt = cores[i + 1] if i + 1 < len(cores) else ''
        def score(v):
            return (0.3 * math.log(freq(v) + 1) + math.log(BIG.get((prev, v), 0) + 0.2) + math.log(BIG.get((v, nxt), 0) + 0.2)
                    + (0.7 if v == w else 0) - (9 if v == w and freq(w) < 3 else 0))
        best = max(cands, key=score)
        if best != w:
            t = toks[i]
            # rebuild the token keeping punctuation and capitalisation
            m = re.match(r'^(\W*)(.*?)(\W*)$', t)
            body = m.group(2).replace('ſ', 's')
            nb = best
            if body[:1].isupper(): nb = nb[0].upper() + nb[1:]
            if body.isupper() and len(body) > 1: nb = nb.upper()
            out[i] = m.group(1) + nb + m.group(3)
    return out

_shr = {}
def sh_variants_rev(w):
    """possible true words behind an observed token: f->s, b->h (up to two changes)"""
    if w in _shr: return _shr[w]
    out = {w}
    for a, b in (('f', 's'), ('b', 'h')):
        for x in list(out):
            idx = [i for i, ch in enumerate(x) if ch == a]
            for i in idx: out.add(x[:i] + b + x[i + 1:])
            if len(idx) >= 2:
                y = x
                for i in idx[:2]: y = y[:i] + b + y[i + 1:]
                out.add(y)
    _shr[w] = out
    return out

def clean_tokens(toks):
    """tokens (strings) -> cleaned text"""
    out = []
    toks = context_fix([t.replace('ſ', 's') for t in toks])
    for t in toks:
        t = t.replace('ſ', 's').replace('ꝓ', 'p').replace('ﬁ', 'fi').replace('ﬂ', 'fl').replace('|', '')
        t = re.sub(r'^(?:&|8|K|S|E)c[.,]?(\]?)$', r'&c.\1', t) if re.fullmatch(r'(?:&|8|K|S|E)c[.,]?\]?', t) else t
        t = t.replace('«', '“').replace('»', '”').replace('„', '“').replace('}', ']').replace('{', '')
        t = re.sub(r'[*†‡§¶⁰¹²³⁴⁵⁶⁷⁸⁹]+', '', t)
        if not t: continue
        if '­' in t:
            a, b = t.split('­', 1)
            joined = a + b
            if valid(joined) or not (valid(a) and valid(b.replace('­', ''))):
                t = joined.replace('­', '')
            else:
                t = (a + '-' + b).replace('­', '')
        m = re.match(r'^([“"‘(\[]*)(.*?)([.,;:!?’”"\])]*)$', t)
        pre, body, post = m.groups()
        if body and re.search('[A-Za-z]', body) and not valid(body):
            if re.fullmatch(r"[A-Za-z]+(?:'[a-z]+)?", body):
                cw = correct_word(body)
                if cw:
                    if body[0].isupper() and cw[0].islower(): cw = cw[0].upper() + cw[1:]
                    body = cw
            if not valid(body):
                c = core(body)
                # OCR debris (Hebrew/Greek type, footnote marks): short or mixed tokens
                if len(c) <= 3 and c.lower() not in ('a', 'i', 'o', 'oh', 'ah', 'lo', 'ye', 'thy', 'tho') or re.search(r'\d', c) and re.search('[A-Za-z]', c) or not re.fullmatch(r"[A-Za-z'’-]+", c):
                    if re.fullmatch(r'\(?[a-z]\)?', body) or True:
                        body = ''
        if re.fullmatch(r'\(\w\)', pre + body + post):  # footnote marks like (a)
            continue
        tok = pre + body + post
        if not body and not re.search(r'[.;:?!]', post):
            continue
        if not body:
            tok = post
        out.append(tok)
    s = ' '.join(out)
    s = re.sub(r'\b(?:Anno|Ann\.|An\.)\s?(?:Dom|Mund|D|M)\.?,?\s?\d{1,4}\.?', '', s)
    s = re.sub(r'\b\d{1,4}\s?Years?\s?(?:bef|before|after)\.?\s?(?:Christ|Chr)\.?', '', s)
    s = re.sub(r'\s+([.,;:!?\]])', r'\1', s)
    s = re.sub(r'([“(\[])\s+', r'\1', s)
    s = re.sub(r'([.,;:])(?:\s*[.,;:])+', r'\1', s)
    s = re.sub(r'\b(\w+) \1\b', lambda m: m.group(0) if m.group(1).lower() in ('that', 'had', 'is', 'holy', 'lord', 'verily') else m.group(1), s)
    s = re.sub(r'\s{2,}', ' ', s).strip()
    s = re.sub(r'^[^A-Za-z“"(\[0-9]+', '', s)
    return s

REFPREV = re.compile(r"^([ivxlcIVXLC]+|\d+|ver|ch|chap|c|p|fol|v|vol|tom|l|sect|lib|col|psal|ps|ib)[.,]$|^\d+[,.]$|^[A-Z][a-z]{0,6}\.$")
def debris_filter(items):
    """drop runs of mostly-invalid tokens (OCR garbage: Hebrew/Greek type, stains, margin notes)"""
    n = len(items)
    bad = []
    for i, x in enumerate(items):
        c = core(x[0])
        if not c: bad.append(False); continue
        if re.fullmatch(r'\d+', c):
            p = items[i - 1][0] if i else ''
            nx = items[i + 1][0] if i + 1 < n else ''
            bad.append(not (REFPREV.match(p) or re.fullmatch(r'\d+[.,]?', nx) or re.fullmatch(r'[ivxlc]+\.', nx)))
        else:
            bad.append(not valid(x[0]))
    drop = [False] * n
    w = 5
    for i in range(0, max(0, n - w + 1)):
        if sum(bad[i:i + w]) >= 3:
            for k in range(i, i + w):
                if bad[k]: drop[k] = True
    return [x for x, d in zip(items, drop) if not d]

def kjv_lemma(items, h):
    """Replace Gill's quoted lemma with the KJV words when it clearly matches."""
    le = h['lemma_end'] or lemma_end(items, h['body'], 70)
    toks = [x[0] for x in items[h['body']:le]] if le else []
    if not toks or len(toks) > 70:
        return None
    if h['lscore'] < 0.5 or len(toks) > 30:
        # a later printing's verse text (+ lemma) slipped in: accept when most of it is KJV
        ks = [key(t) for t in toks if key(t)]
        vk = kjv_keys(h['book'], h['ch'], h['v'])
        hit = sum(b.size for b in SequenceMatcher(None, ks, vk, autojunk=False).get_matching_blocks())
        if hit < 0.6 * len(ks):
            return None
        h['lemma_end'] = le
        return ' '.join(kjv(h['book'])[h['ch'] - 1][h['v'] - 1].split()).rstrip(',.;:?!') + ']'
    h['lemma_end'] = le
    words = kjv(h['book'])[h['ch'] - 1][h['v'] - 1].split()
    lw = [t for t in toks if key(t) and not re.fullmatch(r'(&?c|8c|kc|sc)', key(t))]
    lk = [key(t) for t in lw]
    wk = [key(w) for w in words]
    sm = SequenceMatcher(None, lk, wk[:len(lk) + 3], autojunk=False)
    mb = [b for b in sm.get_matching_blocks() if b.size]
    if not mb or mb[0].b > 1: return None
    endw = mb[-1].b + mb[-1].size + (len(lk) - (mb[-1].a + mb[-1].size))
    endw = max(1, min(len(words), endw))
    q = ' '.join(words[:endw]).rstrip(',.;:?!')
    if endw >= len(words) - 1:
        return q + ']'
    tail = ''.join(toks[-2:])
    etc = '&' in tail or 'c.' in tail or re.search(r'(8|K|S)c', tail)
    return q + (', &c.]' if etc else ']')

def build_group(raw, group, only, report):
    st = collections.Counter()
    global LEX
    cache = os.path.join(raw, 'merged_' + group['name'] + '.json')
    if REUSE and os.path.exists(cache):
        d = json.load(open(cache))
        LEX = d['lex']; M = [[t, c, set(f)] for t, c, f in d['items']]
        build_pairs(raw, LEX)
        return build_books(group, M, only, report), st
    print('tokenising', group['name'], file=sys.stderr)
    P = []
    for ident in group['primary']:
        P += to_items(volume_tokens(raw, ident, True))
    Ss = []
    for idents in group['secondary']:
        S = []
        for ident in idents:
            S += to_items(volume_tokens(raw, ident, False))
        Ss.append(strip_kjv_blocks(S, group['books']))
    LEX = build_lexicon(raw, [P] + Ss)
    build_pairs(raw, LEX)
    _corr.clear()
    M = P
    for S in Ss:
        print('merging', len(M), len(S), file=sys.stderr)
        M = merge(M, S, st)
    print('merge stats', dict(st), file=sys.stderr)
    json.dump({'lex': LEX, 'items': [[t, c, sorted(f)] for t, c, f in M]}, open(cache, 'w'), ensure_ascii=False)
    return build_books(group, M, only, report), st

def intro_entry(M, ch, a, b):
    return {'chapter': ch, 'verse': 0, 'title': 'Chapter introduction',
            'blocks': [x for x in [fix_dropcap(clean_tokens([y[0] for y in debris_filter(M[a:b])]))] if x]}

def back_over_chap(M, lo, j):
    """move a cut point back over the 'CHAP. XII.' heading that precedes a chapter summary"""
    k = j
    while k > lo and k > j - 6 and re.fullmatch(r'\W*(?:C\W?H\W?A\W?P?|HAP|P)\W*|[IVXLC1]+[.,]?|\W+', M[k - 1][0]):
        k -= 1
    return k if k < j and re.search(r'C\W?H|HAP', ' '.join(x[0] for x in M[k:j])) else j

def build_books(group, M, only, report):
    heads = find_headings(M, group['books'])
    print('headings', len(heads), file=sys.stderr)
    books = collections.OrderedDict()
    hb = collections.defaultdict(list)
    for h in heads: hb[h['book']].append(h)
    for bi, b in enumerate(group['books']):
        if only and b not in only: continue
        hs = hb.get(b, [])
        if not hs:
            report[b] = 'no headings found'; continue
        entries = []
        # book intro: from title heading to the first chapter's summary
        prev_end = hb[group['books'][bi - 1]][-1]['body'] if bi > 0 and hb.get(group['books'][bi - 1]) else max(0, hs[0]['pos'] - 8000)
        first = hs[0]['pos']
        cstart = chapter_intro_start(M, prev_end, first)
        istart = book_start(M, prev_end, cstart if cstart else first)
        intro = []
        if istart is not None:
            iend = cstart if cstart else first
            intro = paragraphs(M[istart:iend])
        chap_first = {}
        for h in hs:
            chap_first.setdefault(h['ch'], h)
        cut = {}  # heading index -> end position override
        for k, h in enumerate(hs):
            nxt = hs[k + 1]['pos'] if k + 1 < len(hs) else None
            if nxt is None:
                # last verse of the book: stop at the next book's intro/title if any
                nb = hb.get(group['books'][bi + 1]) if bi + 1 < len(group['books']) else None
                lim = nb[0]['pos'] if nb else min(len(M), h['pos'] + 6000)
                if nb:
                    cs1 = chapter_intro_start(M, h['body'], lim)
                    t = book_start(M, h['body'], cs1 if cs1 else lim)
                else:
                    t = book_intro_start(M, h['body'], lim)
                nxt = None
                if t is not None:
                    j = t     # back over the title lines (headings, short noise)
                    k2 = t - 1
                    while k2 > max(h['body'], t - 40):
                        if '<H>' in M[k2][2]: j = k2
                        k2 -= 1
                    nxt = j
                else:
                    cs = chapter_intro_start(M, h['body'], lim) if nb else None
                    nxt = cs if cs else (lim if nb else min(len(M), h['body'] + 1500))
            if k + 1 < len(hs) and hs[k + 1]['ch'] != h['ch']:
                end = hs[k + 1]['pos']
                cs = chapter_intro_start(M, h['body'], end)
                if cs:
                    entries.append(intro_entry(M, hs[k + 1]['ch'], cs, end))
                    nxt = end = back_over_chap(M, h['body'], cs)
                # chapters Gill passes over with a summary only (parallel passages, genealogies)
                lo = (h['lemma_end'] or h['body']) + 20
                for c in range(hs[k + 1]['ch'] - 1, h['ch'], -1):
                    cs = chapter_intro_start(M, lo, end, strict=True) if end > lo else None
                    if not cs or cs >= end: break
                    entries.append(intro_entry(M, c, cs, end))
                    nxt = end = back_over_chap(M, lo, cs)
            if k == 0 and cstart:
                entries.append({'chapter': h['ch'], 'verse': 0, 'title': 'Chapter introduction',
                                'blocks': [x for x in [fix_dropcap(clean_tokens([y[0] for y in debris_filter(M[cstart:first])]))] if x]})
            lem = kjv_lemma(M, h)
            body_from = h['lemma_end'] if (lem and h['lemma_end']) else h['body']
            toks = [y[0] for y in debris_filter(M[body_from:nxt])]
            txt = clean_tokens(toks)
            txt = strip_brackets(txt, bool(lem))
            if lem: txt = lem + ' ' + txt
            e = {'chapter': h['ch'], 'verse': h['v']}
            if h['endv']: e['endVerse'] = h['endv']
            if txt.strip(): e['blocks'] = [txt]
            else: continue
            entries.append(e)
        books[b] = {'intro': intro, 'entries': entries}
    return books

def strip_brackets(txt, lemma_done):
    """Gill's ']' closes the quoted lemma; any other ']' is OCR noise from column rules."""
    if lemma_done:
        return txt.replace(']', '')
    i = txt.find(']')
    if i < 0 or len(txt[:i].split()) > 40:
        return txt.replace(']', '')
    return txt[:i + 1] + txt[i + 1:].replace(']', '')

DROPCAP = {'N': 'In', 'EE': 'The', 'HE': 'The', 'HB': 'The', 'TE': 'The', 'TIE': 'The', 'IHE': 'The', 'HIS': 'This', 'HIs': 'This', 'IIS': 'This',
           'TN': 'In', 'IN': 'In', 'THIS': 'This', 'Hs': 'This', 'Is': 'This', 'His': 'This', 'HIS,': 'This', 'Ts': 'This', 'THE': 'The'}
def fix_dropcap(p):
    p = re.sub(r'^(?:\W*(?:C\W?H\W?A\W?P?|HAP)\b\W*(?:P\W*)?(?:[IVXLC1]+[.,]?\s*)?)+(?=[A-Za-z])', '', p)
    p = re.sub(r'^(?:psalm|PSALM)\s+(?=\S)', '', p)
    if re.match(r'chapter\b|psalm\b', p): p = 'This ' + p
    p = re.sub(r'^(?:\S{1,4}\s+)?(?:HIS|IS|Is|Hs|TIS|HIS,|THIS|His|Py|[A-Z]{1,4}[,.]?)\s+(?=(?:chapter|book|Book|psalm|prophecy|epistle)\b)', 'This ', p)
    p = re.sub(r'^\S{1,3}\s+(?=Book\s+(?:is|has|in|was|contains|begins)\b)', 'This ', p)
    p = re.sub(r'^(?=Book\s+(?:is|has|in|was|contains|begins)\b)', 'This ', p)
    if re.match(r'this\b', p): p = 'T' + p[1:]
    p = re.sub(r'^(?:\S{1,6}\s){0,2}?(?:A\\?\s)?(T?HIS|IHIS)\s(?=(psalm|chapter|book|epistle|prophecy)\b)', 'This ', p)
    w = p.split(' ', 1)
    if len(w) == 2 and w[0] in DROPCAP:
        return DROPCAP[w[0]] + ' ' + w[1]
    return p

def paragraphs(items):
    paras = []; cur = []
    for x in debris_filter(items):
        if '<P>' in x[2] and cur and re.search(r'[.:;]\W*$', cur[-1]):
            paras.append(cur); cur = []
        if '<H>' in x[2] and cur:
            paras.append(cur); cur = []
        cur.append(x[0])
    if cur: paras.append(cur)
    ps = [strip_brackets(p, True) for p in (clean_tokens(p) for p in paras) if len(p) > 20]
    if ps: ps[0] = fix_dropcap(ps[0])
    return ps

# ----------------------------------------------------------------------------- final polish
CLEAN = None
def clean_counts(raw):
    """word counts from the trusted clean texts only (KJV, the other commentaries)"""
    global CLEAN
    if CLEAN is None:
        CLEAN = collections.Counter()
        for ts, trusted in clean_corpus(raw):
            if trusted: CLEAN.update(ts)
    return CLEAN

ROMAN_L = re.compile(r'^I(x[xvil]{0,6})$')
SHORT_OK = set('the for him his her see son you out one not but and are was who ver'.split())
_affix = None
def affixes():
    """beginnings and endings of common clean words: an unknown token that is one of these is most
    likely a fragment of a word broken by the OCR, not a misread word"""
    global _affix
    if _affix is None:
        pre, suf = set(), set()
        for w, c in CLEAN.items():
            if c < 50 or len(w) < 6: continue
            for k in range(3, min(8, len(w) - 1)):
                pre.add(w[:k]); suf.add(w[-k:])
        _affix = (pre, suf)
    return _affix

def systematic(lw):
    """misreadings that are never a real word: italic J as F, 'th' as 'ch', 'h' as 'li'"""
    out = set()
    if lw[0] == 'f': out.add('j' + lw[1:])
    if lw.startswith('ch'): out.add('th' + lw[2:])
    i = lw.find('li')
    while i >= 0:
        out.add(lw[:i] + 'h' + lw[i + 2:]); i = lw.find('li', i + 1)
    return out

ISRAEL = re.compile(r'^(?:[A-Z1/][a-z]?|[a-z]{1,2})?[ſs]?rael(ites?|itish|itess)?$')
EXPLICIT = {'ihe': 'the', 'rhe': 'the', 'tbe': 'the', 'jarcbi': 'Jarchi', 'kimcbi': 'Kimchi', 'bur': 'but', 'ews': 'Jews', 'yews': 'Jews',
            'foall': 'shall', 'foalt': 'shalt', 'yordan': 'Jordan', 'jf': 'if', 'vou': 'you', 'tothe': 'to the', 'thethe': 'the',
            'iwill': 'I will', 'itis': 'it is', 'philifines': 'Philistines', 'afyria': 'Assyria', 'afyrian': 'Assyrian',
            'yonathan': 'Jonathan', 'zargum': 'Targum', 'turgum': 'Targum', 'nebuchadnexzar': 'Nebuchadnezzar', 'abjalom': 'Absalom',
            'jsa': 'Isa', 'fsal': 'Psal', 'exra': 'Ezra', 'sepiuagint': 'Septuagint', 'ahd': 'and', 'jsaac': 'Isaac', 'jaac': 'Isaac',
            'feru': 'Jeru', 'febovah': 'Jehovah', 'febpvah': 'Jehovah', 'jebovah': 'Jehovah', 'fehovah': 'Jehovah', 'perfic': 'Persic', 'erhiopic': 'Ethiopic', 'ethiopick': 'Ethiopic'}
_pol = {}
def polish_word(w):
    """fix a frequent OCR misreading that the token-level cleanup let through: italic J read as F
    (Fesus, Fews), the ct ligature read as & (respe&t), 'tlie' for 'the', 'I' for 'l' in Roman
    numerals (Ixxvii). Only words never seen in the clean texts are touched, and only when one
    simple misreading turns them into a common word."""
    if w in _pol: return _pol[w]
    r = w
    m = ROMAN_L.match(w)
    if m and re.fullmatch(r'l?x{0,4}(?:ix|iv|v?i{0,3})', 'l' + m.group(1).replace('l', 'i')):
        r = 'l' + m.group(1).replace('l', 'i')
    elif '&' in w:
        cand = re.sub(r'&t?', 'ct', w)
        if CLEAN.get(cand.lower(), 0) >= 3: r = cand
    elif ISRAEL.match(w) and not w.startswith('Israel'):
        r = 'Israel' + (ISRAEL.match(w).group(1) or '')
    elif w.lower() in EXPLICIT:
        nb = EXPLICIT[w.lower()]
        r = nb[0].upper() + nb[1:] if w[:1].isupper() and not nb[0] == 'I' else nb
    else:
        lw = w.lower()
        sysbest = max((CLEAN.get(v, 0) for v in systematic(lw)), default=0) if len(lw) >= 3 else 0
        if (CLEAN.get(lw, 0) < 3 or sysbest >= 2000 * CLEAN.get(lw, 0)) and len(lw) >= 3:
            if LEX.get(lw, 0) >= 3:
                cands = systematic(lw)       # a word the scans use often: only the sure fixes
            else:
                pre, suf = affixes()
                cands = set() if (lw in suf or (len(lw) >= 5 and lw in pre)) else set(variants(lw, 1)) | systematic(lw)
            best = max(cands, key=lambda v: CLEAN.get(v, 0), default=None)
            bc = CLEAN.get(best, 0) if best else 0
            if best and (len(best) >= 4 or best in SHORT_OK) and bc >= max(50, 5 * LEX.get(lw, 0)):
                nb = best
                if w[:1].isupper() or (lw[0] == 'f' and nb[0] == 'j'): nb = nb[0].upper() + nb[1:]
                if w.isupper() and len(w) > 1: nb = nb.upper()
                r = nb
    _pol[w] = r
    return r

POL_RE = re.compile(r"(?<![A-Za-z&])([A-Za-z]+(?:&t?[a-z]*)?)(?![A-Za-z])")
def polish(text):
    text = re.sub(r'\b[JI1][sſf/]rae[/l]\b', 'Israel', text)        # italic 'Iſrael' read as 'Jsrae/'
    text = re.sub(r'(?<=[A-Za-z])/(?=[a-z])', 's', text)      # italic long s read as '/' (Mo/es, J/rael)
    return POL_RE.sub(lambda m: polish_word(m.group(1)), text)

def trim_tail(t):
    """drop a few stray tokens after the last punctuation (a chapter heading or drop capital of the
    next section, read as noise: 'HAP.', 'The TIN 9', '4 Py')"""
    t = re.sub(r'\s+(?:C\W?H\W?A\W?P?|HAP|CHAR)\W*(?:[IVXLC1]+\W*)?$', '', t)
    m = re.match(r'^(.*[.,;:?!)\]])\s+((?:\S+\s+){0,4}\S+)\s*$', t, re.S)
    if m:
        tail = m.group(2).split()
        bad = sum(1 for w in tail if not valid(w) or re.fullmatch(r'[A-Z]{2,}\W*|\W*\d+\W*|The|THE', w))
        alpha_bad = any(re.search('[A-Za-z]', w) and (not valid(w) or re.fullmatch(r'[A-Z]{2,}\W*|The|THE', w)) for w in tail)
        if alpha_bad and bad >= max(1, len(tail) - 1) and not re.search(r'[.?!]$', tail[-1]):
            return m.group(1).rstrip(',')
    return t

def polish_doc(doc):
    def pb(b):
        if isinstance(b, str): return trim_tail(polish(b))
        b = dict(b); b['text'] = polish(b['text']); return b
    doc['intro'] = [pb(b) for b in doc.get('intro', [])]
    if doc['intro']: doc['intro'][0] = fix_dropcap(doc['intro'][0])
    for e in doc['entries']:
        e['blocks'] = [pb(b) for b in e['blocks']]
        if e['verse'] == 0 and isinstance(e['blocks'][0], str): e['blocks'][0] = fix_dropcap(e['blocks'][0])
    return doc

# ----------------------------------------------------------------------------- validate & write
def finalize(b, data, report):
    chs = kjv(b)
    seen = {}
    ents = []
    for e in data['entries']:
        c, v = e['chapter'], e['verse']
        if not (1 <= c <= len(chs)) or not (0 <= v <= len(chs[c - 1])):
            continue
        if 'endVerse' in e and not (v < e['endVerse'] <= len(chs[c - 1])):
            del e['endVerse']
        blocks = [x for x in e.get('blocks', []) if (x if isinstance(x, str) else x.get('text'))]
        if not blocks: continue
        k = (c, v)
        if k in seen:  # duplicate key: append text
            seen[k]['blocks'].extend(blocks); continue
        e['blocks'] = blocks
        seen[k] = e; ents.append(e)
    ents.sort(key=lambda e: (e['chapter'], e['verse']))
    doc = polish_doc({'book': b, 'intro': data['intro'], 'entries': ents})
    report[b] = stats(b, doc)
    return doc

def ch_cover(ents, c):
    cov = set()
    for e in ents:
        if e['chapter'] == c and e['verse'] > 0:
            cov.update(range(e['verse'], e.get('endVerse', e['verse']) + 1))
    return len(cov)

def bad_rate(ents):
    words = [w for e in ents for x in e['blocks'] for w in (x if isinstance(x, str) else x['text']).split() if re.search('[A-Za-z]', w)]
    return sum(1 for w in words if not valid(w)) / max(1, len(words))

def combine(b, d1, d2):
    """two readings of the same book (each scan leading in turn): keep, chapter by chapter, the one
    that found more of Gill's verse notes (on a tie, the cleaner text)"""
    if not d1: return d2
    if not d2: return d1
    out = []
    for c in range(1, len(kjv(b)) + 1):
        e1 = [e for e in d1['entries'] if e['chapter'] == c]; e2 = [e for e in d2['entries'] if e['chapter'] == c]
        k1, k2 = ch_cover(e1, c), ch_cover(e2, c)
        if (k2, bool(e2)) > (k1, bool(e1)) or (k1 == k2 and e2 and bad_rate(e2) < bad_rate(e1)):
            pick, other = e2, e1
        else:
            pick, other = e1, e2
        if not any(e['verse'] == 0 for e in pick):      # borrow the chapter summary from the other reading
            pick = [e for e in other if e['verse'] == 0] + pick
        out += pick
    intro = d1['intro'] if sum(map(len, d1['intro'])) >= sum(map(len, d2['intro'])) else d2['intro']
    return {'book': b, 'intro': intro, 'entries': out}

def stats(b, doc):
    chs = kjv(b); ents = doc['entries']
    covered = collections.defaultdict(set)
    for e in ents:
        for vv in range(e['verse'], e.get('endVerse', e['verse']) + 1): covered[e['chapter']].add(vv)
    missing_ch = [c + 1 for c in range(len(chs)) if not covered.get(c + 1)]
    nverses = sum(len(x) for x in chs)
    cov = sum(len([v for v in covered[c] if v > 0]) for c in covered)
    low = [c + 1 for c in range(len(chs)) if len([v for v in covered.get(c + 1, ()) if v > 0]) < 0.5 * len(chs[c])]
    return {'entries': len(ents), 'verses_covered': cov, 'verses': nverses, 'missing_chapters': missing_ch, 'low_chapters': low,
            'chapter_intros': sum(1 for e in ents if e['verse'] == 0)}

def repolish(raw, specs):
    """re-run the final word fixes on books already written (after the fixes were extended)"""
    global LEX
    clean_counts(raw)
    for spec in specs:
        name, books = spec.split(':')
        LEX = json.load(open(os.path.join(raw, 'merged_' + name + '.json')))['lex']
        _pol.clear()
        for b in books.split('+'):
            fn = os.path.join(OUT, b + '.cmt')
            doc = polish_doc(json.load(open(fn)))
            with open(fn, 'w') as f:
                json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
            print('repolished', b, os.path.getsize(fn))

def main():
    global REUSE, OUT
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw', default=os.path.join(ROOT, '.cache', 'gill'))
    ap.add_argument('--only', default='')
    ap.add_argument('--min-coverage', type=float, default=0.50)
    ap.add_argument('--reuse', action='store_true', help='reuse the cached merged token stream')
    ap.add_argument('--out', default=OUT, help='output folder (for trial runs)')
    ap.add_argument('--repolish', default='', help='GROUP:BOOK,...: apply the final polish again to written books')
    ap.add_argument('--write-all', action='store_true', help='also write books that fail the checks (trial runs)')
    ap.add_argument('--swap', default='', help='comma-separated group names: use the secondary scan as primary (trial runs)')
    args = ap.parse_args()
    REUSE = args.reuse
    if args.repolish:
        repolish(os.path.abspath(args.raw), args.repolish.split(','))
        return
    OUT = os.path.abspath(args.out)
    for g in GROUPS:
        if g['name'] in args.swap.split(',') and g['secondary']:
            g['primary'], g['secondary'] = g['secondary'][0], [g['primary']] + g['secondary'][1:]
            g['name'] += 'swap'
    raw = os.path.abspath(args.raw)
    os.makedirs(raw, exist_ok=True)
    only = set()
    for x in args.only.split(','):
        x = x.strip()
        if x == 'NT': only |= set(NT_BOOKS)
        elif x == 'OT': only |= set(OT_BOOKS)
        elif x: only.add(x)
    os.makedirs(OUT, exist_ok=True)
    clean_counts(raw)
    report = {}
    written = []
    for g in GROUPS:
        if only and not (only & set(g['books'])): continue
        books, st = build_group(raw, g, only, report)
        docs = collections.OrderedDict((b, finalize(b, data, report)) for b, data in books.items())
        if g.get('both') and g['secondary'] and not g['name'].endswith('swap'):
            g2 = dict(g, name=g['name'] + 'swap', primary=g['secondary'][0], secondary=[g['primary']] + g['secondary'][1:])
            books2, _ = build_group(raw, g2, only, {})
            for b, data in books2.items():
                docs[b] = combine(b, docs.get(b), finalize(b, data, {}))
                report[b] = stats(b, docs[b])
        for b, doc in docs.items():
            r = report[b]
            ok = r['verses_covered'] >= args.min_coverage * r['verses'] and not r['missing_chapters']
            r['written'] = ok
            words = [w for e in doc['entries'] for x in e['blocks'] for w in x.split() if re.search('[A-Za-z]', w)]
            r['unknown_word_rate'] = round(sum(1 for w in words if not valid(w)) / max(1, len(words)), 4)
            fn = os.path.join(OUT, b + '.cmt')
            if ok or args.write_all:
                with open(fn, 'w') as f:
                    json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
                written.append(b)
                r['bytes'] = os.path.getsize(fn)
            elif os.path.exists(fn):
                os.remove(fn)
    present = [b for b in OT_BOOKS + NT_BOOKS if os.path.exists(os.path.join(OUT, b + '.cmt'))]
    meta = {
        'id': 'gill', 'title': 'Exposition of the Old and New Testaments', 'shortTitle': 'John Gill',
        'author': 'John Gill', 'year': 1746,
        'description': 'The Baptist pastor John Gill’s verse-by-verse Exposition (1746–1766), rich in Reformed doctrine '
                       'and Jewish learning. Transcribed from scans of the original 18th-century printings, with Gill’s '
                       'spelling kept and his footnotes omitted; expect occasional OCR misreadings.',
        'source': 'https://archive.org/details/bim_eighteenth-century_an-exposition-of-the-new_1746_1',
        'license': 'public-domain',
        'books': present,
    }
    with open(os.path.join(OUT, 'meta.json'), 'w') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    rp = os.path.join(raw, 'report.json')
    old = json.load(open(rp)) if os.path.exists(rp) else {}
    old.update(report)
    json.dump(old, open(rp, 'w'), indent=1)
    for b, r in report.items():
        print(b, r)

if __name__ == '__main__':
    main()
