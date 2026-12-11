import pickle, re, json, collections, os
from wordfreq import zipf_frequency
docs = pickle.load(open('docs.pkl','rb'))
W = re.compile(r"[A-Za-z]+")
freq = collections.Counter(); bookcount = collections.Counter(); perdoc = {}
for name, segs in docs.items():
    c = collections.Counter()
    for _, t in segs:
        c.update(W.findall(t))
    perdoc[name] = c
    freq.update(c)
    bookcount.update(set(w.lower() for w in c))
# KJV vocab
kjv = set()
for dp,_,fs in os.walk('/home/user/GraceCovenantApp/content/bible'):
    for f in fs:
        try: kjv.update(w.lower() for w in W.findall(open(os.path.join(dp,f)).read()))
        except: pass
lower = collections.Counter()
for w,n in freq.items(): lower[w.lower()] += n
z = {w: zipf_frequency(w, 'en', wordlist='large') for w in lower}
pickle.dump(dict(freq=freq, lower=lower, bookcount=bookcount, perdoc=perdoc, kjv=kjv, z=z), open('stats.pkl','wb'))
print('types', len(lower), 'tokens', sum(lower.values()), 'kjv', len(kjv))
unk = [w for w in lower if z[w] < 1.0 and w not in kjv]
print('zipf<1 types', len(unk), 'tokens', sum(lower[w] for w in unk))
