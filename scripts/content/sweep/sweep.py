"""Compute OCR corrections for every content file. Output: edits.pkl = {name: {segidx: [(s,e,new,rule,old)]}}"""
import pickle, re, collections, math, time, sys
from corr import uni, bi, V, best
from wordfreq import zipf_frequency
from corr import candidates
CAP = pickle.load(open('capmap.pkl','rb'))
import itertools
docs = pickle.load(open('docs.pkl','rb')); src = pickle.load(open('src.pkl','rb'))
S = pickle.load(open('stats.pkl','rb')); L=S['lower']
def bic(a,b): return bi.get(a+' '+b,0)
def u(w): return uni.get(w,0)
LAT=set('et est ut in cum ad quod non qui quae quia sed enim ex de per pro sunt esse ab ac atque nec vel seu sic hoc id ita tamen autem etiam inter sub super quam quo nos vos eius ejus illis ille sive nisi ubi dum eo ea eum sua suum suis'.split())
TOK=re.compile(r"[A-Za-z]+")
def case_like(orig, new):
    if orig.isupper() and len(orig)>1: return new.upper()
    if orig[0].isupper(): return new[0].upper()+new[1:]
    return new
R_lama=re.compile(r"\b[lI]ama\b")
R_Iam=re.compile(r"(?<![A-Za-z.'’])[Il]am(?= [a-z])")
R_sic=re.compile(r"(\. )?\b(Sic|Szc|Sfc|Src|Slc)\.")
R_hyph=re.compile(r"\b([A-Za-z]+)- ([a-z]{2,})\b")
R_dot=re.compile(r"\b([a-z]{1,8})\. ([a-z]{2,})\b")
R_dig=re.compile(r"\b[A-Za-z]+[0-9]+[A-Za-z]+\b")
R_lone=re.compile(r"(?<=[A-Za-z,;:] )([b-hj-np-zB-HJ-NP-Z])(?= [a-z])")
DIG={'1':['l','i'],'0':['o'],'5':['s'],'8':['s'],'6':['b'],'4':['a'],'3':['s','e'],'9':['g']}
def digit_fix(w):
    if re.fullmatch(r"\d+(st|nd|rd|th|d|dly|ly|to|vo|mo|s)?", w, re.I): return None
    if not re.search(r"[A-Za-z]", w) or sum(ch.isalpha() for ch in w) < 2: return None
    opts=['']
    for ch in w:
        nx=[]
        for o in opts:
            for r in (DIG.get(ch,[ch]) if ch.isdigit() else [ch]): nx.append(o+r)
        opts=nx[:64]
    good={o for o in opts if o.lower() in V and u(o.lower())>=5}
    if len(good)==1:
        g=good.pop()
        if w.replace('0','').replace('1','').replace('3','').replace('4','').replace('5','').replace('6','').replace('8','').replace('9','').isupper(): g=g.upper()
        return g
    return None
def corrector_ok(w, c, mg, ctx, ed, t, s, e):
    l=w.lower(); single = mg>1e8
    if zipf_frequency(l,'en',wordlist='large')>=1.2: return False
    if len(c)==len(l)+1 and c[1:]==l and ctx<10: return False
    if l.endswith(('est','eth')) and len(l)>=6: return False
    if (c.startswith(l) or l.startswith(c)) and abs(len(c)-len(l))<=3:
        if not (len(l)>len(c) and l[0]==l[1]): return False
    if len(l)<=6 and ed>1.2: return False
    if ed>1.6: return False
    if (s>0 and ord(t[s-1])>127 and t[s-1].isalpha()) or (e<len(t) and ord(t[e])>127 and t[e].isalpha()): return False
    win=[x.lower() for x in TOK.findall(t[max(0,s-40):e+40])]
    if sum(1 for x in win if x in LAT)>=2: return False
    if w[0].isupper():
        if not (ed<=1.0 and ctx>=20 and u(c)>=50): return False
        if s>1 and t[s-2] not in '.!?:;"“(' and u(c)<5000 and c not in ('god','lord','christ','jesus','israel'): return False
    if ctx<3 and not (ed<=0.6 and u(c)>=500 and (single or mg>=4)): return False
    if not single and mg<2.5: return False
    return True
def split_fix(l):
    if len(l)<4: return None
    bestv=None
    for i in range(1,len(l)):
        a,b=l[:i],l[i:]
        if len(b)<2: continue
        if len(a)==1 and a not in ('a','i'): continue
        if (len(a)>=2 and (a not in V or u(a)<100)) or b not in V or u(b)<100: continue
        c=bic(a,b)
        if c>=30 and (bestv is None or c>bestv[0]): bestv=(c,a,b)
    return bestv
