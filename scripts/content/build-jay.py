#!/usr/bin/env python3
"""Build content/devotionals/jay/ (William Jay, Morning and Evening Exercises)
from Internet Archive OCR text (djvu.txt) of public-domain 19th-century editions.

Sources (all public domain, scanned by the Internet Archive):
  Morning Exercises for the Closet
    primary: https://archive.org/details/morningexercises00jay
             (New York: American Tract Society, [1828?])
    witness: https://archive.org/details/morningexercisesdy00jayw
             (New York: American Tract Society, [186-?], same plates)
  Evening Exercises for the Closet
    primary: https://archive.org/details/eveningexercises01jayw   (vol. 1, Jan-Jun)
             https://archive.org/details/eveningexercises02jayw   (vol. 2, Jul-Dec)
             (New York: D. Appleton, 1832)
    witness: https://archive.org/details/eveningexercisesrc01jayw
             https://archive.org/details/eveningexercisesrc02jayw
             (New York: Robert Carter, 1847, same plates)
  Spell-check vocabulary:
    https://registry.npmjs.org/an-array-of-english-words/-/an-array-of-english-words-2.0.0.tgz
    plus every word of the KJV in content/bible/kjv (also used to verify references).

  The primary volumes are read from the OCR word-coordinate XML (<id>_djvu.xml) so
  that indented lines (new paragraphs) can be detected; witnesses use <id>_djvu.txt.

Method: each primary OCR text is segmented into dated readings (dates whose heading
is illegible in one scan are re-found from the other scan's text); the same reading
from a second scan is aligned word-by-word, and wherever the primary has an OCR
misreading (a non-dictionary or implausibly rare word) and the witness has a good
word, the witness reading wins.  Page headers, page numbers and printer's signature
marks are dropped, hyphenated line breaks re-joined, lines merged into paragraphs
(a paragraph starts at an indented line or after a short line), runs of short
indented lines become verse lines, remaining OCR slips are repaired by common
character confusions, and every Scripture reference is checked against the KJV
(misread chapter/verse numbers are corrected from the quoted words, and the quoted
text itself is corrected against the KJV wording).  A log of decisions is written to
RAW_DIR/build-report.txt.

Usage (re-runnable; downloads anything missing into RAW_DIR):
  python3 -I scripts/content/build-jay.py [RAW_DIR]
RAW_DIR defaults to <system temp dir>/raw-devotionals/jay.  Downloads are data only.
"""
import collections
import difflib
import glob
import io
import json
import os
import re
import sys
import tarfile
import tempfile
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "content", "devotionals", "jay")
KJV_DIR = os.path.join(ROOT, "content", "bible", "kjv")
IA = "https://archive.org/download/%s/%s_djvu.txt"
WORDLIST_URL = ("https://registry.npmjs.org/an-array-of-english-words/-/"
                "an-array-of-english-words-2.0.0.tgz")

VOLUMES = {
    "morning": [
        {"primary": "morningexercises00jay", "witness": "morningexercisesdy00jayw",
         "months": list(range(1, 13))},
    ],
    "evening": [
        {"primary": "eveningexercises01jayw", "witness": "eveningexercisesrc01jayw",
         "months": list(range(1, 7))},
        {"primary": "eveningexercises02jayw", "witness": "eveningexercisesrc02jayw",
         "months": list(range(7, 13))},
    ],
}

MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST",
          "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"]
DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]  # neither edition has Feb 29

# ----------------------------------------------------------------------------- downloads


def fetch(url, path):
    if not os.path.exists(path):
        print("downloading", url, file=sys.stderr)
        with urllib.request.urlopen(url) as r:
            data = r.read()
        with open(path, "wb") as f:
            f.write(data)
    return path


IA_XML = "https://archive.org/download/%s/%s_djvu.xml"


class Line(str):
    """A text line that remembers whether it was printed indented (a new paragraph)
    and how far its left edge sits from the page margin (fraction of line width)."""
    indent = False
    left_rel = None


