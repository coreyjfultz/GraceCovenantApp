import json, re, os, sys, difflib, pickle
sys.argv=['x']; exec(open('scripture.py').read().split("changes=[]")[0])
KV=pickle.load(open('kjvvocab.pkl','rb'))
lm=pickle.load(open('lm.pkl','rb')); U=lm['uni'] if isinstance(lm,dict) and 'uni' in lm else lm[0]
W=re.compile(r"[A-Za-z’']+")
def odd(tok):
    l=tok.replace('’',"'").lower(); b=l.replace("'","")
    if not (l in KV or b in KV or U.get(b,0)>=5): return True
    if re.search(r"[a-z][A-Z]|[A-Z]{2,}[a-z]",tok) and tok not in ('LORD',): return True
    return False
out=[]
SKIP=[tuple(x) for x in json.load(open("skip3.json"))] if os.path.exists("skip3.json") else []
SKIP={tuple(x) for x in SKIP}
for dev in ['jay','hawker']:
    for f in sorted(os.listdir(f'{C}/devotionals/{dev}')):
        if not f[0].isdigit(): continue
        p=f'{C}/devotionals/{dev}/{f}'; d=json.load(open(p)); changed=False
        for e in d['entries']:
            s=e.get('scripture'); ref=e.get('reference')
            if not s or not ref: continue
            k=kjv(ref)
            if not k: continue
            toks=[m.group() for m in W.finditer(s)]
            if not any(odd(t) for t in toks) and not re.search(r"\w- \w",s): continue
            kt=list(W.finditer(k)); n=len(toks)
            sl=' '.join(t.lower() for t in toks)
            best=(0,None)
            for i in range(len(kt)):
                for L in range(max(1,n-3),n+3):
                    if i+L>len(kt): break
                    cand=' '.join(m.group().replace('’',"'").lower() for m in kt[i:i+L])
                    r=difflib.SequenceMatcher(None,sl.replace("'",""),cand.replace("'","")).ratio()
                    if r>best[0]: best=(r,(i,L))
            r,(i,L)=best if best[1] else (0,(0,0))
            if r<0.85: out.append(('NOMATCH',dev,e['month'],e['day'],e['period'],s,round(r,2))); continue
            a=kt[i].start(); b=kt[i+L-1].end(); new=k[a:b]
            if "'" in s or '’' not in json.dumps(e['blocks'][:2],ensure_ascii=False): new=new.replace('’',"'")
            new=new[0].upper()+new[1:]
            end=re.search(r"[.?!;:,]*[”\"]?$",s).group() or '.'
            new=new+ (end if not new[-1] in '.?!' else '')
            if new!=s: out.append(('FIX',dev,e['month'],e['day'],e['period'],s,new,round(r,2))); 
            if new!=s and os.environ.get('WRITE') and ((dev,e['month'],e['day'],e['period']) not in SKIP): e['scripture']=new; changed=True
        if changed:
            raw=open(p,encoding='utf-8').read(); nl='\n' if raw.endswith('\n') else ''
            kw=dict(separators=(',',':'),ensure_ascii=False) if raw.startswith('{"') else dict(ensure_ascii=False,indent=2)
            open(p,'w',encoding='utf-8').write(json.dumps(d,**kw)+nl)
for x in out: print(*x, sep=' | ')
