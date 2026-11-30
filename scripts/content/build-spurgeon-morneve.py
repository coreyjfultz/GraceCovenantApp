#!/usr/bin/env python3
"""Build content/devotionals/spurgeon-morning-evening/ from CCEL's plain-text edition.

Source (public domain):
  https://www.ccel.org/ccel/spurgeon/morneve
  https://www.ccel.org/ccel/s/spurgeon/morneve/cache/morneve.txt

Usage (re-runnable; downloads the source if it is not already cached):
  python3 -I scripts/content/build-spurgeon-morneve.py [RAW_DIR]

RAW_DIR defaults to <system temp dir>/raw-devotionals/spurgeon.  The
downloaded file is treated purely as data.
"""
import json
import os
import re
import sys
import tempfile
import urllib.request

SOURCE_PAGE = "https://www.ccel.org/ccel/spurgeon/morneve"
SOURCE_TXT = "https://www.ccel.org/ccel/s/spurgeon/morneve/cache/morneve.txt"

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "content", "devotionals", "spurgeon-morning-evening")

MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]
DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
SINGLE_CHAPTER = {"Obadiah", "Philemon", "2 John", "3 John", "Jude"}

HEADER_RE = re.compile(r"^(Morning|Evening), (%s) (\d+)$" % "|".join(MONTHS))
REF_RE = re.compile(
    r"^\s*(?:--)?((?:[1-3] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)?) (\d+)(?::\s*([\d][\d,\- ]*))?\s*$")
RULE_RE = re.compile(r"^\s*_{10,}\s*$")
GOTO_RE = re.compile(r"^\s*\[\d+\]Go [Tt]o (Morning|Evening) Reading\s*$")


def fetch(raw_dir):
    os.makedirs(raw_dir, exist_ok=True)
    path = os.path.join(raw_dir, "morneve.txt")
    if not os.path.exists(path):
        print("downloading", SOURCE_TXT)
        with urllib.request.urlopen(SOURCE_TXT) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def verses(spec):
    """'1,2' -> '1-2'; '16, 18' -> '16, 18'; '3-5' unchanged."""
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit() \
            and int(parts[1]) == int(parts[0]) + 1:
        return "%s-%s" % (parts[0], parts[1])
    return ", ".join(parts)


def norm_ref(book, chap, vs):
    if book == "Psalms":
        book = "Psalm"
    if vs is None:
        if book in SINGLE_CHAPTER:   # "Jude 24" means verse 24
            return "%s 1:%s" % (book, chap)
        return "%s %s" % (book, chap)
    return "%s %s:%s" % (book, chap, verses(vs))


def clean(s):
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\[\d+\]", "", s)          # stray CCEL link markers
    s = s.replace("--", "—")
    return s


def strip_quotes(s):
    if len(s) > 1 and s[0] == '"' and s[-1] == '"' and s.count('"') == 2:
        return s[1:-1].strip()
    if s.startswith('"') and s.endswith('"'):
        inner = s[1:-1]
        # only strip if the outer pair encloses the whole text
        depth_ok = inner.count('"') % 2 == 0
        if depth_ok:
            return inner.strip()
    return s


def split_paragraphs(lines):
    """Paragraphs are separated by blank lines.  A double blank line starts a
    block of poetry in which every one-line paragraph is a verse line; the
    poetry ends at the first multi-line (prose) paragraph."""
    paras = []   # (text_lines, preceded_by_double_blank)
    cur, blanks = [], 0
    for ln in lines:
        if ln.strip() == "":
            if cur:
                paras.append((cur, pending_double))
                cur = []
            blanks += 1
            continue
        if not cur:
            pending_double = blanks >= 2
        blanks = 0
        cur.append(ln)
    if cur:
        paras.append((cur, pending_double))

    blocks, verse_mode = [], False
    for plines, dbl in paras:
        if dbl:
            verse_mode = True
        if verse_mode and len(plines) == 1:
            blocks.append({"t": "v", "text": clean(plines[0])})
            continue
        verse_mode = False
        blocks.append(clean(" ".join(plines)))
    return [b for b in blocks if (b if isinstance(b, str) else b["text"])]


