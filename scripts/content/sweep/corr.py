import pickle, re, collections, math, functools
uni, bi = pickle.load(open('lm.pkl','rb'))
import pickle as _p
KJV = _p.load(open('stats.pkl','rb'))['kjv']
V = {w for w,c in uni.items() if c >= 3} | KJV
VC = {w for w,c in uni.items() if c >= 5}
# --- deletion index (SymSpell style) for distance-2 candidates
def deletes(w, d=2):
    out={w}; fr={w}
    for _ in range(d):
        nf=set()
        for x in fr:
            for i in range(len(x)): nf.add(x[:i]+x[i+1:])
        out|=nf; fr=nf
    return out
IDX = collections.defaultdict(list)
for w in VC:
    if len(w) < 3: continue
    for d in deletes(w, 2 if len(w) >= 5 else 1): IDX[d].append(w)
# --- weighted edit distance with OCR confusions
SUB = {}
def addsub(a,b,c):
    SUB[(a,b)] = min(SUB.get((a,b),9), c)
for a,b in ['ec','ce','oc','co','ea','ae','oa','ao','eo','oe','hb','bh','hk','kh','nh','hn','nu','un','fs','sf','ft','tf','tl','lt','li','il','ij','ji','yv','vy','rt','tr','sa','as','gq','qg','ur','ru','an','na','ce','ue','eu','nr','rn','ot','to','ci','ic','hl','lh','ef','fe','sz','zs','gy','yg']: addsub(a,b,0.6)
MULTI = {('rn','m'):0.6,('m','rn'):0.6,('ii','u'):0.6,('u','ii'):0.6,('li','h'):0.6,('h','li'):0.6,('cl','d'):0.6,('d','cl'):0.6,('vv','w'):0.5,('in','m'):0.7,('m','in'):0.7,('ri','n'):0.7,('n','ri'):0.7,('tl','d'):0.8,('ni','m'):0.7,('m','ni'):0.7,('fi','h'):0.8,('ft','st'):0.4,('fl','sl'):0.4,('ff','ss'):0.4,('fh','sh'):0.4,('rr','m'):0.9,('iu','m'):0.8,('nn','m'):0.9,('h','lr'):0.8,('d','ol'):0.8,('b','lo'):0.9,('w','iv'):0.8,('k','lc'):0.8}
@functools.lru_cache(maxsize=None)
def wed(s, t):
    n,m=len(s),len(t); INF=99
    D=[[INF]*(m+1) for _ in range(n+1)]; D[0][0]=0
    for i in range(n+1):
        for j in range(m+1):
            v=D[i][j]
            if v>=INF: continue
            if i<n and j<m:
                c = 0 if s[i]==t[j] else SUB.get((s[i],t[j]),1.0)
                D[i+1][j+1]=min(D[i+1][j+1], v+c)
            if i<n: D[i+1][j]=min(D[i+1][j], v+(0.8 if s[i] in "'.-,il" else 1.0))   # OCR noise char
            if j<m: D[i][j+1]=min(D[i][j+1], v+1.0)  # dropped char
            for (a,b),c in MULTI.items():
                if s.startswith(a,i) and t.startswith(b,j):
                    D[i+len(a)][j+len(b)]=min(D[i+len(a)][j+len(b)], v+c)
            if i+1<n and j+1<m and s[i]==t[j+1] and s[i+1]==t[j]:
                D[i+2][j+2]=min(D[i+2][j+2], v+1.0)
    return D[n][m]
@functools.lru_cache(maxsize=200000)
def candidates(w):
    if len(w) < 3: return ()
    cs=set()
    for d in deletes(w, 2 if len(w)>=5 else 1):
        cs.update(IDX.get(d,()))
    # also multi-char confusions that change length by >2 are rare; ok
    out=[]
    for c in cs:
        if abs(len(c)-len(w))>2: continue
        e=wed(w,c)
        lim = 1.0 if len(w)<=4 else (1.6 if len(w)<=6 else 2.2)
        if e<=lim: out.append((c,e))
    return tuple(out)
def lp_uni(c): return math.log(uni.get(c,0)+0.5)
def bic(a,b): return bi.get(a+' '+b,0)
def score(c, e, prev, nxt):
    s = 0.35*lp_uni(c) - 3.2*e
    if prev: s += math.log(bic(prev,c)+0.3) - 0.5*math.log(uni.get(prev,1)+1)*0  # raw counts
    if nxt: s += math.log(bic(c,nxt)+0.3)
    return s
def best(w, prev, nxt):
    cs=candidates(w)
    if not cs: return None
    sc=sorted(((score(c,e,prev,nxt),c,e) for c,e in cs), reverse=True)
    top=sc[0]; second=sc[1][0] if len(sc)>1 else -1e9
    ctx = (bic(prev,top[1]) if prev else 0) + (bic(top[1],nxt) if nxt else 0)
    return top, top[0]-second, ctx
