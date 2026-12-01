"""Convert HeartCry 'Biblical Foundations' study-book PDFs (via pdftohtml -xml) into
library .book JSON. Mechanical conversion only: no wording changes.

usage: python3 -I hc_convert.py <config.json> <outdir> [--debug]
"""
import sys, re, json, html, collections, os

SUP = str.maketrans('0123456789', '⁰¹²³⁴⁵⁶⁷⁸⁹')
HEB = re.compile(r'[֐-׿]')


class Seg:
    __slots__ = ('top', 'left', 'width', 'height', 'size', 'family', 'color', 'text', 'raw')

    def __init__(self, top, left, width, height, spec, text):
        self.top, self.left, self.width, self.height = top, left, width, height
        self.size, self.family, self.color = spec
        self.text = text

    @property
    def right(self):
        return self.left + self.width


def load(path):
    x = open(path, encoding='utf-8').read()
    specs = {}
    for m in re.finditer(r'<fontspec id="(\d+)" size="(-?\d+)" family="([^"]+)" color="([^"]+)"', x):
        fam = m.group(3).split('+', 1)[-1]
        specs[m.group(1)] = (int(m.group(2)), fam, m.group(4).lower())
    pages = []
    for pm in re.finditer(r'<page number="(\d+)"[^>]*height="(\d+)" width="(\d+)">(.*?)</page>', x, re.S):
        num, ph, pw = int(pm.group(1)), int(pm.group(2)), int(pm.group(3))
        segs = []
        for m in re.finditer(r'<text top="(-?\d+)" left="(-?\d+)" width="(\d+)" height="(\d+)" font="(\d+)">(.*?)</text>', pm.group(4), re.S):
            t = html.unescape(re.sub(r'<[^>]+>', '', m.group(6)))
            segs.append(Seg(int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4)), specs[m.group(5)], t))
        pages.append((num, pw, ph, segs))
    return pages


def keep_seg(s, pw):
    if s.color == '#ffffff':
        return False
    if not s.text.strip():
        return False
    if s.left >= pw - 5 or s.right <= 0:
        return False
    if s.top < 30:
        return False
    if s.top >= 1130 and s.size <= 16 and 'Heavy' in s.family:  # page number
        return False
    return True


def fix_hebrew(t):
    # pdftohtml emits Hebrew in visual (left-to-right) order: reverse the words and
    # move leading punctuation back to the end of each word.
    toks = t.strip().split()
    out = []
    for tok in reversed(toks):
        m = re.match(r'^([.,:;]+)(.*)$', tok)
        if m and HEB.search(m.group(2)):
            tok = m.group(2) + m.group(1)
        out.append(tok)
    return ' '.join(out)


def group_lines(segs):
    segs = sorted(segs, key=lambda s: (s.top, s.left))
    lines = []
    for s in segs:
        placed = False
        for ln in reversed(lines[-3:]):
            if abs(s.top - ln[0].top) <= 10 or (s.size <= 10 and abs(s.top - ln[0].top) <= 14):
                ln.append(s)
                placed = True
                break
        if not placed:
            lines.append([s])
    for ln in lines:
        ln.sort(key=lambda s: s.left)
    lines.sort(key=lambda ln: min(s.top for s in ln))
    return lines


def seg_texts(ln):
    """Apply per-segment case/script fixes; returns list of (seg, text)."""
    sc = [s for s in ln if 'SC700' in s.family and s.text.strip()]
    big = max((s.size for s in sc), default=0)
    small = min((s.size for s in sc), default=0)
    body_sizes = [s.size for s in ln if s.size > 12 and s.text.strip()]
    maxsize = max(body_sizes, default=0)
    out = []
    for s in ln:
        t = s.text
        if 'SC700' in s.family:
            if big != small and s.size == big:
                t = t.upper()
            elif big != small:
                t = t.lower()
            else:
                t = t  # single-size small caps: leave as extracted
        elif 'Light' in s.family:
            t = t.upper()
        if HEB.search(t):
            t = fix_hebrew(t)
        if s.size <= 10 and re.fullmatch(r'\s*\d+\s*', t) and maxsize > 12:
            t = t.strip().translate(SUP)
        out.append((s, t))
    return out