def parse(path):
    lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
    entries, i = [], 0
    while i < len(lines):
        m = HEADER_RE.match(lines[i])
        if not m:
            i += 1
            continue
        period, month, day = m.group(1).lower(), MONTHS.index(m.group(2)) + 1, int(m.group(3))
        j = i + 1
        body = []
        while j < len(lines) and not HEADER_RE.match(lines[j]) and not RULE_RE.match(lines[j]) \
                and not re.match(r"^\s{20,}(%s|Indexes)\s*$" % "|".join(MONTHS), lines[j]):
            body.append(lines[j])
            j += 1
        i = j
        body = [ln for ln in body if not GOTO_RE.match(ln)]
        # scripture lines run up to the first reference line
        k = next(n for n, ln in enumerate(body) if REF_RE.match(ln))
        scripture = strip_quotes(clean(" ".join(ln for ln in body[:k] if ln.strip())))
        rm = REF_RE.match(body[k])
        reference = norm_ref(rm.group(1), rm.group(2), rm.group(3))
        rest = body[k + 1:]
        blocks = []
        # a second text + reference may follow (e.g. June 13 evening)
        nonblank = [n for n, ln in enumerate(rest) if ln.strip()]
        if len(nonblank) >= 2 and REF_RE.match(rest[nonblank[1]]) \
                and rest[nonblank[0]].strip().startswith('"'):
            rm2 = REF_RE.match(rest[nonblank[1]])
            blocks.append({"t": "sig", "text": "%s — %s" % (
                clean(rest[nonblank[0]]), norm_ref(rm2.group(1), rm2.group(2), rm2.group(3)))})
            rest = rest[nonblank[1] + 1:]
        # drop leading blanks so poetry detection is not triggered at the top
        while rest and not rest[0].strip():
            rest = rest[1:]
        blocks += split_paragraphs(rest)
        entries.append({"month": month, "day": day, "period": period,
                        "scripture": scripture, "reference": reference, "blocks": blocks})
    return entries


def main():
    raw_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        tempfile.gettempdir(), "raw-devotionals", "spurgeon")
    entries = parse(fetch(raw_dir))
    os.makedirs(OUT_DIR, exist_ok=True)
    seen = {(e["month"], e["day"], e["period"]) for e in entries}
    problems = []
    for mi in range(12):
        for d in range(1, DAYS_IN_MONTH[mi] + 1):
            for p in ("morning", "evening"):
                if (mi + 1, d, p) not in seen:
                    problems.append("missing %d/%d %s" % (mi + 1, d, p))
    if len(seen) != len(entries):
        problems.append("duplicate entries")
    for e in entries:
        if not e["blocks"] or not e["scripture"]:
            problems.append("empty %d/%d %s" % (e["month"], e["day"], e["period"]))
    order = {"morning": 0, "evening": 1}
    entries.sort(key=lambda e: (e["month"], e["day"], order[e["period"]]))
    for mi in range(12):
        month_entries = [e for e in entries if e["month"] == mi + 1]
        with open(os.path.join(OUT_DIR, "%02d.json" % (mi + 1)), "w", encoding="utf-8") as f:
            json.dump({"month": mi + 1, "entries": month_entries}, f,
                      ensure_ascii=False, separators=(",", ":"))
        print("%02d: %d entries" % (mi + 1, len(month_entries)))
    meta = {
        "id": "spurgeon-morning-evening",
        "title": "Morning and Evening",
        "author": "C. H. Spurgeon",
        "year": 1866,
        "periods": ["morning", "evening"],
        "description": "Charles Haddon Spurgeon's classic daily readings: a short meditation on a "
                       "verse of Scripture for every morning and evening of the year.",
        "source": SOURCE_PAGE,
        "license": "public-domain",
    }
    with open(os.path.join(OUT_DIR, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("total:", len(entries))
    for p in problems:
        print("PROBLEM:", p)


if __name__ == "__main__":
    main()
