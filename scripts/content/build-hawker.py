#!/usr/bin/env python3
"""Build content/devotionals/hawker/ (Robert Hawker, The Poor Man's Morning Portion and
The Poor Man's Evening Portion) from Internet Archive OCR text of public-domain printings.

Sources (all public domain, scanned by the Internet Archive):
  primary (both portions, interleaved, every reading dated "JANUARY 1." / "MORNING.—" / "EVENING.—"):
    https://archive.org/details/worksofrevrobert08hawk
      The Works of the Rev. Robert Hawker, D.D., vol. VIII (London: Ebenezer Palmer, 1831)
  witnesses, Morning Portion:
    https://archive.org/details/poormansmorningp00hawk      (1819 printing)
    https://archive.org/details/poormansmorningp00hawk_0    (1845 printing)
    https://archive.org/details/poormansmornin00hawk        (1845 printing, another copy)
  witnesses, Evening Portion:
    https://archive.org/details/poormanseveningp00hawk      (1845 printing)
    https://archive.org/details/MN41397ucmf_4               (1845 printing, microfilm)
  Spell-check vocabulary and the shared OCR machinery come from scripts/content/build-jay.py
  (an-array-of-english-words + every word of content/bible/kjv).

Method: the primary volume is read from its OCR word-coordinate XML (indented lines start
paragraphs) and segmented by its date headings and MORNING/EVENING markers (a reading whose
marker or date heading is illegible is placed by the sequence; the 1831 printing labels the
morning of August 11 "EVENING" by mistake, which the sequence corrects).  Each reading is then
found in every witness scan by its opening words, the witness texts are aligned word by word
with the primary, and wherever the primary has an OCR misreading and a witness has a dictionary
word, the witness wins.  Remaining slips are repaired by common OCR confusions, references are
parsed and checked against the KJV (and the quoted text corrected against the KJV wording).
A log is written to RAW_DIR/build-report.txt.

Usage (re-runnable; downloads anything missing into RAW_DIR; downloads are data only):
  python3 -I scripts/content/build-hawker.py [RAW_DIR]
RAW_DIR defaults to <system temp dir>/raw-devotionals/hawker.
"""
import collections
import importlib.util
import json
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "content", "devotionals", "hawker")

_spec = importlib.util.spec_from_file_location("build_jay", os.path.join(HERE, "build-jay.py"))
jay = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(jay)

PRIMARY = "worksofrevrobert08hawk"
WITNESSES = {
    "morning": ["poormansmorningp00hawk_0", "poormansmorningp00hawk", "poormansmornin00hawk"],
    "evening": ["poormanseveningp00hawk", "MN41397ucmf_4"],
}
MONTHS = jay.MONTHS
DAYS = jay.DAYS_IN_MONTH
EXPECTED = [(m, d) for m in range(1, 13) for d in range(1, DAYS[m - 1] + 1)]
POS = {md: k for k, md in enumerate(EXPECTED)}

# ----------------------------------------------------------------------------- headers

_jay_is_header = jay.is_header
EXTRA_HEADERS = [
    re.compile(r"^\W*\d{0,4}\W*\s*TH\w\s+P\w{2,4}\s+\w{2,4}'?\s?\w?\W*\s*\d{0,4}\W*$", re.I),   # THE POOR MAN'S
    re.compile(r"^\W*\d{0,4}\W*\s*(POOR\s+)?\w{2,4}'?S\s+(MORNING|EVENING)\s+P\w+\W*\s*\d{0,4}\W*$", re.I),
    re.compile(r"^\W*\d{0,4}\W*\s*[A-Z]{3,9}\.?\s*\d{0,2}\s*[.,]?\s*\d{1,4}\W*$"),           # JANUARY. 11 / JANUARY 3. 5
    re.compile(r"^\W*\d{1,4}\W*\s*[A-Z]{3,9}\s*\d{0,2}\W*$"),                                    # 12 JANUARY 2.
    re.compile(r"^\W*VOL\.?\s+[IVXL]+\.?\s*\w{0,3}\W*$", re.I),                                  # VOL. VIII. 2 G
    re.compile(r"^\W*\d{0,4}\W*\s*T\w{1,2}\W?\s+\S{3,6}\s+m\w{1,2}'?\s?s\W*\s*\d{0,4}\W*$"),          # 508 TUK POOR man's
    re.compile(r"^\W*(?:V\w{1,2}\W+)?[VvY][IiLlMmNnRrfF1]{1,4}[.,]?\s*\d?\s*[A-Z]{0,2}\W*$"),       # VOL. Vllf. 3 B
    re.compile(r"^\W*\d?\s*[A-Z]\W*\s*\d{2,4}\s+TH\w{1,2}\W*$"),                                    # 3 V 818 THli
]