def load_xml_lines(raw_dir, ident):
    """Rebuild the page text from the OCR's word-coordinate XML, flagging lines whose
    left edge is indented relative to the page's text margin."""
    import html
    p = fetch(IA_XML % (ident, ident), os.path.join(raw_dir, ident + "_djvu.xml"))
    data = open(p, encoding="utf-8", errors="replace").read()
    out = []
    for page in re.split(r"<OBJECT\b", data)[1:]:
        plines = []
        for para in re.findall(r"<PARAGRAPH>(.*?)</PARAGRAPH>", page, re.S):
            for ln in re.findall(r"<LINE>(.*?)</LINE>", para, re.S):
                ws = re.findall(r'coords="(\d+),(\d+),(\d+),(\d+)"[^>]*>([^<]*)<', ln)
                if not ws:
                    continue
                text = " ".join(html.unescape(w[4]).strip() for w in ws)
                plines.append([text, int(ws[0][0]), int(ws[-1][2])])
            plines.append(None)                       # paragraph boundary -> blank line
        body = [l for l in plines if l and len(l[0]) > 40]
        if body:
            width = sorted(r - l for _, l, r in body)[len(body) // 2]
            margin = sorted(l for _, l, r in body)[len(body) // 4]
        for k, item in enumerate(plines):
            if item is None:
                out.append(Line(""))
                continue
            text, left, right = item
            line = Line(norm_line(text))
            if body and width > 0:
                line.left_rel = (left - margin) / width
            prev = next((plines[j] for j in range(k - 1, -1, -1) if plines[j]), None)
            if body and width > 0 and 0.015 <= (left - margin) / width <= 0.09 \
                    and re.match(r"^[\"'(*A-Z0-9]", line) and not (prev and prev[0].rstrip().endswith("-")):
                line.indent = True
            out.append(line)
        out.append(Line(""))
        out.append(Line(""))
    return out


def load_lines(raw_dir, ident, use_xml):
    if use_xml:
        try:
            return load_xml_lines(raw_dir, ident)
        except Exception as exc:  # fall back to the plain text
            print("xml unavailable for %s: %s" % (ident, exc), file=sys.stderr)
    return [Line(norm_line(x)) for x in load_text(raw_dir, ident).splitlines()]


def load_text(raw_dir, ident):
    p = fetch(IA % (ident, ident), os.path.join(raw_dir, ident + "_djvu.txt"))
    return open(p, encoding="utf-8", errors="replace").read()


# ----------------------------------------------------------------------------- vocabulary

BOOKS = [  # (USFM, display name, chapters) -- filled from KJV meta
]
KJV = {}          # USFM -> list of chapters -> list of verses
VOCAB = set()
FREQ = collections.Counter()


def load_vocab(raw_dir):
    p = fetch(WORDLIST_URL, os.path.join(raw_dir, "an-array-of-english-words-2.0.0.tgz"))
    with tarfile.open(p) as tf:
        words = json.load(tf.extractfile("package/index.json"))
    VOCAB.update(words)
    meta = json.load(open(os.path.join(KJV_DIR, "meta.json")))
    for b in meta["books"]:
        BOOKS.append((b["id"], b["name"], b["chapters"]))
        book = json.load(open(os.path.join(KJV_DIR, "books", b["id"] + ".json")))
        KJV[b["id"]] = book["chapters"]
        for ch in book["chapters"]:
            for v in ch:
                for w in re.findall(r"[A-Za-z]+", v):
                    VOCAB.add(w.lower())
                    KJV_WORDS.add(w.lower())
    # period spellings / words the modern list lacks
    VOCAB.update("""saviour honour labour favour colour behaviour neighbour endeavour
    rumour savour vapour harbour candour fervour rigour vigour splendour clamour ardour
    connexion connexions shew shewed shewn shewing intreat intreated inquire despatch
    prophesied o'er e'er ne'er 'tis 'twas tho thro rejoiceth whilst amongst amidst
    ll en er tis twas re ve wo learnt dreamt spake chuse chusing gaol sceptre sepulchre theatre lustre spectre
    centre fibre meagre sombre judgment judgments acknowledgment""".split())


def is_word(tok):
    """True if every alphabetic run in tok is a dictionary word."""
    core = re.sub(r"^[^A-Za-z0-9]+|[^A-Za-z0-9]+$", "", tok)
    if not core:
        return True
    if re.fullmatch(r"\d+(st|nd|rd|th)?", core):
        return True
    parts = re.split(r"['’]s$|[-'’]", core)
    for p in parts:
        if not p:
            continue
        if not re.fullmatch(r"[A-Za-z]+", p):
            return False
        lp = p.lower()
        if len(p) == 1 and lp not in ("a", "i", "o"):
            return False
        if lp not in VOCAB and not archaic(lp):
            return False
    return True


def archaic(w):
    """showeth, comfortest, mistakest, chastenings, honoreth, endurings ..."""
    for suf in ("eth", "est", "edst", "st", "th", "s", "ings"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            stem = w[:-len(suf)]
            if stem in VOCAB or stem + "e" in VOCAB or (suf == "ings" and stem + "ing" in VOCAB):
                return True
    return False


def badness(toks):
    return sum(0 if is_word(t) else 1 for t in toks)


# ----------------------------------------------------------------------------- line cleanup

CHAR_FIX = {
    "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'",
    "■": " ", "•": " ", "▪": " ", "»": " ", "«": " ", "♦": " ",
    "©": " ", "®": " ", "™": " ", "¦": " ", "|": " ", "°": " ",
    "–": "-", "—": "—", "­": "", "�": " ", "§": " ",
}


def norm_line(s):
    s = re.sub("\u00ab\\s*(?=[A-Za-z])", '"', s)        # OCR reads an opening quote as a guillemet
    for a, b in CHAR_FIX.items():
        s = s.replace(a, b)
    s = s.replace("''", '"').replace(",,", ",")
    s = re.sub(r"\s+", " ", s).strip()
    return s


ABBREV_MONTHS = {"JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "JUN": 6, "JUL": 7, "AUG": 8,
                 "SEP": 9, "SEPT": 9, "OCT": 10, "NOV": 11, "DEC": 12}


def month_of(word, cutoff=0.72):
    w = re.sub(r"[^A-Z]", "", word.upper())
    if len(w) < 3:
        return None
    if w in ABBREV_MONTHS:
        return ABBREV_MONTHS[w]
    best = difflib.get_close_matches(w, MONTHS, n=1, cutoff=cutoff)
    return MONTHS.index(best[0]) + 1 if best else None


def day_of(s):
    if re.search(r"[^0-9IlOo ]", s):
        return None
    s = s.replace("I", "1").replace("l", "1").replace("O", "0").replace("o", "0")
    s = re.sub(r"[^0-9]", "", s)
    if not s or len(s) > 2:
        return None
    return int(s)


HEADER_PATTERNS = [
    re.compile(r"^\W*\d+\W*\s*(M\w+|E\w+)\s+EX\w*\W*$", re.I),       # 14 MORNING EXERCISES.
    re.compile(r"^\W*(M\w+|E\w+)\s+EX\w*\W*\s*\d*\W*$"),              # MORNING EXERCISES.
    re.compile(r"^\W*[0-9SIl]{1,3}\W*\s+[A-Z]{3,}\W*\s*[0-9IlSO]{1,2}\W*$"),  # 22 JANUARY 1.
    re.compile(r"^\W*[A-Z]{3,}\W*\s*[0-9IlSO]{1,2}\W*\s+[0-9SIlO]{1,3}\W*$"),  # JANUARY 2. 15
    re.compile(r"^\W*[0-9SIl]{1,3}\W*$"),                             # lone page number
    re.compile(r"^\W{0,4}$"),                                         # punctuation junk
]


RUNNING_TITLE = re.compile(r"\b[MH]\s?[O0]\s?R\s?N\s?I\s?N\s?G\W|\bE\s?V\s?E\s?N\s?I\s?N\s?G\W|"
                           r"\bEX[EF]R\w*|\bENERG\w*|\bEXERC\w*")


def is_header(line):
    if len(line) >= 48:
        return False
    if len(line) < 40 and any(p.match(line) for p in HEADER_PATTERNS):
        return True
    if RUNNING_TITLE.search(line) and not re.search(r"\b[a-z]{3,}\b", line):
        return True
    if re.match(r"^\W*Vol\.?\s+[IVXLl1]+\b", line) and len(line) < 25:
        return True
    if re.match(r"^\W*(M\w{2,3}|Ev\w{0,2})\.?\s*E\s?x\w*\.?\s*\S{0,4}\W*$", line):   # "Morn. Exer. 2"
        return True
    # a running head: an upper-case month name with only numbers / OCR junk around it
    words = re.findall(r"[A-Za-z]+", line)
    caps = [w for w in words if len(w) >= 3 and w.isupper() and month_of(w, 0.75)]
    if caps and all(len(w) <= 2 or w in caps or w.isupper() and len(w) <= 3 for w in words):
        return True
    return False


# ----------------------------------------------------------------------------- segmentation

MORNING_HEAD = re.compile(r"^\W{0,3}([A-Z][A-Za-z. ]{2,12}?)\W*\s*([0-9IlSO](?: ?[0-9IlSO])?)\s*[.,:]?\s*\W{0,2}$")
EVENING_HEAD = re.compile(
    r"^\W{0,3}([A-Za-z(][A-Za-z() ]{1,11}?)(?:\.\s*|\s+)([0-9IlSO][0-9IlSOEB]?)\s*[.,:;]?\s*"
    r"([\u2014\-~]+\s*|(?=[\"'(<]))(.*)$")
REF_END = re.compile(r"\d+\s*[:;.,]\s*[\dSIl][\dSIl\s,\-]*\W{0,3}$")


def find_candidates(lines, period):
    cands = []
    for i, ln in enumerate(lines):
        if period == "morning":
            m = MORNING_HEAD.match(ln)
            if not m or not ln.replace(" ", "")[:3].isupper():
                continue
            mon = month_of(m.group(1), 0.6)
            if not mon:
                continue
            # must be followed by the quoted text (not by running text): the
            # reference ends one of the next few lines
            nxt = [x for x in lines[i + 1:i + 12] if x][:6]
            if not nxt:
                continue
            ok = re.match(r"^[\"'*.(<`]", nxt[0]) and not re.match(r"^[\"']?[a-z]", nxt[0][1:2] or "")
            if not ok:
                for x in nxt:
                    if is_header(x) or MORNING_HEAD.match(x):
                        break
                    if REF_END.search(x):
                        ok = True
                        break
            if not ok:
                continue
            cands.append((i, mon, day_of(m.group(2)), None))
        else:
            m = EVENING_HEAD.match(ln)
            if not m or not m.group(4):
                continue
            rest = m.group(4).lstrip()
            if len(letters(rest)) < 5:
                continue
            if not re.match(r"^[\"'(<`*,.]", rest) and not m.group(3).strip():
                continue
            mon = month_of(m.group(1), 0.5)
            if not mon:
                continue
            cands.append((i, mon, day_of(m.group(2)), rest))
    return cands


def assign_dates(cands, months):
    expected = [(m, d) for m in months for d in range(1, DAYS_IN_MONTH[m - 1] + 1)]
    pos = {md: k for k, md in enumerate(expected)}
    idx = [pos.get((c[1], c[2])) for c in cands]
    # longest strictly increasing subsequence of expected positions
    best = [1 if x is not None else 0 for x in idx]
    prev = [-1] * len(idx)
    for i in range(len(idx)):
        if idx[i] is None:
            continue
        for j in range(max(0, i - 60), i):
            if idx[j] is not None and idx[j] < idx[i] and best[j] + 1 > best[i]:
                best[i], prev[i] = best[j] + 1, j
    end = max(range(len(idx)), key=lambda i: best[i]) if idx else -1
    chain = []
    while end != -1:
        chain.append(end)
        end = prev[end]
    chain.reverse()
    assigned = {c: idx[c] for c in chain}
    # fill gaps: unassigned candidates between two anchors take the missing dates in order
    anchors = [(-1, -1)] + [(c, idx[c]) for c in chain] + [(len(cands), len(expected))]
    for (ca, ea), (cb, eb) in zip(anchors, anchors[1:]):
        between = [c for c in range(ca + 1, cb)]
        missing = list(range(ea + 1, eb))
        if between and missing and len(between) == len(missing):
            for c, e in zip(between, missing):
                assigned[c] = e
        elif between and missing:
            # keep candidates whose month fits, in order
            fit = [c for c in between if cands[c][1] in {expected[e][0] for e in missing}]
            if len(fit) == len(missing):
                for c, e in zip(fit, missing):
                    assigned[c] = e
    starts = {expected[assigned[c]]: (cands[c][0], cands[c][3]) for c in assigned}
    return starts, expected


EVENING_REF_LINE = re.compile(r"([\u2014\-]\s*[1-3]?\s*[A-Za-z][A-Za-z. ]{1,14}\s*[ivxlcIVXLC]+\s*[.,]\s*[\dSIl]|"
                              r"[A-Za-z]{2,}[.,]?\s+[ivxlcIVXLC]+\s*[.,]\s*[\dSIl][\d, \-]*\W{0,3}$)")


def fill_gaps(lines, period, starts, expected):
    """For dates whose heading line is unreadable, look between the neighbouring
    readings for the quoted text that opens a reading."""
    for k, md in enumerate(expected):
        if md in starts:
            continue
        lo = max([starts[e][0] for e in expected[:k] if e in starts] or [0])
        hi = min([starts[e][0] for e in expected[k + 1:] if e in starts] or [len(lines)])
        # only fill single gaps so the position is unambiguous
        if k > 0 and expected[k - 1] not in starts or k + 1 < len(expected) and expected[k + 1] not in starts:
            continue
        found = []
        # skip the previous reading's own text (up to its reference)
        first = lo + 1
        for j in range(lo + 1, min(hi, lo + 30)):
            if REF_END.search(lines[j]) or (period == "evening" and EVENING_REF_LINE.search(lines[j])):
                first = j + 1
                break
        if k == 0:
            first = 0
        for i in range(max(first, 1), hi):
            ln = lines[i]
            if not ln or lines[i - 1] and not is_header(lines[i - 1]) and len(lines[i - 1]) > 30:
                continue
            q = ln.find('"')
            if q < 0 or q > 20:
                continue
            window = [x for x in lines[i:i + 6] if x][:3]
            if period == "evening":
                hit = any(EVENING_REF_LINE.search(x) for x in window)
            else:
                hit = any(REF_END.search(x) for x in window) and len(ln) > 40
            if hit:
                found.append(i)
        if len(found) == 1:
            i = found[0]
            starts[md] = (i - 1, lines[i][lines[i].find('"'):] if period == "evening" else None)
            if period == "morning":
                starts[md] = (i - 1, None)
    return starts


def with_stops(starts, expected):
    result = {}
    order = sorted(starts.items(), key=lambda kv: kv[1][0])
    for k, (md, (start, inline)) in enumerate(order):
        stop = order[k + 1][1][0] if k + 1 < len(order) else None
        result[md] = (start, stop, inline)
    missing = [e for e in expected if e not in result]
    return result, missing


# ----------------------------------------------------------------------------- reference parsing

ABBR = {
    "GEN": ["gen", "genesis"], "EXO": ["exod", "ex", "exodus"], "LEV": ["lev", "levit"],
    "NUM": ["num", "numb"], "DEU": ["deut", "deu"], "JOS": ["josh", "joshua"],
    "JDG": ["judg", "judges", "jud"], "RUT": ["ruth"], "1SA": ["1sam"], "2SA": ["2sam"],
    "1KI": ["1kings", "1kin", "1ki"], "2KI": ["2kings", "2kin", "2ki"],
    "1CH": ["1chron", "1chr"], "2CH": ["2chron", "2chr"], "EZR": ["ezra"], "NEH": ["neh"],
    "EST": ["esth", "est"], "JOB": ["job"], "PSA": ["psalm", "psalms", "ps", "psa"],
    "PRO": ["prov", "pro"], "ECC": ["eccles", "eccl", "ecc"], "SNG": ["song", "cant", "solsong",
                                                                      "songofsol", "sol"],
    "ISA": ["isa", "isaiah"], "JER": ["jer"], "LAM": ["lam"], "EZK": ["ezek", "eze"],
    "DAN": ["dan"], "HOS": ["hos"], "JOL": ["joel"], "AMO": ["amos"], "OBA": ["obad"],
    "JON": ["jonah", "jon"], "MIC": ["mic"], "NAM": ["nah", "nahum"], "HAB": ["hab"],
    "ZEP": ["zeph"], "HAG": ["hag"], "ZEC": ["zech", "zec"], "MAL": ["mal"],
    "MAT": ["matt", "mat", "matth"], "MRK": ["mark"], "LUK": ["luke"], "JHN": ["john"],
    "ACT": ["acts"], "ROM": ["rom"], "1CO": ["1cor"], "2CO": ["2cor"], "GAL": ["gal"],
    "EPH": ["eph", "ephes"], "PHP": ["phil", "philip"], "COL": ["col", "coloss"],
    "1TH": ["1thess", "1thes"], "2TH": ["2thess", "2thes"], "1TI": ["1tim"], "2TI": ["2tim"],
    "TIT": ["tit", "titus"], "PHM": ["philem", "phile"], "HEB": ["heb"],
    "JAS": ["james", "jas", "jam"], "1PE": ["1pet"], "2PE": ["2pet"], "1JN": ["1john"],
    "2JN": ["2john"], "3JN": ["3john"], "JUD": ["jude"], "REV": ["rev", "revel"],
}
ABBR_LOOKUP = {a: k for k, v in ABBR.items() for a in v}
SINGLE_CHAPTER = {"OBA", "PHM", "2JN", "3JN", "JUD"}

ROMAN = {"i": 1, "v": 5, "x": 10, "l": 50, "c": 100}


def roman_to_int(s):
    s = s.lower()
    if not s or any(ch not in ROMAN for ch in s):
        return None
    total = 0
    for k, ch in enumerate(s):
        v = ROMAN[ch]
        if k + 1 < len(s) and ROMAN[s[k + 1]] > v:
            total -= v
        else:
            total += v
    return total


def book_from(s):
    raw = s.lower().replace(" ", "").replace(".", "").replace(",", "")
    raw = raw.replace("ii", "2") if raw.startswith("ii") else raw
    raw = re.sub(r"^[il](?=[a-z])", "1", raw) if re.match(r"^[il](cor|sam|kin|chr|thes|tim|pet|john)", raw) else raw
    if raw in ABBR_LOOKUP:
        return ABBR_LOOKUP[raw]
    m = difflib.get_close_matches(raw, list(ABBR_LOOKUP), n=1, cutoff=0.6)
    return ABBR_LOOKUP[m[0]] if m else None


def parse_ref(ref, roman):
    """Returns (USFM, chapter, [verses]) or None."""
    r = ref.strip().rstrip(".").strip()
    r = r.replace(";", ":").replace("\u2014", "-")
    r = re.sub(r"^((?:[1-3I]\s*)?[A-Za-z][A-Za-z. ]*?),\s*", r"\1 ", r)   # "Matt, xviii" -> "Matt xviii"
    sm = re.match(r"^((?:[1-3]\s*)?[A-Za-z][A-Za-z. ]*?)\s*(\d[\d\s,\-]*)$", r)
    if sm and book_from(sm.group(1)) in SINGLE_CHAPTER:
        verses = []
        for part in sm.group(2).split(","):
            mm = re.match(r"^\s*(\d+)\s*(?:-\s*(\d+))?\s*$", part)
            if mm:
                verses.append((int(mm.group(1)), int(mm.group(2) or mm.group(1))))
        return book_from(sm.group(1)), 1, verses
    if roman and not re.match(r"^(.*?)([ivxlcIVXLC1lj]+)\s*[.,:]\s*([\d\s,\-SIlO]+)$", r) \
            and re.match(r"^\D*\d+\s*[:.,]", r):
        roman = False
    if roman:
        m = re.match(r"^(.*?)([ivxlcIVXLC1lj]+)\s*[.,:]\s*([\d\s,\-SIlO]+)$", r)
        if not m and re.match(r"^([1-3]\s*)?[A-Za-z. ]+\s*\d[\d\s,\-]*$", r):
            mm = re.match(r"^((?:[1-3]\s*)?[A-Za-z. ]+?)\s*(\d[\d\s,\-]*)$", r)
            book, chap, vs = mm.group(1), 1, mm.group(2)
        elif not m:
            m2 = re.match(r"^(.*?)([ivxlcIVXLC]+)\s*$", r)
            if not m2:
                return None
            book, chap, vs = m2.group(1), roman_to_int(m2.group(2).replace("1", "i").replace("l", "l")), ""
        else:
            book = m.group(1)
            rn = m.group(2).replace("1", "i").replace("j", "i")
            chap = roman_to_int(rn)
            vs = m.group(3)
    else:
        m = re.match(r"^(.*?)(\d+)\s*[:.,]\s*([\d\s,\-SIlO]+)$", r)
        if not m:
            m2 = re.match(r"^(.*?)(\d+)\s*$", r)
            if not m2:
                return None
            book, chap, vs = m2.group(1), int(m2.group(2)), ""
        else:
            book, chap, vs = m.group(1), int(m.group(2)), m.group(3)
    usfm = book_from(book)
    if usfm in SINGLE_CHAPTER and not vs:
        chap, vs = 1, str(chap)
    if not usfm or not chap:
        return None
    vs = vs.replace("S", "8").replace("I", "1").replace("l", "1").replace("O", "0")
    verses = []
    for part in re.split(r",", vs):
        part = part.strip()
        if not part:
            continue
        mm = re.match(r"^(\d+)\s*-\s*(\d+)$", part)
        if mm:
            verses.append((int(mm.group(1)), int(mm.group(2))))
        elif re.fullmatch(r"\d+", part.replace(" ", "")):
            n = int(part.replace(" ", ""))
            verses.append((n, n))
    return usfm, chap, verses


def ref_valid(usfm, chap, verses):
    chs = KJV.get(usfm)
    if not chs or chap < 1 or chap > len(chs):
        return False
    return all(1 <= a <= b <= len(chs[chap - 1]) for a, b in verses)


def words_of(s):
    return [w.lower() for w in re.findall(r"[A-Za-z]+", s)]


VERSE_INDEX = None


def build_verse_index():
    global VERSE_INDEX
    VERSE_INDEX = collections.defaultdict(set)
    for usfm, chs in KJV.items():
        for c, vs in enumerate(chs):
            for v, text in enumerate(vs):
                for w in set(words_of(text)):
                    VERSE_INDEX[w].add((usfm, c + 1, v + 1))


def ref_text(usfm, chap, verses):
    chs = KJV[usfm]
    if not verses:
        return " ".join(chs[chap - 1])
    return " ".join(chs[chap - 1][v - 1] for a, b in verses for v in range(a, b + 1))


def overlap(quote, text):
    q = [w for w in words_of(quote) if len(w) > 2]
    if not q:
        return 1.0
    t = set(words_of(text))
    return sum(1 for w in q if w in t) / len(q)


def search_kjv(quote, prefer_book=None):
    q = [w for w in set(words_of(quote)) if len(w) > 2]
    if len(q) < 2:
        return None
    df = {w: len(VERSE_INDEX.get(w, ())) for w in q}
    score = collections.Counter()
    for w in q:
        if 0 < df[w] < 4000:
            for key in VERSE_INDEX[w]:
                score[key] += 1.0 / (1 + df[w]) ** 0.5
    if not score:
        return None
    cands = score.most_common(30)
    if prefer_book:
        cands.sort(key=lambda kv: -(kv[1] * (1.5 if kv[0][0] == prefer_book else 1)))
    return cands[0][0]


def book_name(usfm):
    for u, name, _ in BOOKS:
        if u == usfm:
            return "Psalm" if u == "PSA" else name
    return usfm


def format_ref(usfm, chap, verses):
    name = book_name(usfm)
    merged = []
    for a, b in sorted(set(verses)):
        if merged and a <= merged[-1][1] + 1:
            merged[-1] = (merged[-1][0], max(b, merged[-1][1]))
        else:
            merged.append((a, b))
    vparts = [str(a) if a == b else "%d-%d" % (a, b) for a, b in merged]
    if not vparts:
        return "%s %d" % (name, chap)
    return "%s %d:%s" % (name, chap, ", ".join(vparts))


def best_span(quote, usfm, chap, v):
    vs = KJV[usfm][chap - 1]
    best = (overlap(quote, vs[v - 1]), 0, v, v)
    for a in range(max(1, v - 4), v + 1):
        for b in range(v, min(len(vs), v + 4) + 1):
            cov = overlap(quote, " ".join(vs[a - 1:b]))
            if cov > best[0] + 0.02 or (cov >= best[0] - 1e-9 and (b - a) < best[1]):
                best = (cov, b - a, a, b)
    return best[0], [(best[2], best[3])]


# ----------------------------------------------------------------------------- body processing

DASH = "—"


REF_TAIL_E = re.compile(
    r"[\u2014\-~]+\s*((?:[1-3I]\s*)?[A-Za-z][A-Za-z.,' ]{1,24}?\s*(?:[ivxlcIVXLC1lj]+\s*[.,:]\s*)?"
    r"[\dSIlO][\dSIlO\s,\-\u2014]*)\W{0,4}$")
REF_TAIL_E2 = re.compile(
    r"(?<=[\"'.!?;:])\s*((?:[1-3I]\s*)?[A-Z][A-Za-z.,' ]{1,24}?\s*[ivxlcIVXLC1lj]+\s*[.,:]\s*"
    r"[\dSIlO][\dSIlO\s,\-\u2014]*)\W{0,4}$")
REF_TAIL_M = re.compile(
    r"(?<=[\"'.!?,;])\s*((?:[1-3I]\s*)?[A-Za-z][A-Za-z., ]{1,24}?\s*\d[\d\s:;.,\-\u2014SIlOGTZB]*?)\W{0,4}$")


def split_head(lines, period, inline):
    """Separate the scripture text + reference from the body lines.
    Returns (scripture_raw, reference_raw, body_lines)."""
    head = [inline] if (period == "evening" and inline) else []

    class _Tail:
        @staticmethod
        def search(t):
            return REF_TAIL_E.search(t) or REF_TAIL_E2.search(t)
    tail = _Tail if period == "evening" else REF_TAIL_M
    k = 0
    if not (head and tail.search(head[0])):
        while k < len(lines) and k < 40:
            ln = lines[k]
            k += 1
            if not ln or is_header(ln):
                continue
            head.append(ln)
            if tail.search(" ".join(head)):
                break
        else:
            # no reference found: the text runs to the first blank line
            k = 0
            head = [inline] if (period == "evening" and inline) else []
            while k < len(lines) and not lines[k] and not head:
                k += 1
            while k < len(lines) and lines[k]:
                head.append(lines[k])
                k += 1
    text = " ".join(head)
    body = lines[k:]
    m = tail.search(text)
    if m:
        scripture, ref = text[:m.start()], m.group(1)
    else:
        scripture, ref = text, ""
    if period == "morning":
        # the reference follows the closing quotation mark
        q = max(scripture.rfind('"'), scripture.rfind("'"))
        if q > len(scripture) - 25 and q > 0 and not ref:
            scripture, ref = scripture[:q + 1], scripture[q + 1:]
    return scripture, ref, body


def clean_scripture(s):
    s = re.sub(r"\s+", " ", norm_line(s).replace("*", " ").replace("^", ""))
    s = re.sub(r"^\W*(?:a|u|11|n)\s+(?=[A-Z])", "", s)       # OCR'd opening quote
    s = re.sub(r"/(?=\W*$)", ".", s)
    s = re.sub(r"^[\W]*(?=[A-Za-z.])", "", s)       # leading quote / junk
    s = re.sub(r"[\s\"'—\-~]+$", "", s)          # trailing quote / dash
    s = re.sub(r"\s+([,;:.?!])", r"\1", s)
    s = s.replace(" ' ", " ").replace('"', "").strip()
    if s.startswith(". . .") or s.startswith("...") or s.startswith(". ."):
        s = "… " + re.sub(r"^[.\s]+", "", s)
    s = re.sub(r"(?<=[a-z]) [71](?=$| [A-Z])", "?", s)            # 7 / 1 read for ?
    s = re.sub(r"(?<=[a-z])[fc]? 1 (?=[A-Z])", "? ", s)
    s = re.sub(r"^lama\b", "I am a", s)
    return s


def tokens_from_lines(lines, med):
    """Turn body lines into tokens. Each token is [text, flag] where flag marks the
    end of a paragraph ('p') or of a verse line ('v') after that token."""
    lines = [ln for ln in lines if ln and not is_header(ln)]
    n = len(lines)
    short = [len(ln) < 0.80 * med for ln in lines]
    # a short line printed at the left margin is the end of a prose paragraph, never verse
    at_margin = [getattr(ln, "left_rel", None) is not None and ln.left_rel < 0.02 for ln in lines]
    verse = [False] * n
    k = 0
    while k < n:
        if short[k] and not at_margin[k] and k + 1 < n and short[k + 1] \
                and re.match(r"^\W*[A-Z]", lines[k]) and re.match(r"^\W*[A-Z]", lines[k + 1]):
            j = k
            while j < n and short[j] and not at_margin[j] and re.match(r"^\W*[A-Z]", lines[j]):
                j += 1
            run = j - k
            if run >= 2:
                for q in range(k, j):
                    verse[q] = True
                k = j
                continue
        k += 1
    toks = []
    for idx, ln in enumerate(lines):
        words = ln.split(" ")
        if toks and toks[-1][0].endswith("-") and not toks[-1][0].endswith("--") \
                and re.search(r"[a-z]-$", toks[-1][0]) and words and re.match(r"^[a-z]", words[0]) \
                and toks[-1][1] is None:
            prev = toks[-1][0][:-1]
            joined = prev + words[0]
            hyph = prev + "-" + words[0]
            core_j = re.sub(r"[^A-Za-z']", "", joined)
            core_h = re.sub(r"[^A-Za-z'-]", "", hyph).lower()
            if core_h in HYPHENATED and HYPHENATED[core_h] >= 2 and \
                    HYPHENATED[core_h] >= SOLID.get(core_j.lower(), 0):
                toks[-1][0] = hyph
            elif is_word(core_j) or not is_word(prev + "-" + re.sub(r"\W+$", "", words[0])):
                toks[-1][0] = joined
            else:
                toks[-1][0] = hyph
            words = words[1:]
        elif toks and toks[-1][0].endswith(DASH) and words and toks[-1][1] is None:
            toks[-1][0] = toks[-1][0] + words[0]
            words = words[1:]
        first_word = True
        for w in words:
            if w:
                toks.append([w, None, first_word])
                first_word = False
        if toks:
            last_line = idx == n - 1
            if verse[idx]:
                toks[-1][1] = "v"
                if idx + 1 < n and not verse[idx + 1]:
                    toks[-1][1] = "vp"
            elif not last_line and getattr(lines[idx + 1], "indent", False):
                toks[-1][1] = "p"
            elif not last_line and short[idx] and re.search(r"[.?!:\"';)]\W{0,2}$", ln) \
                    and re.match(r"^\W*[A-Z0-9]", lines[idx + 1]):
                toks[-1][1] = "p"
            elif not last_line and verse[idx + 1]:
                toks[-1][1] = "p"
    if toks:
        toks[-1][1] = "p"
    return toks


HYPHENATED = collections.Counter()
SOLID = collections.Counter()


def collect_hyphen_stats(texts):
    for t in texts:
        for w in re.findall(r"(?<![\w-])([A-Za-z]+-[A-Za-z]+)(?![\w-])", t):
            HYPHENATED[w.lower()] += 1
        for w in re.findall(r"[A-Za-z]+", t):
            SOLID[w.lower()] += 1


STATS = collections.Counter()
MERGE_MODE = {"intersect": False, "union": True}


def merge_witness(a, b):
    """a, b: token lists [text, flag].  Returns corrected token list (flags from a,
    paragraph breaks kept only if b agrees where the two align)."""
    if not b:
        return [[t[0], t[1]] for t in a]
    at = [t[0] for t in a]
    bt = [t[0] for t in b]
    sm = difflib.SequenceMatcher(None, [x.lower() for x in at], [x.lower() for x in bt],
                                 autojunk=False)
    out = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            for i, j in zip(range(i1, i2), range(j1, j2)):
                flag = a[i][1]
                STATS["a_p"] += flag == "p"
                STATS["b_p"] += b[j][1] == "p"
                STATS["both"] += flag == "p" and b[j][1] == "p"
                if flag == "p" and not b[j][1] and i + 1 < len(a) and MERGE_MODE["intersect"]:
                    flag = None   # line split by OCR in one scan only
                if flag is None and b[j][1] == "p" and MERGE_MODE["union"]:
                    flag = "p"
                out.append([a[i][0], flag])
            continue
        aseg, bseg = at[i1:i2], bt[j1:j2]
        flag = a[i2 - 1][1] if i2 > i1 else None
        if op == "replace" and len(aseg) == len(bseg):
            for k in range(len(aseg)):
                out.append([choose(aseg[k], bseg[k]), a[i1 + k][1]])
            continue
        ba, bb = badness(aseg), badness(bseg)
        if op == "insert":
            if bb == 0 and any(len(re.sub(r"\W", "", x)) >= 2 for x in bseg) and len(bseg) <= 3:
                if out:
                    fl = out[-1][1]
                    out[-1][1] = None
                    for x in bseg:
                        out.append([x, None])
                    out[-1][1] = fl
                else:
                    out.extend([[x, None] for x in bseg])
            continue
        if op == "delete":
            junk_edge = len(aseg) == 1 and len(a[i1]) > 2 and a[i1][2] and \
                len(re.sub(r"[^A-Za-z0-9]", "", aseg[0])) <= 1 and aseg[0] not in ("a", "A", "O")
            if (ba == len(aseg) and len(aseg) <= 3) or junk_edge:
                if flag and out:
                    out[-1][1] = out[-1][1] or flag
                continue
            out.extend([list(x) for x in a[i1:i2]])
            continue
        # unequal replace
        if bb < ba and len(bseg) <= len(aseg) + 3:
            for x in bseg:
                out.append([x, None])
            if out:
                out[-1][1] = flag
        else:
            out.extend([list(x) for x in a[i1:i2]])
    return [[t[0], t[1]] for t in out]


def freq(tok):
    core = re.sub(r"[^A-Za-z]", "", tok).lower()
    return SOLID.get(core, 0)


def choose(ta, tb):
    """Pick between two OCR readings of the same printed word."""
    if ta == tb:
        return ta
    wa, wb = is_word(ta), is_word(tb)
    if wb and not wa:
        return tb
    if wa and not wb:
        return ta
    la, lb = re.sub(r"[^A-Za-z]", "", ta), re.sub(r"[^A-Za-z]", "", tb)
    if la == lb:
        # same word, different punctuation: distrust stray marks
        stray = lambda t: bool(re.search(r"[A-Za-z]'$|[A-Za-z][^A-Za-z\s'\-\u2014][A-Za-z]|[*^~<>{}|\\]", t)) \
            and not t.endswith("s'")
        if stray(ta) and not stray(tb):
            return tb
        return ta
    if wa and wb and la.lower() != lb.lower():
        fa, fb = freq(ta), freq(tb)
        if fb >= 20 * max(fa, 1) and fb >= 40:
            return tb
    return ta


CONFUSIONS = [("AV", "w"), ("VV", "W"), ("vv", "w"), ("rn", "m"), ("li", "h"), ("ii", "u"),
              ("tb", "th"), ("tli", "th"), ("c", "e"), ("e", "c"), ("o", "e"), ("e", "o"),
              ("n", "u"), ("u", "n"), ("a", "o"), ("o", "a"), ("1", "l"), ("l", "i"),
              ("i", "l"), ("f", "t"), ("t", "f"), ("h", "b"), ("b", "h"), ("0", "o"),
              ("y", "v"), ("v", "y"), ("s", "a"), ("a", "s"), ("in", "m"), ("m", "rn"),
              ("cl", "d"), ("d", "cl"), ("I", "l"), ("l", "I"), ("ri", "n"), ("j", "i"),
              ("i", "j"), ("r", "n"), ("n", "r"), ("é", "e"), ("Ave", "we"), ("rh", "th"),
              ("ni", "m"), ("iu", "m"), ("x", "n"), ("S", "s"), ("tlie", "the"), ("aud", "and"),
              ("}", "y"), ("{", "f"), ("]", "l"), ("[", "l"), ("!", "l"), ("1", "i"), ("3", "s"),
              ("5", "s"), ("8", "s"), ("0", "o"), ("6", "b"), ("^", ""), ("*", ""), ("rv", "w"),
              ("U", "ll"), ("B", "s"), ("a", "n"), ("/", "r"), ("/", "y"), ("/", "l"), ("^", "r"),
              ("/", "")]

FIXED = collections.Counter()


KJV_WORDS = set()


def fix_token(tok):
    """Repair an OCR word that is not in the dictionary by trying common confusions.
    Very rare dictionary words that are one confusion away from a very common word
    ("bis" for "his", "est" for "lest") are repaired too."""
    if is_word(tok):
        core = re.sub(r"[^A-Za-z]", "", tok)
        if not core or "-" in tok or "'" in tok or freq(tok) > 2 or core.lower() in KJV_WORDS \
                or core[0].isupper() or archaic(core.lower()):
            return tok
        cands = set()
        for a, b in CONFUSIONS:
            k = core.find(a)
            while k >= 0:
                cands.add(core[:k] + b + core[k + len(a):])
                k = core.find(a, k + 1)
        for ch in "abcdefghijklmnopqrstuvwxyz":
            cands.add(ch + core)
        good = [c for c in cands if c and freq(c) >= 200 * max(freq(tok), 1)]
        if not good:
            return tok
        best = max(good, key=freq)
        FIXED[(tok, best)] += 1
        return tok.replace(core, best, 1)
    m = re.match(r"^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$", tok)
    pre, core, post = m.groups()
    if not core:
        return tok
    if core == "0":
        return pre + "O" + post
    if tok.endswith("-") or "'" in core or freq(core) > 2 or \
            (core[0].isupper() and freq(core) > 1):
        return tok   # line-end fragment, contraction, or a recurring (proper) word
    if re.fullmatch(r"[A-Za-z]+[,;.]?[A-Za-z]+", core) and "." not in core:
        pass
    if pre.endswith("'"):
        return tok
    cands = {}

    def add(c, cost):
        if c and (c not in cands or cands[c] > cost):
            cands[c] = cost
    for a, b in CONFUSIONS:
        start = 0
        while True:
            k = core.find(a, start)
            if k < 0:
                break
            add(core[:k] + b + core[k + len(a):], 1)
            start = k + 1
    for k in range(len(core)):
        add(core[:k] + core[k + 1:], 1.5)                     # stray character
        for ch in "abcdefghijklmnopqrstuvwxyz":
            add(core[:k] + ch + core[k + 1:], 2)              # any single misread letter
            add(core[:k] + ch + core[k:], 2.5)                # a dropped letter
    good = [c for c in cands if is_word(c) and len(c) >= 2 and SOLID.get(c.lower(), 0) >= 20]
    if not good:
        # word run together with the next ("hadencouraged") -> split
        for k in range(2, len(core) - 1):
            l, r = core[:k], core[k:]
            if is_word(l) and is_word(r) and len(l) >= 2 and len(r) >= 2 and core.islower() and \
                    SOLID.get(l.lower(), 0) > 300 and SOLID.get(r.lower(), 0) > 100:
                FIXED[(tok, l + " " + r)] += 1
                return pre + l + " " + r + post
        return tok
    good.sort(key=lambda c: (cands[c], -SOLID.get(c.lower(), 0)))
    best = good[0]
    if SOLID.get(best.lower(), 0) < 20:
        return tok
    if core[0].isupper() and best[0].islower():
        best = best[0].upper() + best[1:]
    FIXED[(tok, best)] += 1
    return pre + best + post


def render(tokens):
    """Tokens -> blocks (strings and verse objects)."""
    blocks, cur, verse_lines = [], [], []

    def flush_para():
        if cur:
            s = finish(" ".join(cur))
            if s:
                blocks.append(s)
            cur.clear()

    for text, flag in tokens:
        cur.append(text)
        if flag in ("v", "vp"):
            s = finish(" ".join(cur))
            if s and len(s) > 100:          # prose swept into a verse run: keep as paragraph
                blocks.append(s)
            elif s:
                blocks.append({"t": "v", "text": s})
            cur.clear()
        elif flag == "p":
            flush_para()
    flush_para()
    return blocks


def finish(s):
    s = re.sub(r"\s+", " ", s).strip()
    # OCR stand-ins for punctuation
    s = re.sub(r"(^| )u (?=[A-Z])", r'\1" ', s)                 # u -> opening quote
    s = re.sub(r"(^| )0(?=[ ,!])", r"\1O", s)                    # 0 -> O
    s = re.sub(r"(?<=[a-z]) [71](?= [A-Z\"]|$)", "?", s)         # 7 / 1 -> ?
    s = re.sub(r"(^|[ \"])[71](?= [a-z])", r"\1I", s)             # 1 / 7 -> I
    s = re.sub(r"(^|[ \"])13 ?(?=[a-z]{2,})", r"\1B", s)          # 13ut -> But
    s = re.sub(r"\s*\b(?:M[oa]r?n|Ev)\.? ?Ex[a-z]*\.?\s*\S{0,3}(?=\s|$)", " ", s)  # signature marks
    s = re.sub(r"\*(?=[A-Z])", "", s)
    s = re.sub(r"(?<=[a-z]) j(?= [a-z])", ";", s)                # j -> ;
    s = re.sub(r"(?<=[a-z]) m(?= (?:the|his|her|my|thy|our|their|a|an|this|that|all|him|me|them|us|it)\b)",
               " in", s)                                         # m -> in
    s = re.sub(r"(?<=[A-Za-z]) ?'11\b", "'ll", s)                 # I '11 -> I'll
    s = re.sub(r"(?<=[A-Za-z]) '(s|t|m|ll|re|ve|d)\b", r"'\1", s)  # There 's -> There's
    s = re.sub(r"(?<=[a-z]) ([?!;:,.])", r"\1", s)
    s = re.sub(r"\s*—\s*", " — ", s)
    s = re.sub(r" ' (?=[A-Z])", " '", s)
    # a free-standing straight quote is an opening quote (OCR attaches closing
    # quotes to the word before them), unless nothing follows it
    toks = s.split(" ")
    out = []
    k = 0
    while k < len(toks):
        tok = toks[k]
        if tok == '"' and k + 1 < len(toks) and re.match(r"^[\w'(…]", toks[k + 1]) \
                and not (out and out[-1].endswith("'") and not out[-1].endswith("s'")):
            out.append('"' + toks[k + 1])
            k += 2
            continue
        if tok == '"' and out:
            out[-1] += '"'
        else:
            out.append(tok)
        k += 1
    s = " ".join(out)
    s = re.sub(r"\s*—\s*", "—", s)
    s = re.sub(r'"\s+(?=[,.;:?!])', '"', s)
    s = re.sub(r"\s+([,;:?!])", r"\1", s)
    s = re.sub(r"^[^A-Za-z0-9\"'(…]+", "", s)
    s = re.sub(r"\s+[^\sA-Za-z0-9\"'.?!)]{1,2}$", "", s)     # trailing junk
    s = re.sub(r'(?<=[.!?"])\s+[ft*]$', "", s)                # stray footnote marks
    s = re.sub(r"(?<=[a-z,.;:!?\"'])\*+", "", s)
    s = re.sub(r" \. (?=[A-Z])", " ", s)                       # stray full stop
    return s.strip()


# ----------------------------------------------------------------------------- per volume


def letters(s):
    return re.sub(r"[^a-z]", "", s.lower())


def first_text(lines, period, start, inline):
    """Normalised opening words of a reading's scripture text."""
    if period == "evening" and inline and len(letters(inline)) > 8:
        t = inline
    else:
        t = " ".join(x for x in lines[start + 1:start + 6] if x and not is_header(x))
    return letters(t)[:45]


def similar(a, b):
    if not a or not b:
        return False
    n = min(len(a), len(b), 45)
    return difflib.SequenceMatcher(None, a[:n], b[:n], autojunk=False).ratio() >= 0.75


def locate(lines, period, target, lo, hi):
    """Find the line in lines[lo:hi] where a reading whose scripture starts with
    `target` begins.  Returns (start, inline) or None."""
    best, best_r = None, 0.0
    for i in range(max(lo, 1), min(hi, len(lines))):
        ln = lines[i]
        qs = [x for x in (ln.find('"'), ln.find("'"), ln.find("*")) if 0 <= x < 40]
        if not ln or not qs or (lines[i - 1] and not is_header(lines[i - 1])):
            continue
        q = min(qs)
        if q > 3 and not re.search(r"\d", ln[:q]):
            continue
        cand = letters(ln[q:] + " " + " ".join(lines[i + 1:i + 3]))[:45]
        n = min(len(cand), len(target))
        if n < 15:
            continue
        r = difflib.SequenceMatcher(None, cand[:n], target[:n], autojunk=False).ratio()
        if r > best_r:
            best, best_r = i, r
    if best is None or best_r < 0.75:
        return None
    if period == "evening":
        ln = lines[best]
        q = min([x for x in (ln.find('"'), ln.find("'"), ln.find("*")) if 0 <= x < 40])
        return (best, ln[q:])
    return (best - 1, None)


NOHEAD = "\x00nohead"


def locate_body(lines, target, lo, hi):
    """Find where a reading's first body paragraph begins (used when its heading
    and text are illegible in one scan)."""
    best, best_r = None, 0.0
    for i in range(max(lo, 1), min(hi, len(lines))):
        if not lines[i] or len(letters(lines[i])) < 20:
            continue
        cand = letters(" ".join(lines[i:i + 3]))[:60]
        n = min(len(cand), len(target))
        if n < 30 or difflib.SequenceMatcher(None, letters(lines[i])[:20], target[:20]).ratio() < 0.7:
            continue
        r = difflib.SequenceMatcher(None, cand[:n], target[:n], autojunk=False).ratio()
        if r > best_r:
            best, best_r = i, r
    return best if best_r >= 0.8 else None


def reconcile(texts, starts, period, expected, report, names):
    """Make primary and witness agree on where each reading starts, using the
    text of the reading's scripture to re-find readings whose dated heading was
    misread in one scan."""
    for a, b in (("primary", "witness"), ("witness", "primary")):
        sa, sb = starts[a], starts[b]
        for k, md in enumerate(expected):
            if md not in sb:
                continue
            tb = first_text(texts[b], period, *sb[md])
            if sb[md][1] == NOHEAD or len(tb) < 12:
                continue
            prev_b = [e for e in expected[:k] if e in sb]
            if prev_b and sb[prev_b[-1]][1] != NOHEAD and \
                    similar(first_text(texts[b], period, *sb[prev_b[-1]]), tb):
                continue   # b's own segmentation is doubtful here
            if md in sa and (sa[md][1] == NOHEAD or
                             similar(first_text(texts[a], period, *sa[md]), tb)):
                continue
            prev = [sa[e][0] for e in expected[:k] if e in sa and sa[e][0] < (sa[md][0] if md in sa else 10**9)]
            nxt = [sa[e][0] for e in expected[k + 1:] if e in sa]
            lo = max(prev) + 1 if prev else 0
            hi = (max(nxt) if False else (min(nxt) if nxt else len(texts[a])))
            if md in sa:
                hi = max(hi, sa[md][0] + 1)
            hi = min(len(texts[a]), max(hi, lo) + 400)
            found = locate(texts[a], period, tb, lo, hi)
            a_ok = md in sa and sa[md][1] != NOHEAD and \
                len(first_text(texts[a], period, *sa[md])) >= 12
            if not found and not a_ok:
                s0, inl0 = sb[md]
                nxt_b = [sb[e][0] for e in expected[k + 1:] if e in sb]
                _, _, bbody = split_head(texts[b][s0 + 1:(min(nxt_b) if nxt_b else s0 + 60)],
                                         period, inl0)
                btext = letters(" ".join(x for x in bbody[:4] if x))[:60]
                bl = locate_body(texts[a], btext, lo, hi)
                if bl is not None:
                    found = (bl, NOHEAD)
            if found:
                # a start line used by another (mislabelled) date is taken over
                for e in [e for e in sa if e != md and abs(sa[e][0] - found[0]) <= 1]:
                    del sa[e]
                if md not in sa or sa[md][0] != found[0]:
                    report.append("realigned %s %d/%d in %s (line %d)" % (period, md[0], md[1],
                                                                       names[a], found[0]))
                sa[md] = found
            elif md in sa:
                report.append("WARNING %s %d/%d: %s and %s disagree" % (
                    period, md[0], md[1], names[a], names[b]))


END_MARK = re.compile(r"^\W*(TH\S{0,2}\s+[A-Z*]{2,4}|TABLE\s+OF\s+TEXTS|INDEX\s+OF.*|DATE\s*DU\w*|"
                      r".*PUBLICATIONS)\W*$")


def volume_entries(raw_dir, period, vol, report):
    texts = {}
    for key in ("primary", "witness"):
        texts[key] = load_lines(raw_dir, vol[key], key == "primary")
    starts = {}
    for key, lines in texts.items():
        cands = find_candidates(lines, period)
        st, expected = assign_dates(cands, vol["months"])
        starts[key] = fill_gaps(lines, period, st, expected)
    reconcile(texts, starts, period, expected, report, vol)
    segs = {}
    for key in texts:
        res, missing = with_stops(starts[key], expected)
        segs[key] = res
        report.append("%s %s: %d readings found, missing %s" % (
            period, vol[key], len(res), [("%d/%d" % md) for md in missing] or "none"))
    lens = [len(x) for x in texts["primary"] if len(x) > 30]
    lens.sort()
    med = lens[int(len(lens) * 0.75)] if lens else 60
    lens_w = sorted(len(x) for x in texts["witness"] if len(x) > 30)
    med_w = lens_w[int(len(lens_w) * 0.75)] if lens_w else 60
    entries = []
    dates = sorted(set(segs["primary"]) | set(segs["witness"]))
    for md in dates:
        use_primary = md in segs["primary"]
        key = "primary" if use_primary else "witness"
        lines = texts[key]
        start, stop, inline = segs[key][md]
        if stop is None:
            stop = next((i for i in range(start + 1, len(lines)) if END_MARK.match(lines[i])),
                        len(lines))
        if inline == NOHEAD:
            o = "witness" if use_primary else "primary"
            s2, e2, inl2 = segs[o][md]
            scripture, ref, _ = split_head(texts[o][s2 + 1:e2], period, inl2)
            body = lines[start:stop]
        else:
            scripture, ref, body = split_head(lines[start + 1:stop], period, inline)
        toks = tokens_from_lines(body, med if use_primary else med_w)
        other = "witness" if use_primary else "primary"
        wsc = None
        if md in segs[other]:
            s2, e2, inl2 = segs[other][md]
            if e2 is None:
                e2 = next((i for i in range(s2 + 1, len(texts[other]))
                           if END_MARK.match(texts[other][i])), len(texts[other]))
            if inl2 == NOHEAD:
                wsc, wref, wbody = scripture, ref, texts[other][s2:e2]
            else:
                wsc, wref, wbody = split_head(texts[other][s2 + 1:e2], period, inl2)
            wtoks = tokens_from_lines(wbody, med_w if use_primary else med)
            toks = merge_witness(toks, wtoks)
            if badness(scripture.split()) > badness(wsc.split()):
                scripture = wsc
            if not parse_ref(ref, period == "evening") and parse_ref(wref, period == "evening"):
                ref = wref
        else:
            report.append("no witness text for %s %d/%d" % (period, md[0], md[1]))
        toks = [[fix_token(t), f] for t, f in toks]
        blocks = render(toks)
        scripture = " ".join(fix_token(w) for w in clean_scripture(scripture).split(" "))
        entries.append({"md": md, "scripture": scripture, "ref_raw": ref, "blocks": blocks})
    return entries


def resolve_reference(e, period, report):
    """Returns (formatted reference, how, (usfm, chap, verses) or None)."""
    parsed = parse_ref(e["ref_raw"], period == "evening")
    quote = e["scripture"]
    if parsed and parsed[2] and ref_valid(*parsed) and overlap(quote, ref_text(*parsed)) >= 0.5:
        return format_ref(*parsed), "ok", parsed
    # OCR letter-for-digit confusions in the printed numbers ("8G : 7" -> "86 : 7")
    raw = e["ref_raw"]
    m = re.search(r"\d", raw)
    if m:
        head, nums = raw[:m.start()], raw[m.start():]
        for table in ({"G": "6", "T": "7", "Z": "2", "B": "8", "S": "5", "O": "0", "I": "1", "l": "1"},
                      {"G": "6", "T": "7", "Z": "2", "B": "8", "S": "8", "O": "0", "I": "1", "l": "1"}):
            alt = head + "".join(table.get(ch, ch) for ch in nums)
            p2 = parse_ref(alt, period == "evening")
            if p2 and p2[2] and ref_valid(*p2) and overlap(quote, ref_text(*p2)) >= 0.5:
                report.append("reference %s %d/%d: printed %r read as %s" % (
                    period, e["md"][0], e["md"][1], raw, format_ref(*p2)))
                return format_ref(*p2), "ok", p2
    # right book and chapter, misread verse number: look for the words in that chapter
    if parsed and parsed[2] and ref_valid(parsed[0], parsed[1], []):
        vs = KJV[parsed[0]][parsed[1] - 1]
        scored = [(overlap(quote, vs[v - 1]), v) for v in range(1, len(vs) + 1)]
        cov, v = max(scored)
        if cov >= 0.6 and [x for x, _ in scored].count(cov) == 1:
            res = (parsed[0], parsed[1], [(v, v)])
            report.append("reference %s %d/%d: printed %r -> verse in chapter %s" % (
                period, e["md"][0], e["md"][1], raw, format_ref(*res)))
            return format_ref(*res), "ok", res
    # a whole chapter (e.g. a psalm title) is cited
    if parsed and not parsed[2] and ref_valid(*parsed):
        return format_ref(*parsed), "ok", None
    bm = re.match(r"^\s*((?:[1-3I]\s*)?[A-Za-z][A-Za-z., ]*)", raw)
    guess_book = parsed[0] if parsed else (book_from(bm.group(1)) if bm else None)
    # locate the quotation in the KJV (fixes OCR-garbled chapter/verse numbers)
    hit = search_kjv(quote, guess_book)
    if hit:
        usfm, chap, v = hit
        cov, verses = best_span(quote, usfm, chap, v)
        if cov >= 0.6:
            if parsed and (parsed[0], parsed[1]) == (usfm, chap) and parsed[2] and \
                    ref_valid(*parsed) and parsed[2][0][0] <= v <= parsed[2][-1][1]:
                verses = parsed[2]
            res = (usfm, chap, verses)
            report.append("reference %s %d/%d: printed %r -> KJV match %s" % (
                period, e["md"][0], e["md"][1], e["ref_raw"], format_ref(*res)))
            return format_ref(*res), "kjv", res
    if parsed and ref_valid(*parsed):
        report.append("unverified reference %s %d/%d: %r (%s)" % (
            period, e["md"][0], e["md"][1], e["ref_raw"], quote[:70]))
        return format_ref(*parsed), "unverified", parsed
    report.append("UNRESOLVED reference %s %d/%d: %r (%s)" % (
        period, e["md"][0], e["md"][1], e["ref_raw"], quote[:60]))
    return re.sub(r"\s+", " ", e["ref_raw"]).strip(" .-\u2014"), "raw", None


def correct_scripture(quote, res):
    """Repair OCR errors in the quoted text by aligning it with the KJV verses."""
    if not res or not res[2]:
        return quote
    kjv = ref_text(*res).split()
    toks = quote.split(" ")
    core = lambda t: re.sub(r"[^A-Za-z0-9']", "", t).lower()
    sm = difflib.SequenceMatcher(None, [core(t) for t in toks], [core(t) for t in kjv],
                                 autojunk=False)
    out = list(toks)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op != "replace" or i2 - i1 != j2 - j1:
            continue
        for i, j in zip(range(i1, i2), range(j1, j2)):
            a, b = core(toks[i]), core(kjv[j])
            if not a or not b or a == b:
                continue
            if a in ("0",) and b == "o" or not is_word(toks[i]) or (a.isdigit() and b.isalpha()) or \
                    difflib.SequenceMatcher(None, a, b).ratio() >= 0.6:
                m = re.match(r"^([^A-Za-z0-9']*)(.*?)([^A-Za-z0-9']*)$", toks[i])
                word = re.sub(r"[^A-Za-z0-9']", "", kjv[j])
                if m.group(2)[:1].isupper() and word[:1].islower():
                    word = word[0].upper() + word[1:]
                if word.upper() == "LORD" and m.group(2)[:1].isupper():
                    word = "Lord"
                out[i] = m.group(1) + word + m.group(3)
    return " ".join(out)


def main():
    raw_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        tempfile.gettempdir(), "raw-devotionals", "jay")
    os.makedirs(raw_dir, exist_ok=True)
    load_vocab(raw_dir)
    build_verse_index()
    all_texts = [load_text(raw_dir, v[k]) for vols in VOLUMES.values() for v in vols
                 for k in ("primary", "witness")]
    collect_hyphen_stats(all_texts)
    report = []
    by_date = collections.defaultdict(list)
    stats = collections.Counter()
    for period, vols in VOLUMES.items():
        for vol in vols:
            for e in volume_entries(raw_dir, period, vol, report):
                ref, how, res = resolve_reference(e, period, report)
                e["scripture"] = correct_scripture(e["scripture"], res)
                stats[how] += 1
                by_date[e["md"][0]].append({
                    "month": e["md"][0], "day": e["md"][1], "period": period,
                    "scripture": e["scripture"], "reference": ref, "blocks": e["blocks"]})
    os.makedirs(OUT_DIR, exist_ok=True)
    order = {"morning": 0, "evening": 1}
    total = 0
    for m in range(1, 13):
        ents = sorted(by_date[m], key=lambda x: (x["day"], order[x["period"]]))
        total += len(ents)
        with open(os.path.join(OUT_DIR, "%02d.json" % m), "w", encoding="utf-8") as f:
            json.dump({"month": m, "entries": ents}, f, ensure_ascii=False, separators=(",", ":"))
        cnt = collections.Counter(x["period"] for x in ents)
        print("%02d: morning %d, evening %d (expected %d each)" % (
            m, cnt["morning"], cnt["evening"], DAYS_IN_MONTH[m - 1]))
        for p in ("morning", "evening"):
            have = {x["day"] for x in ents if x["period"] == p}
            miss = [d for d in range(1, DAYS_IN_MONTH[m - 1] + 1) if d not in have]
            if miss:
                print("   MISSING %s: %s" % (p, miss))
    meta = {
        "id": "jay",
        "title": "Morning and Evening Exercises",
        "author": "William Jay",
        "year": 1828,
        "periods": ["morning", "evening"],
        "description": "William Jay of Bath's \"Morning Exercises for the Closet\" and \"Evening "
                       "Exercises for the Closet\": a meditation on a text of Scripture for every "
                       "morning and evening of the year.",
        "source": "https://archive.org/details/morningexercises00jay",
        "sources": ["https://archive.org/details/%s" % v[k] for vols in VOLUMES.values()
                    for v in vols for k in ("primary", "witness")],
        "license": "public-domain",
    }
    with open(os.path.join(OUT_DIR, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("total entries:", total)
    print("references:", dict(stats))
    with open(os.path.join(raw_dir, "build-report.txt"), "w") as f:
        f.write("\n".join(report) + "\n\nOCR fixes:\n")
        for (a, b), n in FIXED.most_common():
            f.write("%5d  %s -> %s\n" % (n, a, b))
    for line in report:
        if "missing" in line or "UNRESOLVED" in line or "no witness" in line:
            print(line)
    print("report:", os.path.join(raw_dir, "build-report.txt"))


if __name__ == "__main__":
    main()