def join_segs(pairs):
    txt = ''
    prev = None
    for s, t in pairs:
        if prev is not None:
            if not (txt.endswith(' ') or t.startswith(' ')):
                gap = s.left - prev.right
                if gap > 3 and not t[:1] in '⁰¹²³⁴⁵⁶⁷⁸⁹':
                    txt += ' '
        txt += t
        prev = s
    return re.sub(r'\s+', ' ', txt).strip()


class Line:
    def __init__(self, page, top, left, text, segs, role, cls, width):
        self.page, self.top, self.left, self.text, self.segs = page, top, left, text, segs
        self.role, self.cls, self.width = role, cls, width


def is_chapter_seg(s):
    return s.size >= 36 and s.size <= 40 and 'Black' in s.family and s.color == '#50545d'


def classify(pairs, top, pnum):
    segs = [s for s, t in pairs if t.strip()]
    texts = [t for s, t in pairs if t.strip()]
    if not segs:
        return None, None
    s0 = segs[0]
    full = join_segs(pairs)
    if all(is_chapter_seg(s) for s in segs):
        return 'chapter', 'h'
    if all(s.size == 29 and 'Heavy' in s.family for s in segs) and full.startswith('HeartCry Missionary Society at a Glance'):
        return 'chapter', 'h'
    if all(s.size >= 40 or (s.size == 36 and s.color == '#231f20') for s in segs):
        return 'cover', 'h'
    if all(s.size == 45 for s in segs):
        return 'cover', 'h'
    if all(('Light' in s.family and s.size == 27) for s in segs):
        return 'cover', 'h'
    # footnotes
    if top >= 950 and s0.size <= 10 and re.fullmatch(r'\s*[\d⁰¹²³⁴⁵⁶⁷⁸⁹]+\s*', texts[0]) and len(segs) > 1 and all(s.size <= 15 for s in segs):
        return 'fn', 'fn'
    heading = True
    for s, t in zip(segs, texts):
        hs = ((s.size in (27, 29, 30) and any(k in s.family for k in ('Heavy', 'Light', 'Black', 'Medium')))
              or (s.size == 21 and 'Heavy' in s.family)
              or ('SC700' in s.family)
              or ('Light' in s.family)
              or ('HeavyOblique' in s.family and t.upper() == t))
        if not hs:
            if not re.fullmatch(r'[\s\d.:;,–—\-“”"‘’()]*', t):
                heading = False
                break
    if heading and any(re.search(r'[A-Za-z]', t) for t in texts):
        return 'h', 'h'
    if s0.size == 18 and 'Black' in s0.family and 'Oblique' not in s0.family and full.startswith('Week ') and all('Black' in s.family for s in segs):
        return 'h', 'h'
    # body vs notes by colour of the first substantial segment
    main = [s for s in segs if s.size >= 17]
    col = main[0].color if main else s0.color
    cls = 'notes' if col == '#50545d' else 'body'
    if s0.size in (23, 24) and 'Black' in s0.family:
        cls = 'endorse'
    if top >= 950 and all(s.size <= 15 for s in segs):
        return 'fnc', 'fn'
    return 'text', cls


