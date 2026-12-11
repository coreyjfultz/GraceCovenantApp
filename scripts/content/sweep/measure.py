import pickle,re,collections
from wordfreq import zipf_frequency
lm=pickle.load(open('lm.pkl','rb')); uni=lm['uni'] if isinstance(lm,dict) and 'uni' in lm else lm[0]
kjv=pickle.load(open('kjvvocab.pkl','rb')); src=pickle.load(open('src.pkl','rb'))
W=re.compile(r"[A-Za-z]+")
zc={}
def bad(w):
    l=w.lower()
    if uni.get(l,0)>=3 or l in kjv: return False
    if l not in zc: zc[l]=zipf_frequency(l,'en')
    return zc[l]<1.2
for name in ('docs_before.pkl','docs_after.pkl'):
    docs=pickle.load(open(name,'rb')); c=collections.Counter(); lone=collections.Counter()
    for n,segs in docs.items():
        k='gill' if 'gill' in n else src.get(n,'?')
        for _,t in segs:
            for m in W.finditer(t):
                w=m.group()
                if len(w)>2 and bad(w): c[k]+=1
            lone[k]+=len(re.findall(r"(?<=[a-z,;:.] )[b-hj-np-zB-HJ-NP-Z](?= [a-z])",t))
    print(name,'suspect words',dict(c),'total',sum(c.values()),'| lone letters',dict(lone),sum(lone.values()))