edits=collections.defaultdict(lambda: collections.defaultdict(list))
cnt=collections.Counter(); t0=time.time()
for name,segs in docs.items():
    sc=src[name]
    if sc=='derived' or name.startswith('library/') and name.endswith('.json'): continue
    gill = name.startswith('commentaries/gill/')
    for si,(path,t) in enumerate(segs):
        E=edits[name][si]
        def add(s,e,new,rule):
            if t[s:e]!=new: E.append((s,e,new,rule,t[s:e])); cnt[rule]+=1
        for m in R_lama.finditer(t):
            ctx=t[max(0,m.start()-14):m.start()]+t[m.end():m.end()+12]
            if re.search(r"Eli|Eloi|sab|Azab|subb", ctx): continue
            add(m.start(),m.end(),'I am a','lama')
        for m in R_Iam.finditer(t): add(m.start(),m.end(),'I am','Iam')
        if sc!='tcp':
            for m in R_sic.finditer(t):
                if t[max(0,m.start()-8):m.start()].endswith('Diodor.') or 'Diodor' in t[max(0,m.start()-10):m.start()+2]: continue
                if m.group(1): add(m.start(),m.end(),', &c.','sic')
                else: add(m.start(),m.end(),'&c.','sic')
        for m in R_hyph.finditer(t):
            a,b=m.group(1),m.group(2); j=(a+b).lower()
            if j in V and u(j)>=20 and not (a.lower() in V and b in V and bic(a.lower(),b)>=2):
                add(m.start(),m.end(),a+b,'hyph')
        if sc in ('ocr','clean'):
            for m in R_dot.finditer(t):
                a,b=m.group(1),m.group(2); j=a+b
                if re.fullmatch(r'[ivxlcdm]+',a): continue
                if u(j)>=5 and bic(a,b)==0 and not (a in V and u(a)>2000 and b in V and u(b)>2000):
                    add(m.start(),m.end(),j,'dot')
            for m in R_dig.finditer(t):
                g=digit_fix(m.group())
                if g: add(m.start(),m.end(),g,'digit')
        if gill:
            for m in re.finditer(r"(?<=[A-Za-z]) z(?= [a-z])", t): add(m.start(),m.end(),';','gill-z')
        if sc=='ocr':
            for m in re.finditer(r"(?<=[\s“\"(])J(?= ([a-z]+))", t):
                if bic('i',m.group(1))>=30 and bic('j',m.group(1))==0: add(m.start(),m.end(),'I','J-I')
        if gill:
            for m in R_lone.finditer(t):
                Lt=m.group(1)
                if Lt in 'zJ': continue
                pw=TOK.findall(t[max(0,m.start()-30):m.start()]); nw=TOK.match(t, m.end()+1)
                if not pw or not nw: continue
                p,n=pw[-1].lower(),nw.group().lower()
                if p in V and n in V and bic(p,n)>=15: add(m.start()-1,m.end(),'','gill-lone')
        # word-level: splits + corrector (not tcp)
        if sc in ('ocr','clean'):
            toks=[(m.group(),m.start(),m.end()) for m in TOK.finditer(t)]
            for k,(w,s,e) in enumerate(toks):
                l=w.lower()
                if l in V or len(l)<3 or L.get(l,0)>12: continue
                if w.isupper() and len(w)>1: continue
                if e<len(t) and t[e] in '-0123456789' or s>0 and t[s-1] in '-0123456789': continue
                z=zipf_frequency(l,'en',wordlist='large')
                if z>=1.2: continue
                win=[x.lower() for x in TOK.findall(t[max(0,s-40):e+40])]
                if sum(1 for x in win if x in LAT)>=2: continue
                # long s: f -> s
                if 'f' in l:
                    idx=[i for i,ch in enumerate(l) if ch=='f'][:4]; bestls=None
                    for r in range(1,len(idx)+1):
                        for comb in itertools.combinations(idx,r):
                            cand=''.join('s' if i in comb else ch for i,ch in enumerate(l))
                            if cand in V and u(cand)>=3 and (bestls is None or u(cand)>u(bestls)): bestls=cand
                    if bestls:
                        nw=case_like(w,bestls)
                        if bestls in CAP: nw=nw[0].upper()+nw[1:]
                        add(s,e,nw,'longs'); continue
                prev=toks[k-1][0].lower() if k>0 else None; nxt=toks[k+1][0].lower() if k+1<len(toks) else None
                r=best(l,prev,nxt)
                if r:
                    (scv,c,ed),mg,ctx=r
                    if corrector_ok(w,c,mg,ctx,ed,t,s,e):
                        nw=case_like(w,c)
                        if c in CAP: nw=nw[0].upper()+nw[1:]
                        tier='word-auto' if (ed<=0.6 and ctx>=50 and (mg>=5) and u(c)>=200) else 'word'
                        add(s,e,nw,tier); continue
                    if ed<=1.0 and mg>=1: continue   # a plausible one-word reading exists: don't split
                if w.islower() or (w[0].isupper() and w[1:].islower()):
                    sp=split_fix(l)
                    if sp and (sp[0]>=100 or (len(l)>6 and sp[0]>=30)):
                        _,a,b=sp
                        if w[0].isupper() and sp[0]<100: continue
                        a2='I' if a=='i' else case_like(w,a)
                        add(s,e,a2+' '+b,'split')
    if len(edits)%50==0: print(len(edits), int(time.time()-t0), dict(cnt), flush=True)
# resolve overlaps: keep earlier-added (rules before words), drop overlapping
final={}
for name,segd in edits.items():
    out={}
    for si,E in segd.items():
        E2=[]; used=[]
        for x in E:
            s,e=x[0],x[1]
            if any(not (e<=a or s>=b) for a,b in used): continue
            used.append((s,e)); E2.append(x)
        if E2: out[si]=sorted(E2)
    if out: final[name]=out
pickle.dump(final, open('edits.pkl','wb'))
print('DONE', dict(cnt), sum(len(E) for d in final.values() for E in d.values()))