def page_lines(page):
    num, pw, ph, segs = page
    segs = [s for s in segs if keep_seg(s, pw)]
    off = 27 if num % 2 == 1 else 0
    out = []
    prev_role = None
    for ln in group_lines(segs):
        pairs = seg_texts(ln)
        if all(HEB.search(t) for s, t in pairs if t.strip()):
            pairs = sorted(pairs, key=lambda p: -p[0].left)
            text = ' '.join(t.strip() for s, t in pairs if t.strip())
        else:
            text = join_segs(pairs)
        if not text:
            continue
        top = min(s.top for s in ln if s.size > 10) if any(s.size > 10 for s in ln) else ln[0].top
        role, cls = classify(pairs, top, num)
        if role is None:
            continue
        if role == 'fnc':
            role = 'fn_cont' if prev_role in ('fn', 'fn_cont') else 'text'
            if role == 'text':
                cls = 'body'
        left = ln[0].left - off
        width = max(s.right for s in ln) - ln[0].left
        L = Line(num, top, left, text, ln, role, cls, width)
        firsts = [s for s, t in pairs if t.strip()]
        L.boldlead = bool(firsts) and firsts[0].size == 18 and 'Black' in firsts[0].family and 'Oblique' not in firsts[0].family and firsts[0].text.strip().endswith(':')
        out.append(L)
        prev_role = role
    return out


MARKER = re.compile(r'^(\d{1,2}\.\s|[a-z]\.\s|NOTES:|•\s|\d{1,2}\.$|[a-z]\.$|_{3,})')
TERMINAL = re.compile(r'[.?!:;”"’)]$')


class Dehyphen:
    def __init__(self, vocab_words, vocab_hyph):
        self.words, self.hyph = vocab_words, vocab_hyph
        self.log = []

    def join(self, a, b):
        """Join line a and line b (a may end with hyphen/dash)."""
        a = a.rstrip()
        b = b.lstrip()
        if a.endswith('-') and len(a) >= 2 and a[-2].isalpha() and b[:1].isalpha():
            m1 = re.search(r'([A-Za-z’\'\-]+)-$', a)
            m2 = re.match(r'([A-Za-z’\']+)', b)
            w1 = m1.group(1) if m1 else ''
            w2 = m2.group(1) if m2 else ''
            last1 = w1.split('-')[-1]
            joined = (last1 + w2).lower()
            hy = (w1 + '-' + w2).lower()
            if last1.lower() in ('self', 'well', 'ill', 'half') and not re.match(r'(ish|less|same)', w2.lower()):
                keep = True
                why = 'prefix'
            elif (hy in self.hyph or hy.rstrip('s') in self.hyph) and joined not in self.words and joined.rstrip('s') not in self.words:
                keep = True
                why = 'hyph-seen'
            elif joined in self.words:
                keep = False
                why = 'joined-seen'
            elif hy in self.hyph:
                keep = True
                why = 'hyph-seen2'
            elif last1[:1].isupper() and len(last1) > 1 and (last1.lower() in self.words or last1 in ('God', 'Christ', 'Spirit')):
                keep = True
                why = 'cap-word'
            elif w2[:1].isupper():
                keep = True
                why = 'cap2'
            else:
                keep = False
                why = 'default-join'
            self.log.append((why, w1 + '-|' + w2, 'KEEP' if keep else 'JOIN'))
            return a + b if keep else a[:-1] + b
        if a.endswith('-') and b[:1].isdigit():
            return a + b
        if a.endswith('—') or a.endswith('/'):
            return a + b
        return a + ' ' + b


def build_vocab(all_lines):
    words, hyph = collections.Counter(), collections.Counter()
    for ln in all_lines:
        toks = ln.text.split()
        for i, tok in enumerate(toks):
            w = tok.strip('“”"‘’().,;:!?—–[]')
            if i == len(toks) - 1 and w.endswith('-'):
                continue
            if '-' in w.strip('-'):
                hyph[w.lower()] += 1
                for part in w.split('-'):
                    pass
            elif w.isalpha() or "’" in w:
                words[w.lower()] += 1
    return set(words), set(hyph)


def style(ln):
    s = [x for x in ln.segs if x.text.strip()][0]
    return (s.family.replace('-SC700', ''), s.color) if 'SC700' not in s.family else ('SC', s.color)