RUNNING = re.compile(r"M\W?[O0]\W?[RKH]\W?N|[EK]\W?V\W?[EKB]\W?N|P\W?[O0]\W?[RI1]\W?[TI]|P\W?[O0][O0]R|^\W*TH[EK]\b")


def is_header(line):
    if len(line) < 48 and any(p.match(line) for p in EXTRA_HEADERS):
        return True
    if len(line) < 34 and re.search(r"\bm\w{1,2}\W|MAN", line) and \
            re.search(r"P\W?[O0o]\W?[O0o]\W?[RKHI]|P\W?[O0]{2}|POO|I'O", line) and len(line.split()) <= 5:
        return True                                         # 172 THli POOR man's
    if len(line) < 20 and re.match(r"^\W*V\s?[O0]\s?L\W", line):
        return True                                         # VOL. vm. s  (signature mark)
    # garbled running title "MORNING AND EVENING PORTIONS. 359" / "THE POOR MAN'S"
    letters_ = re.sub(r"[^A-Za-z]", "", line)
    if len(line) < 48 and len(letters_) >= 6 and (RUNNING.search(line) or re.search(r"\bAN[DI1]\b", line)) and \
            sum(c.isupper() for c in letters_) >= 0.7 * len(letters_):
        return True
    return _jay_is_header(line)


jay.is_header = is_header


def norm(s):
    return jay.norm_line(s.replace("¬", "-"))


def lines_of(raw_dir, ident, xml):
    if xml:
        lines = jay.load_xml_lines(raw_dir, ident)
        out = []
        for ln in lines:
            nl = jay.Line(norm(ln))
            nl.indent, nl.left_rel = ln.indent, ln.left_rel
            out.append(nl)
        return out
    return [jay.Line(norm(x)) for x in jay.load_text(raw_dir, ident).splitlines()]


# ----------------------------------------------------------------------------- primary

DATE_HEAD = re.compile(r"^\W{0,3}([A-Za-z]{3,10})\s*[.,]?\s*([0-9IlSO]{1,2})\s*[.,:;]?\W{0,2}$")
MARK = re.compile(r"^\W{0,3}([A-Za-z\[\]|]{5,9})\s*[.,:;]?\s*(?:[—\-~]+|(?=\"))\s*(.*)$")


def marker_kind(word):
    w = re.sub(r"[^A-Z]", "", word.upper().replace("[", "I").replace("|", "I").replace("]", "I"))
    if len(w) < 5:
        return None
    import difflib
    if difflib.SequenceMatcher(None, w, "MORNING").ratio() >= 0.65 and w[0] in "MNJH":
        return "M"
    if difflib.SequenceMatcher(None, w, "EVENING").ratio() >= 0.65 and w[0] in "EB":
        return "E"
    return None


