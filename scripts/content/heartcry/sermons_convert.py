"""Build the HeartCry sermon-transcript collection from the WordPress REST JSON.
Mechanical conversion only. usage: python3 -I sermons_convert.py <sermons-full.json> <out.book>"""
import sys, re, json, html

SRC, OUT = sys.argv[1], sys.argv[2]
d = json.load(open(SRC, encoding='utf-8'))

YEARS = {  # year of the message (date_originally_preached / place), else year posted on heartcrymissionary.com
    'shocking-youth-message': 2002,
    'pray-and-be-alone-with-god': 2006,
    'regeneration-vs-decisionism-deeper-conference-2008': 2008,
    'inerrancy-sufficiency-and-the-church': 2015,
    'general-session-9-shepherds-conference-2016': 2016,
    'marriage-family-and-parenting-paul-washer': 2021,
    'the-will-of-god-your-sanctification': 2021,
    'what-is-the-gospel-2': 2024,
    'knowledge-of-god-psalm-1': 2024,
}


def text_of(frag):
    frag = re.sub(r'<br\s*/?>', '\n', frag)
    t = html.unescape(re.sub(r'<[^>]+>', '', frag))
    t = t.replace(' ', ' ')
    return t


def norm(t):
    return re.sub(r'\s+', ' ', t).strip()


def convert(item):
    c = item['content']['rendered']
    blocks = []
    body_plain = norm(text_of(c))
    dropped = []
    for m in re.finditer(r'<(p|h[1-6]|blockquote|figure|ul|ol)\b[^>]*>(.*?)</\1>', c, re.S):
        tag, inner = m.group(1), m.group(2)
        if tag == 'figure':
            # pull-quote: page decoration repeating a sentence of the transcript
            q = norm(text_of(inner)).strip('“”" ')
            core = q[:60]
            body_wo = body_plain.replace(norm(text_of(inner)), '')
            simp = lambda z: re.sub(r'[^a-z0-9 ]', '', z.lower())
            if core and (core in body_wo or simp(q)[:50] in simp(body_wo)):
                dropped.append(q)
                continue
            blocks.append({'t': 'q', 'text': norm(text_of(inner))})
            continue
        if tag.startswith('h'):
            t = norm(text_of(inner))
            if t:
                blocks.append({'t': 'h', 'text': t})
            continue
        if tag == 'blockquote':
            for para in re.findall(r'<p\b[^>]*>(.*?)</p>', inner, re.S) or [inner]:
                for piece in text_of(para).split('\n'):
                    if norm(piece):
                        blocks.append({'t': 'q', 'text': norm(piece)})
            continue
        if tag in ('ul', 'ol'):
            for li in re.findall(r'<li\b[^>]*>(.*?)</li>', inner, re.S):
                blocks.append(norm(text_of(li)))
            continue
        # paragraph; a bold "Transcript:" label is printed as its own heading
        lab = re.match(r'\s*<strong>\s*(Transcript(?:ion)?:?)\s*(?:<br\s*/?>)?\s*</strong>', inner)
        if lab:
            blocks.append({'t': 'h', 'text': lab.group(1)})
            inner = inner[lab.end():]
        for piece in text_of(inner).split('\n'):
            p = norm(piece)
            if not p:
                continue
            m2 = re.match(r'^(Transcript(?:ion)?:)\s*(.*)$', p)
            if m2 and not lab:
                blocks.append({'t': 'h', 'text': m2.group(1)})
                if m2.group(2):
                    blocks.append(m2.group(2))
                continue
            blocks.append(p)
    return blocks, dropped


items = [x for x in d if x['slug'] in YEARS]
items.sort(key=lambda x: (YEARS[x['slug']], x['date']))
chapters = []
report = []
for x in items:
    blocks, dropped = convert(x)
    y = YEARS[x['slug']]
    credit = f'Copyright {y}, Paul Washer of HeartCry Missionary Society. All rights reserved. Used by permission.'
    head = [credit + ' This article originally appeared here at www.heartcrymissionary.com: ' + x['link']]
    passage = (x.get('acf') or {}).get('entire_passage') or ''
    if passage.strip():
        head.append({'t': 'sig', 'text': passage.strip()})
    title = norm(html.unescape(x['title']['rendered']))
    chapters.append({'title': title, 'blocks': head + blocks})
    words = sum(len((b if isinstance(b, str) else b['text']).split()) for b in blocks)
    report.append((x['slug'], title, y, words, len(dropped)))

book = {
    'id': 'washer-heartcry-sermon-transcripts',
    'title': 'Sermon Transcripts from HeartCry',
    'author': 'Paul David Washer',
    'year': 2024,
    'category': 'sermons',
    'description': ('Nine sermons by Paul Washer (2002–2024) in the transcripts published on heartcrymissionary.com, '
                    'among them the "Shocking Youth Message", "Regeneration vs. Decisionism" and "Pray and Be Alone with God". '
                    'Used by permission of HeartCry Missionary Society. Copyright 2002–2024, Paul Washer of HeartCry Missionary Society. '
                    'All rights reserved. Used by permission. Each sermon begins with its own copyright line and link.'),
    'source': 'https://heartcrymissionary.com/sermons/',
    'license': 'used-by-permission',
    'copyright': 'Copyright 2002–2024, Paul Washer of HeartCry Missionary Society. All rights reserved. Used by permission.',
    'chapters': chapters,
}
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(book, f, ensure_ascii=False, separators=(',', ':'))
for r in report:
    print(*r, sep=' | ')