def blocks_from_lines(lines, dh, schedule=False):
    """Turn a run of text lines (single chapter) into blocks."""
    blocks = []
    cur = None

    def flush():
        nonlocal cur
        if cur is None:
            return
        lns = cur['lines']
        if cur['kind'] == 'h':
            text = lns[0].text
            for l in lns[1:]:
                text = dh.join(text, l.text)
            blocks.append({'t': 'h', 'text': text})
        else:
            short_lines = len(lns) >= 2 and all(l.width < 680 for l in lns[:-1])
            if len(lns) >= 2 and cur['cls'] == 'body' and lns[0].left >= 75 and all(abs(l.left - lns[0].left) <= 3 for l in lns):
                short_lines = True
            if any(l.text.endswith('-') for l in lns[:-1]) or any(re.match(r'^[a-z]', l.text) for l in lns[1:]):
                short_lines = False
            quote0 = (not cur['marker'] and cur['cls'] == 'body' and all(l.left >= 150 for l in lns))
            if schedule or (short_lines and not cur['marker'] and not quote0 and cur['cls'] != 'endorse'):
                for l in lns:
                    blocks.append({'t': 'v', 'text': l.text})
            else:
                text = lns[0].text
                for l in lns[1:]:
                    text = dh.join(text, l.text)
                quote = (not cur['marker'] and cur['cls'] == 'body' and all(l.left >= 150 for l in lns))
                if cur['cls'] == 'endorse':
                    quote = True
                blocks.append({'t': 'q', 'text': text} if quote else text)
        cur = None

    prev = None
    for ln in lines:
        if ln.role == 'h':
            if cur and cur['kind'] == 'h' and prev is not None and prev.page == ln.page and ln.top - prev.top <= 45 and prev.role == 'h' and style(prev) == style(ln):
                cur['lines'].append(ln)
            else:
                flush()
                cur = {'kind': 'h', 'lines': [ln], 'marker': False, 'cls': 'h'}
            prev = ln
            continue
        marker = bool(MARKER.match(ln.text)) or getattr(ln, 'boldlead', False)
        if re.match(r'^[–—]\s', ln.text) and (prev is None or re.search(r'[.:;!?”"]$', prev.text)):
            marker = True
        cont = (prev is not None and cur is not None and cur['kind'] != 'h' and not marker and ln.cls == cur['cls']
                and not re.search(r'[.?!:;]["”’)]*$', prev.text)
                and (re.match(r'^[a-z0-9]', ln.text) or re.match(r'^[A-Z]_{3,}', ln.text)) and not re.match(r'^[a-z]\.(\s|$)', ln.text)
                and (prev.page != ln.page or ln.top - prev.top <= 60))
        soft = bool(re.match(r'^\(\d{1,2}\)\s', ln.text))
        new = False
        if cont:
            new = False
        elif cur is None or cur['kind'] == 'h':
            new = True
        elif ln.cls != cur['cls']:
            new = True
        elif marker:
            new = True
        else:
            same_page = prev is not None and prev.page == ln.page
            if same_page and ln.top - prev.top > 31:
                new = True
            elif (not same_page and prev.left + prev.width < 740 and re.search(r'[.?!:]["”’)]*$', prev.text)
                  and re.match(r'^[A-Z“"‘]', ln.text)):
                new = True
            elif ln.left > prev.left + 10 and not (cur['marker'] and len(cur['lines']) == 1):
                new = True
            elif schedule:
                new = True
        if new:
            flush()
            cur = {'kind': 'p', 'lines': [ln], 'marker': marker or soft, 'cls': ln.cls}
        else:
            cur['lines'].append(ln)
        prev = ln
    flush()
    return blocks


def convert(cfg, debug=False):
    pages = load(cfg['xml'])
    all_lines = []
    for p in pages:
        all_lines.extend(page_lines(p))
    return pages, all_lines