def segment_primary(lines, report):
    start = next(i for i, l in enumerate(lines) if re.match(r"^\W*JANUARY\s+1\W*$", l)
                 and any(marker_kind(MARK.match(x).group(1)) == "M" for x in lines[i + 1:i + 4]
                         if x and MARK.match(x)))
    end = next(i for i in range(start, len(lines)) if re.match(r"^\W*PASSAGES\s+OF\s+SCRIPTURE", lines[i]))
    events = []
    for i in range(start, end):
        ln = lines[i]
        m = DATE_HEAD.match(ln)
        if m and len(ln) < 20:
            mon, day = jay.month_of(m.group(1), 0.7), jay.day_of(m.group(2))
            if mon and day and (mon, day) in POS:
                events.append((i, "D", POS[(mon, day)], None))
                continue
            if re.match(r"^\W*[A-Z]{3,9}\s+\d{1,2}\.\W*$", ln):
                events.append((i, "D", None, None))      # a date heading too garbled to read
                continue
        m = MARK.match(ln)
        if m:
            k = marker_kind(m.group(1)) if sum(ch.isupper() for ch in m.group(1)) >= 4 else None
            if k and re.match(r"^\W*[\"'*(A-Z]", m.group(2) or '"'):
                events.append((i, k, None, m.group(2)))
    # date anchors: the longest chain of date headings in calendar order
    # the same date printed twice ("JUNE 6." for June 5 and June 6): the first is the day before
    seen_d = [e for e in events if e[1] == "D" and e[2] is not None]
    for q in range(1, len(seen_d)):
        a, b = seen_d[q - 1], seen_d[q]
        if a[2] == b[2] and (q < 2 or seen_d[q - 2][2] == a[2] - 2):
            k = events.index(a)
            events[k] = (a[0], "D", a[2] - 1, None)
            report.append("primary: date heading %d/%d printed twice; the first is %d/%d (line %d)"
                          % (EXPECTED[a[2]] + EXPECTED[a[2] - 1] + (a[0],)))
    unknown = [e for e in events if e[1] == "D" and e[2] is None]
    dates = [e for e in events if e[1] == "D" and e[2] is not None]
    best, prev = [1] * len(dates), [-1] * len(dates)
    for x in range(len(dates)):
        for y in range(max(0, x - 40), x):
            if dates[y][2] < dates[x][2] and best[y] + 1 > best[x]:
                best[x], prev[x] = best[y] + 1, y
    x = max(range(len(dates)), key=lambda k: best[k])
    chain = []
    while x != -1:
        chain.append(dates[x])
        x = prev[x]
    chain.reverse()
    for d in dates:
        if d not in chain:
            report.append("primary: ignored date heading %d/%d at line %d" % (EXPECTED[d[2]] + (d[0],)))
    anchors = [(start - 1, -1)] + [(d[0], d[2]) for d in chain] + [(end, len(EXPECTED))]
    marks = [e for e in events if e[1] in "ME"]
    slots = {}   # (pos, period) -> (line, inline)
    for (la, pa), (lb, pb) in zip(anchors, anchors[1:]):
        if pa < 0:
            continue
        days = list(range(pa, pb))
        ms = [e for e in marks if la < e[0] < lb]
        want = [(d, p) for d in days for p in ("morning", "evening")]
        if len(days) > 1:
            report.append("primary: date heading illegible for %s" % ", ".join("%d/%d" % EXPECTED[d] for d in days[1:]))
        # a misprinted date heading ("MAY 3." for May 5, "JUNE 6." twice) still divides the days
        odd = sorted(e[0] for e in dates + unknown if la < e[0] < lb and e not in chain)
        if len(days) > 1 and len(odd) == len(days) - 1:
            bounds = [la] + odd + [lb]
            parts_ = [[e for e in marks if bounds[q] < e[0] < bounds[q + 1]] for q in range(len(days))]
            if all(len(x) == 2 for x in parts_):
                for d, x in zip(days, parts_):
                    report.append("primary: %d/%d has a misprinted or misread date heading" % EXPECTED[d])
                    slots[(d, "morning")] = (x[0][0], x[0][3])
                    slots[(d, "evening")] = (x[1][0], x[1][3])
                continue
        if len(ms) == len(want):
            for (d, p), e in zip(want, ms):
                if (p == "morning") != (e[1] == "M"):
                    report.append("primary: %d/%d %s is marked %s (line %d)" % (EXPECTED[d] + (p, e[1], e[0])))
                slots[(d, p)] = (e[0], e[3])
            continue
        # fewer (or more) markers than readings: follow the labels
        k = 0
        for d in days:
            for p in ("morning", "evening"):
                lab = "M" if p == "morning" else "E"
                if k < len(ms) and ms[k][1] == lab:
                    slots[(d, p)] = (ms[k][0], ms[k][3])
                    k += 1
                elif p == "morning" and d == pa:
                    report.append("primary: %d/%d morning marker illegible; reading follows the date (line %d)"
                                  % (EXPECTED[d] + (la,)))
                    slots[(d, p)] = (la, None)
                else:
                    report.append("primary: %d/%d %s not found" % (EXPECTED[d] + (p,)))
        if k != len(ms):
            report.append("primary: %d unused markers between lines %d and %d" % (len(ms) - k, la, lb))
    # spans
    starts = sorted(set([v[0] for v in slots.values()] + [e[0] for e in events if e[1] == "D"]))
    out = {}
    for (pos, period), (i, inline) in slots.items():
        stop = next((s for s in starts if s > i), end)
        out[(pos, period)] = (i, stop, inline)
    return out


