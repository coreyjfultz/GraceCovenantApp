# Build a word unigram/bigram model from the clean (proofread) texts + KJV
import pickle, re, collections, os, json
docs = pickle.load(open('docs.pkl','rb'))
ROOT='/home/user/GraceCovenantApp/content'
def srcof(name):
    if name.startswith('commentaries/gill') or name.startswith('devotionals/hawker') or name.startswith('devotionals/jay'): return 'ocr'
    if name.startswith('commentaries/poole'): return 'tcp'
    if name.startswith('commentaries/') or name.startswith('devotionals/'): return 'clean'
    if name.endswith('.json'): return 'derived'
    head=open(os.path.join(ROOT,name)).read(4000)
    m=re.search(r'"source":"([^"]*)"',head); s=m.group(1) if m else ''
    if 'archive.org' in s: return 'ocr'
    if 'github.com' in s: return 'tcp'
    return 'clean'
src = {n: srcof(n) for n in docs}
pickle.dump(src, open('src.pkl','wb'))
T = re.compile(r"[a-z]+")
uni = collections.Counter(); bi = collections.Counter()
def feed(text):
    toks = T.findall(text.lower())
    uni.update(toks)
    bi.update(a+' '+b for a,b in zip(toks, toks[1:]))
n=0
for name, segs in docs.items():
    if src[name] != 'clean': continue
    n+=1
    for _, t in segs: feed(t)
for dp,_,fs in os.walk(os.path.join(ROOT,'bible')):
    for f in fs:
        p=os.path.join(dp,f)
        try:
            d=json.load(open(p))
        except Exception: continue
        def walk(o):
            if isinstance(o,str): feed(o)
            elif isinstance(o,list): [walk(x) for x in o]
            elif isinstance(o,dict): [walk(v) for v in o.values()]
        walk(d)
print('clean docs', n, 'tokens', sum(uni.values()), 'types', len(uni), 'bigrams', len(bi))
pickle.dump((uni, bi), open('lm.pkl','wb'), protocol=5)
