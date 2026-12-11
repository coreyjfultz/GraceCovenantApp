# Extract every prose string from the content files: (source, path, text)
import json, os, sys, pickle
ROOT = '/home/user/GraceCovenantApp/content'
SKIP_KEYS = {'id','source','license','category','t','d','p','book','ref','reference','url','links','href','year','month','day','period'}
def walk(o, path, out):
    if isinstance(o, str):
        if ' ' in o and len(o) > 3: out.append((path, o))
    elif isinstance(o, list):
        for i, x in enumerate(o): walk(x, path + [i], out)
    elif isinstance(o, dict):
        for k, v in o.items():
            if k in SKIP_KEYS: continue
            walk(v, path + [k], out)
docs = {}
for sub in ['library', 'commentaries', 'devotionals']:
    for dp, _, fs in os.walk(os.path.join(ROOT, sub)):
        for f in sorted(fs):
            if not (f.endswith('.book') or f.endswith('.cmt') or f.endswith('.json')): continue
            if f in ('meta.json', 'by-verse.json'): continue
            p = os.path.join(dp, f)
            try: d = json.load(open(p))
            except Exception as e: print('skip', p, e); continue
            out = []; walk(d, [], out)
            docs[os.path.relpath(p, ROOT)] = out
pickle.dump(docs, open('docs.pkl', 'wb'))
print(len(docs), sum(len(v) for v in docs.values()), sum(len(t) for v in docs.values() for _, t in v) / 1e6, 'M chars')