def assemble(cfg, all_lines, dh):
    skip_pages = set(cfg.get('skip_pages', []))
    front_pages = set(cfg.get('front_pages', []))
    chapters = []
    pending = []  # blocks from divider pages, prepended to next chapter
    cur = None
    buf = []
    fns = []
    title_lines = []
    skip_chapter = False

    def close():
        nonlocal cur, buf, fns
        if cur is None:
            return
        if not skip_chapter:
            sched = cur['title'].startswith('Optional Study Schedule')
            blocks = cur['prefix'] + blocks_from_lines(buf, dh, schedule=sched)
            if fns:
                blocks.append({'t': 'h', 'text': 'Notes'})
                blocks.extend(fns)
            cur['blocks'] = blocks
            chapters.append(cur)
        cur, buf, fns = None, [], []

    i = 0
    lines = [l for l in all_lines if l.page not in skip_pages and l.page not in front_pages]
    fn_cur = None
    in_divider = False
    while i < len(lines):
        ln = lines[i]
        if ln.role == 'chapter':
            tl = [ln]
            while i + 1 < len(lines) and lines[i + 1].role == 'chapter' and lines[i + 1].page == ln.page and lines[i + 1].top - tl[-1].top < 70:
                i += 1
                tl.append(lines[i])
            title = tl[0].text
            for l in tl[1:]:
                title = dh.join(title, l.text)
            title = title.rstrip(':').strip() if title.startswith('HeartCry Missionary Society at a Glance') else title
            if fn_cur is not None:
                fns.append(fn_cur); fn_cur = None
            close()
            skip_chapter = title in cfg.get('skip_chapters', ['Table of Contents'])
            cur = {'title': title, 'prefix': pending}
            pending = []
            in_divider = False
            i += 1
            continue
        if ln.role == 'cover':
            # divider page: collect headings (joined when same size) for the next chapter
            if fn_cur is not None:
                fns.append(fn_cur); fn_cur = None
            close()
            sz = max(s.size for s in ln.segs)
            sz = 'big' if sz >= 40 else sz
            if pending and isinstance(pending[-1], dict) and pending[-1].get('_sz') == sz and pending[-1].get('_pg') == ln.page:
                pending[-1]['text'] = pending[-1]['text'] + ' ' + ln.text
            else:
                pending.append({'t': 'h', 'text': ln.text, '_sz': sz, '_pg': ln.page})
            in_divider = True
            i += 1
            continue
        if in_divider:
            # body text on a divider/title page before the next chapter (e.g. a section title page)
            j = i
            run = []
            while j < len(lines) and lines[j].role not in ('chapter', 'cover'):
                run.append(lines[j]); j += 1
            pending.extend(blocks_from_lines([l for l in run if l.role not in ('fn', 'fn_cont')], dh))
            i = j
            continue
        if ln.role == 'fn':
            if fn_cur is not None:
                fns.append(fn_cur)
            fn_cur = ln.text
            i += 1
            continue
        if ln.role == 'fn_cont':
            fn_cur = dh.join(fn_cur, ln.text) if fn_cur is not None else ln.text
            i += 1
            continue
        if fn_cur is not None:
            fns.append(fn_cur); fn_cur = None
        if cur is None:
            cur = {'title': '?', 'prefix': []}
        buf.append(ln)
        i += 1
    if fn_cur is not None:
        fns.append(fn_cur)
    close()
    for ch in chapters:
        for b in ch['blocks']:
            if isinstance(b, dict):
                b.pop('_sz', None); b.pop('_pg', None)
    return chapters


