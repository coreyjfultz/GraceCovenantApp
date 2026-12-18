import json,re,os,glob,pickle,collections
lm=pickle.load(open('lm.pkl','rb')); U=lm['uni'] if isinstance(lm,dict) and 'uni' in lm else lm[0]
src=pickle.load(open('src.pkl','rb'))
ROOT='/home/user/GraceCovenantApp/content/'
TOK=re.compile(r"\b[A-Za-z]*(?:[a-z][A-Z]|[A-Z]{2}[a-z])[A-Za-z]*\b")
c=collections.Counter(); ex=collections.Counter()
def fix(m):
    t=m.group()
    if len(t)<3: return t
    for cand in (t, t.replace('Av','w').replace('AV','W')):
        l=cand.lower()
        if U.get(l,0)>=50 and not re.match(r"^(Mc|Mac|De|La|Le|Van|Di|Du|O)[A-Z]",cand):
            ups=sum(ch.isupper() for ch in cand)
            r = cand.upper() if ups>=len(cand)-1 and len(cand)>3 else (l.capitalize() if cand[0].isupper() else l)
            if r!=t: c['fix']+=1; ex[(t,r)]+=1; return r
    return t
def walk(o):
    if isinstance(o,str): return TOK.sub(fix,o)
    if isinstance(o,list): return [walk(x) for x in o]
    if isinstance(o,dict): return {k:(v if k in ('id','source','license','url','href','links','reference','ref','book') else walk(v)) for k,v in o.items()}
    return o
for n,k in src.items():
    if not (k=='ocr' or 'gill' in n): continue
    p=ROOT+n; raw=open(p,encoding='utf-8').read(); d=json.loads(raw)
    d2=walk(d)
    if d2!=d:
        kw=dict(separators=(',',':'),ensure_ascii=False) if raw.startswith(('{"','["')) else dict(ensure_ascii=False,indent=2)
        open(p,'w',encoding='utf-8').write(json.dumps(d2,**kw)+('\n' if raw.endswith('\n') else ''))
print(c); print(ex.most_common(80))