TITLE_REF = re.compile(r"^(.*?)[\u2014\-~]+\s*((?:Ps|Psalm)\w*\.?\s*[ivxlcIVXLC]+)\.?,?\s*in\s+the\s+title\.?\s*(.*)$")
LOOSE_TAIL = re.compile(r"^(.*?[\"'.!?,;:])\s*[\u2014\-~]+\s*((?:[1-3I]\s*)?[A-Za-z][^\"]{2,24}?)\W{0,3}$")


def head_and_body(lines, i, stop, inline):
    """Split a primary reading into (scripture, reference, body lines)."""
    if inline is None:      # reading follows a date heading without a marker
        seg = lines[i + 1:stop]
        k = next((j for j, x in enumerate(seg) if x and not is_header(x)), 0)
        inline, seg = (seg[k] if seg else ""), seg[k + 1:]
    else:
        seg = lines[i + 1:stop]
    # the heading ("…text…" — Ref.) is the block up to the first blank line
    hl, k = [inline], 0
    while k < len(seg) and k < 6 and (seg[k] or not hl[-1:] or len(hl) == 1 and not seg[k] and False):
        if seg[k]:
            hl.append(seg[k])
        k += 1
    if k < len(seg) and not seg[k] and k < 6:
        head = re.sub(r"\s+", " ", " ".join(hl)).strip()
        m = TITLE_REF.match(head)
        if m:
            return m.group(1), m.group(2), seg[k:]
        m = re.match(r"^(.*?[a-z?!,;:\"'])\s+((?:[1-3I]\s*)?[A-Z][a-z]+\.?\s+[ivxlcIVXLC]+[.,]\s*\d[\d,\s\-]*\.?)$", head)
        if m and not re.search(r"[\u2014~]", head[-40:]):
            return m.group(1), m.group(2), seg[k:]           # "… behind him 2 Kings vi. 32."
        cut = [x for x in re.finditer(r"(?<=[\"'!?.,;:])\s*[\u2014~]+\s*|(?<=[\"'!?.])\s*-{1,2}\s*(?=[1-3]?\s*[A-Z])", head)]
        if cut:
            c = cut[-1]
            ref = head[c.end():]
            if 2 <= len(ref) <= 40 and re.search(r"[A-Za-z]{2}", ref):
                return head[:c.start()], ref, seg[k:]
    # "— Ps. xxii. in the title."  (a psalm's title is the text)
    for n in range(0, 3):
        head = " ".join([inline] + [x for x in seg[:n] if x])
        m = TITLE_REF.match(head)
        if m:
            rest = [m.group(3)] if m.group(3).strip() else []
            return m.group(1), m.group(2), rest + seg[n:]
    sc, ref, body = jay.split_head(seg, "evening", inline)
    if not ref:
        # a garbled reference ("—Auts ,\\ix. 1 ]."): take what follows the dash on the
        # heading's last line; the quotation is then found in the KJV
        for n in range(0, 3):
            head = " ".join([inline] + [x for x in seg[:n] if x])
            m = LOOSE_TAIL.match(head)
            if m and len(m.group(2)) >= 4:
                return m.group(1), m.group(2), seg[n:]
    return sc, ref, body


# ----------------------------------------------------------------------------- witnesses