def front_matter(cfg, all_lines, dh):
    """Endorsement page(s) and the book's own copyright page, kept as printed."""
    end_lines = [l for l in all_lines if l.page in cfg.get('endorse_pages', [])]
    copy_lines = [l for l in all_lines if l.page in cfg.get('copyright_pages', [])]
    endorse = []
    cur = None
    for l in end_lines:
        if l.cls == 'endorse':
            if cur is not None and cur['k'] == 'q':
                cur['lines'].append(l)
            else:
                if cur: endorse.append(cur)
                cur = {'k': 'q', 'lines': [l]}
        else:
            if cur is not None and cur['k'] == 'a' and l.top - cur['lines'][-1].top < 30:
                cur['lines'].append(l)
            else:
                if cur: endorse.append(cur)
                cur = {'k': 'a', 'lines': [l]}
    if cur: endorse.append(cur)
    eblocks = []
    for e in endorse:
        t = e['lines'][0].text
        for l in e['lines'][1:]:
            t = dh.join(t, l.text)
        t = re.sub(r'\s*·\s*$', '', t).strip()
        if not t or t == '·':
            continue
        eblocks.append({'t': 'q', 'text': t} if e['k'] == 'q' else t)
    cblocks = []
    # copyright page: keep each printed line; join hyphenated paragraph lines
    para = None
    prev = None
    for l in copy_lines:
        if l.role == 'cover':
            continue
        if prev is not None and para is not None and l.top - prev.top < 26 and prev.width > 600:
            para = dh.join(para, l.text)
        else:
            if para is not None:
                cblocks.append(para)
            para = l.text
        prev = l
    if para is not None:
        cblocks.append(para)
    # glue the registered-trademark sign that sits on its own line
    out = []
    for b in cblocks:
        if b == '®' and out:
            out[-1] = out[-1] + '®'
        else:
            out.append(b)
    return eblocks, out


def main():
    cfg = json.load(open(sys.argv[1]))
    outdir = sys.argv[2]
    debug = '--debug' in sys.argv
    books = cfg['books']
    parsed = {}
    every = []
    for b in books:
        pages, lines = convert(b)
        parsed[b['id']] = lines
        every.extend(lines)
    words, hyph = build_vocab(every)
    extra = cfg.get('extra_vocab_file')
    if extra and os.path.exists(extra):
        for w in open(extra, encoding='utf-8').read().split():
            w = w.strip('“”"‘’().,;:!?—–[]').lower()
            if '-' in w.strip('-'):
                hyph.add(w)
            elif w.isalpha():
                words.add(w)
    for b in books:
        dh = Dehyphen(words, hyph)
        lines = parsed[b['id']]
        eblocks, cblocks = front_matter(b, lines, dh)
        chapters = assemble(b, lines, dh)
        credit = b['credit']
        first = [
            credit,
            'This article originally appeared here at www.heartcrymissionary.com: ' + b['source'],
        ] + cblocks
        out_ch = [{'title': 'Copyright', 'blocks': first}]
        if eblocks:
            out_ch.append({'title': 'Commendations', 'blocks': eblocks})
        tcount = collections.Counter(ch['title'] for ch in chapters)
        for ch in chapters:
            title = ch['title']
            bl = ch['blocks']
            if bl and isinstance(bl[0], dict) and bl[0]['t'] == 'h':
                m = re.match(r'^(Part (One|Two|Three|Four|Five|Six)):', bl[0]['text'])
                if m and '(Part' not in title:
                    title = title + ' (' + m.group(1) + ')'
            out_ch.append({'title': title, 'blocks': bl})
        book = {
            'id': b['id'], 'title': b['title'], 'author': b['author'], 'year': b['year'],
            'category': b['category'], 'description': b['description'],
            'source': b['source'], 'license': 'used-by-permission', 'copyright': credit,
            'chapters': out_ch,
        }
        path = os.path.join(outdir, b['id'] + '.book')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(book, f, ensure_ascii=False, separators=(',', ':'))
        if debug:
            with open(os.path.join(cfg['debugdir'], b['id'] + '.dehyphen.tsv'), 'w', encoding='utf-8') as f:
                for r in dh.log:
                    f.write('\t'.join(r) + '\n')
        print(b['id'], len(out_ch), 'chapters', os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    main()