class Witness:
    def __init__(self, raw_dir, ident):
        self.ident = ident
        self.lines = lines_of(raw_dir, ident, False)
        chars, owner = [], []
        for n, ln in enumerate(self.lines):
            if is_header(ln):
                continue
            t = jay.letters(ln)
            chars.append(t)
            owner.extend([n] * len(t))
        self.text = "".join(chars)
        self.owner = owner
        self.pos = 0

    def find(self, target, window=60000):
        """Line where the letters `target` begin, searching forward from the last hit."""
        hits = []
        for off in range(0, max(1, len(target) - 24), 12):
            probe = target[off:off + 24]
            if len(probe) < 24:
                break
            k = self.text.find(probe, self.pos, self.pos + window)
            if k >= 0:
                hits.append(k - off)
        if not hits:
            return None
        cnt = collections.Counter(h // 40 for h in hits)
        best_bucket = max(cnt, key=lambda b: (cnt[b], -b))
        k = min(h for h in hits if h // 40 == best_bucket)
        k = max(k, 0)
        return k

    def line_at(self, k):
        return self.owner[min(k, len(self.owner) - 1)]


def witness_spans(wit, order, bodies):
    """order: [(pos, period)] in reading order; bodies[key] = letters of body start.
    Returns {key: (start_line, stop_line)}."""
    found = {}
    for key in order:
        tgt = bodies.get(key)
        if not tgt or len(tgt) < 40:
            continue
        k = wit.find(tgt)
        if k is None:
            continue
        found[key] = k
        wit.pos = k + 20
    keys = [k for k in order if k in found]
    spans = {}
    for a, b in zip(keys, keys[1:] + [None]):
        s = wit.line_at(found[a])
        e = wit.line_at(found[b]) if b else min(len(wit.lines), s + 120)
        if b and order.index(b) > order.index(a) + 3:
            continue          # several readings not located: the stop is unknown
        # (when the next reading was not located, its text trails this span; the
        #  word alignment ignores long unmatched runs)
        spans[a] = (s, e)
    return spans


def trim_next_heading(lines):
    """Drop the next reading's heading (scripture + reference) from the end of a witness span."""
    lines = list(lines)
    while lines and (not lines[-1] or is_header(lines[-1])):
        lines.pop()
    # the heading ends with a reference "… — Heb. xiii. 8." or "Luke xiii. 8, 9,"
    for back in range(1, min(6, len(lines)) + 1):
        tail = " ".join(lines[-back:])
        if jay.REF_TAIL_E.search(tail) or re.search(r"[A-Za-z]{2,}\.?\s+[ivxlcIVXLC]+\s*[.,]\s*\d[\d, \-]*\W{0,3}$", lines[-1]):
            k = len(lines) - back
            # the heading starts after a blank line
            while k > 0 and lines[k - 1]:
                k -= 1
            if len(lines) - k <= 7:
                return lines[:k]
            break
    return lines


# ----------------------------------------------------------------------------- references

DIGIT_FIX = {"C": "0", "O": "0", "o": "0", "G": "6", "T": "7", "Z": "2", "B": "8", "S": "5", "I": "1",
             "l": "1", "(": "", ")": "", "]": "1", "|": "1", "!": "1"}


def ref_variants(raw):
    r = re.sub(r"\s+", " ", raw).strip()
    out = [r]
    r2 = re.sub(r"\b([ivxlcIVXLC]+)\s+(?=\d)", r"\1. ", r)            # "xlix 10" -> "xlix. 10"
    r2 = re.sub(r"\bex\b", "cx", r2)                                    # "Psalm ex." -> cx
    r2 = re.sub(r"\b([ivxlcIVXLC]+)\s*,\s*(?=\d)", r"\1. ", r2)          # "lvii, 7" -> "lvii. 7"
    r2 = re.sub(r"^\W?[lI1|]?V[lI1|]{1,2}(?=[a-z])", "M", r2)              # "IVlicah" -> Micah
    r2 = re.sub(r"^[!lI|]\s*(?=(?:Cor|Sam|Kin|Chr|Thes|Tim|Pet|Joh)[a-z]*\b)", "1 ", r2)  # "! Cor." -> 1
    r2 = re.sub(r"^\.(?=[a-z])", "J", r2)                                # ".leremiah" -> Jeremiah
    out.append(r2)
    m = re.search(r"([ivxlcIVXLC]+)\s*[.,:]\s*(.*)$", r2)
    if m:
        nums = "".join(DIGIT_FIX.get(ch, ch) for ch in m.group(2))
        out.append(r2[:m.start(2)] + nums)
    for v in list(out):
        out.append(re.sub(r"\bI(?=[xvil]{1,5}\b)", "l", v))            # "Ixix" -> "lxix"
    return list(dict.fromkeys(out))


def resolve(e, report):
    """Try OCR-repaired readings of the printed reference before the build-jay fallbacks."""
    quote = e["scripture"]
    for v in ref_variants(e["ref_raw"]):
        p = jay.parse_ref(v, True)
        if p and p[2] and jay.ref_valid(*p) and jay.overlap(quote, jay.ref_text(*p)) >= 0.5:
            return jay.format_ref(*p), "ok", p
    e2 = dict(e, ref_raw=ref_variants(e["ref_raw"])[-1])
    ref, how, res = jay.resolve_reference(e2, "evening", report)
    if res and len(res[2]) == 0 or (how == "ok" and res is None):
        # chapter only: pin the verse when the quotation is clearly one verse of it
        p = jay.parse_ref(e2["ref_raw"], True)
        if p and jay.ref_valid(p[0], p[1], []):
            vs = jay.KJV[p[0]][p[1] - 1]
            sc = sorted(((jay.overlap(quote, t), n + 1) for n, t in enumerate(vs)), reverse=True)
            if sc and sc[0][0] >= 0.7 and (len(sc) == 1 or sc[1][0] < sc[0][0]) and len(jay.words_of(quote)) >= 4:
                res = (p[0], p[1], [(sc[0][1], sc[0][1])])
                return jay.format_ref(*res), "ok", res
    return ref, how, res


def polish(t):
    """Last OCR slips: mixed-case words ("ofFering", "loVe") and "for- Adam"."""
    def mixed(m):
        w = m.group(0)
        c = w.replace("fF", "ff").replace("U", "ll").lower() if "fF" in w or w.endswith("U") else w.lower()
        return c if jay.is_word(c) else (w.lower() if jay.is_word(w.lower()) else w)
    t = re.sub(r"(?<=\s)\*{1,2}['i]?\s*(?=[A-Za-z])", '"', t)               # *' -> opening quote
    t = re.sub(r"(?<=[A-Za-z])\}'?", "y", t)                                  # The}' -> They
    t = t.replace("<:", "c").replace("})", "p").replace("i>e", "ne").replace("{", "")
    t = re.sub(r"\s+\}(?=\s|$)", "?", t)                                      # "feast }" -> "feast?"
    t = re.sub(r"\s*>\s*", " ", t)
    t = re.sub(r"\s*\bvol\W+V\w{2,4}\W+\S{1,2}\s+", " ", t, flags=re.I)       # signature mark
    t = re.sub(r"[\^\\|]+", "", t)
    t = re.sub(r"\s{2,}", " ", t).strip()
    t = re.sub(r"\b[a-z]+[A-Z][A-Za-z]*\b", mixed, t)
    t = re.sub(r"\b([a-z]+)-\s+(?=[A-Z])", lambda m: m.group(1) + " " if jay.is_word(m.group(1)) else m.group(0), t)
    return t


def correct_scripture(quote, res):
    """build-jay's correct_scripture, keeping apostrophes ("Christ's") and also repairing
    misread runs whose word count differs ("Lassemble" for "I assemble")."""
    if not res or not res[2]:
        return quote
    import difflib
    kjv = jay.ref_text(*res).replace("\u2019", "'").split()
    out = jay.correct_scripture(quote.replace("\u2019", "'"), (res[0], res[1], res[2]))
    toks = out.split(" ")
    core = lambda t: re.sub(r"[^A-Za-z0-9']", "", t).lower()
    sm = difflib.SequenceMatcher(None, [core(t) for t in toks], [core(t) for t in kjv], autojunk=False)
    fixed = list(toks)
    for op, i1, i2, j1, j2 in reversed(sm.get_opcodes()):
        if op != "replace" or (i2 - i1) == (j2 - j1) or j2 - j1 > 4 or i2 - i1 > 4:
            continue
        a = "".join(core(t) for t in toks[i1:i2])
        b = "".join(core(t) for t in kjv[j1:j2])
        if difflib.SequenceMatcher(None, a, b).ratio() >= 0.8 and any(not jay.is_word(t) for t in toks[i1:i2]):
            words = [re.sub(r"[^A-Za-z0-9']", "", t) for t in kjv[j1:j2]]
            trail = re.sub(r"^.*?([^A-Za-z0-9']*)$", r"\1", toks[i2 - 1])
            words[-1] += trail
            fixed[i1:i2] = words
    out = " ".join(fixed)
    # apostrophes the KJV has but the alignment dropped ("Christs" -> "Christ's")
    for w in kjv:
        c = re.sub(r"[^A-Za-z']", "", w)
        if "'" in c:
            out = re.sub(r"\b%s\b" % re.escape(c.replace("'", "")), c, out)
    out = re.sub(r"(?<![\d:,])\b1\b(?![\d:])", "I", out)        # "1 was brought low"
    out = re.sub(r"(?<![\d:])\b0\b(?![\d:])", "O", out)         # "0 Lord"
    out = re.sub(r",(?=[A-Z])", ", ", out)
    return out.replace("'", "\u2019") if "\u2019" in quote else out


# ----------------------------------------------------------------------------- main

BOOK_ABBR = set(jay.ABBR_LOOKUP) | {"ps", "psal", "deut", "exod", "levit", "gen", "isa", "jer", "heb",
                                     "prov", "eccl", "cant", "rev", "matt", "zech", "ezek", "hos", "lam"}


def word_ok(w):
    """Quality metric: a printed word is recognised if every dash-joined part is a dictionary
    word, a Bible-book abbreviation or a chapter numeral (xiv.) / verse number."""
    for part in re.split(r"[\u2014]+|\.\.\.", w):
        core = re.sub(r"^[^A-Za-z0-9]+|[^A-Za-z0-9]+$", "", part)
        if not core:
            continue
        if re.fullmatch(r"[ivxlcIVXLC]+|\d+([\-–]\d+)?|&c", core):
            continue
        if core.lower() in BOOK_ABBR:
            continue
        if not jay.is_word(part):
            return False
    return True


def main():
    raw_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        tempfile.gettempdir(), "raw-devotionals", "hawker")
    os.makedirs(raw_dir, exist_ok=True)
    jay.load_vocab(raw_dir)
    jay.VOCAB.update("""hallelujah jehovah redeemer melchisedek melchizedek emmanuel immanuel
    unbelievings godhead lovingkindness lovingkindnesses sabbath shewn""".split())
    jay.build_verse_index()
    report = []
    # a paragraph break must be seen in the primary and in each witness (page breaks and
    # OCR line layout otherwise invent breaks; Hawker's readings are mostly one paragraph)
    jay.MERGE_MODE.update(intersect=True, union=False)
    primary = lines_of(raw_dir, PRIMARY, True)
    wit = {p: [Witness(raw_dir, w) for w in ids] for p, ids in WITNESSES.items()}
    jay.collect_hyphen_stats([jay.load_text(raw_dir, PRIMARY)] +
                             [jay.load_text(raw_dir, w) for ids in WITNESSES.values() for w in ids])
    segs = segment_primary(primary, report)
    lens = sorted(len(x) for x in primary if len(x) > 30)
    med = lens[int(len(lens) * 0.75)]
    parts = {}
    for key, (i, stop, inline) in segs.items():
        sc, ref, body = head_and_body(primary, i, stop, inline)
        parts[key] = (sc, ref, body)
    entries = []
    stats = collections.Counter()
    for period in ("morning", "evening"):
        order = [(p, period) for p in range(len(EXPECTED)) if (p, period) in parts]
        bodies = {k: jay.letters(" ".join(x for x in parts[k][2][:6] if x and not is_header(x)))[:160]
                  for k in order}
        wspans = []
        for w in wit[period]:
            sp = witness_spans(w, order, bodies)
            wspans.append((w, sp))
            missing = [k for k in order if k not in sp]
            report.append("%s witness %s: located %d of %d readings" % (period, w.ident, len(sp), len(order)))
            if missing:
                report.append("   not located: %s" % ", ".join("%d/%d" % EXPECTED[k[0]] for k in missing))
        for key in order:
            sc, ref, body = parts[key]
            toks = jay.tokens_from_lines(body, med)
            used = 0
            for w, sp in wspans:
                if key not in sp:
                    continue
                s, e = sp[key]
                wl = trim_next_heading(w.lines[s:e])
                wl_lens = sorted(len(x) for x in wl if len(x) > 30)
                wmed = wl_lens[int(len(wl_lens) * 0.75)] if wl_lens else 60
                wt = jay.tokens_from_lines(wl, wmed)
                toks = jay.merge_witness(toks, wt)
                used += 1
            stats["witnesses_%d" % used] += 1
            toks = [[jay.fix_token(t[0]), t[1]] for t in toks]
            blocks = jay.render(toks)
            # a paragraph cannot end mid-sentence: rejoin breaks the OCR layout invented
            merged = []
            for b in blocks:
                if merged and isinstance(b, str) and isinstance(merged[-1], str) and (
                        not re.search(r"[.!?:;\"'\u2019)\u2014]$", merged[-1]) or re.match(r"^[a-z]", b)):
                    merged[-1] = merged[-1] + " " + b
                else:
                    merged.append(b)
            blocks = merged
            # a stray reference line left at the head of the body ("Hebrews xi. 4.")
            while blocks and isinstance(blocks[0], str) and len(blocks[0]) < 60 and \
                    re.search(r"[ivxlcIVXLC]+[.,]\s*\d+[\d,\s\-\u2014]*\.?$", blocks[0]):
                report.append("dropped stray heading text %d/%d %s: %r" % (EXPECTED[key[0]] + (period, blocks[0])))
                blocks = blocks[1:]
            sc = re.sub(r"^\W*(MORNING|EVENING)\W*", "", sc)
            sc = re.sub(r"^\W*\S*[NI1l]{1,3}N?[GC]\.\s*[\u2014\-~]+\W*", "", sc)    # "i01lNlNG. —"
            sc = re.sub(r"([A-Za-z]+)-\s+([a-z]+)", lambda m: (m.group(1) + m.group(2)) if jay.is_word(
                m.group(1) + m.group(2)) else (m.group(1) + "-" + m.group(2)), sc)   # line-end hyphens
            scripture = " ".join(jay.fix_token(x) for x in jay.clean_scripture(sc).split(" "))
            scripture = scripture[:1].upper() + scripture[1:]
            e = {"md": EXPECTED[key[0]], "scripture": scripture, "ref_raw": ref, "blocks": blocks,
                 "period": period}
            refd, how, res = resolve(e, report)
            stats["ref_" + how] += 1
            e["scripture"] = correct_scripture(e["scripture"], res)
            e["reference"] = refd
            e["scripture"] = polish(e["scripture"])
            e["blocks"] = [polish(b) if isinstance(b, str) else dict(b, text=polish(b["text"])) for b in e["blocks"]]
            entries.append(e)

    # quality: unrecognised words
    total_w = bad_w = 0
    worst = []
    for e in entries:
        words = [w for b in e["blocks"] for w in (b if isinstance(b, str) else b["text"]).split()]
        bad = [w for w in words if not word_ok(w)]
        total_w += len(words)
        bad_w += len(bad)
        worst.append((len(bad) / max(1, len(words)), e["md"], e["period"], bad[:12]))
    worst.sort(reverse=True)

    by_month = collections.defaultdict(list)
    for e in entries:
        m, d = e["md"]
        by_month[m].append({"month": m, "day": d, "period": e["period"], "scripture": e["scripture"],
                            "reference": e["reference"], "blocks": e["blocks"]})
    os.makedirs(OUT_DIR, exist_ok=True)
    order = {"morning": 0, "evening": 1}
    total = 0
    for m in range(1, 13):
        ents = sorted(by_month[m], key=lambda x: (x["day"], order[x["period"]]))
        total += len(ents)
        with open(os.path.join(OUT_DIR, "%02d.json" % m), "w", encoding="utf-8") as f:
            json.dump({"month": m, "entries": ents}, f, ensure_ascii=False, separators=(",", ":"))
        cnt = collections.Counter(x["period"] for x in ents)
        print("%02d: morning %d, evening %d (expected %d each)" % (m, cnt["morning"], cnt["evening"], DAYS[m - 1]))
        for p in ("morning", "evening"):
            have = {x["day"] for x in ents if x["period"] == p}
            miss = [d for d in range(1, DAYS[m - 1] + 1) if d not in have]
            if miss:
                print("   MISSING %s: %s" % (p, miss))
    meta = {
        "id": "hawker",
        "title": "The Poor Man's Morning and Evening Portions",
        "author": "Robert Hawker",
        "year": 1809,
        "periods": ["morning", "evening"],
        "description": "Robert Hawker's \"Poor Man's Morning Portion\" and \"Poor Man's Evening Portion\": "
                       "a verse of Scripture with short observations for every morning and evening of the "
                       "year, \"for the use of the poor in spirit, who are rich in faith, and heirs of the kingdom.\"",
        "source": "https://archive.org/details/%s" % PRIMARY,
        "sources": ["https://archive.org/details/%s" % x for x in [PRIMARY] + WITNESSES["morning"] + WITNESSES["evening"]],
        "license": "public-domain",
    }
    with open(os.path.join(OUT_DIR, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("total entries:", total)
    print("stats:", dict(stats))
    print("unrecognised words: %d of %d (%.2f%%)" % (bad_w, total_w, 100.0 * bad_w / max(1, total_w)))
    with open(os.path.join(raw_dir, "build-report.txt"), "w") as f:
        f.write("\n".join(report) + "\n\nworst readings:\n")
        for r, md, p, bad in worst[:60]:
            f.write("%.3f %d/%d %s %s\n" % (r, md[0], md[1], p, bad))
        f.write("\nOCR fixes:\n")
        for (a, b), n in jay.FIXED.most_common():
            f.write("%5d  %s -> %s\n" % (n, a, b))
    for line in report:
        if line.startswith("primary") or "not located" in line or "UNRESOLVED" in line or "located" in line:
            print(line[:300])
    print("report:", os.path.join(raw_dir, "build-report.txt"))


if __name__ == "__main__":
    main()
