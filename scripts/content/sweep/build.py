import json, glob, re, difflib, pickle, collections, sys
review=json.load(open('review.json'))
ans={}
for f in sorted(glob.glob('results/batch*.tsv'))+['manual00.tsv']:
    for line in open(f,encoding='utf-8'):
        p=line.rstrip('\n').split('\t')
        if p and p[0].isdigit(): ans[int(p[0])]=p[1:]
def sim(a,b): return difflib.SequenceMatcher(None,a.lower(),b.lower()).ratio()
def lev(a,b):
    p=list(range(len(b)+1))
    for i,ca in enumerate(a,1):
        q=[i]
        for j,cb in enumerate(b,1): q.append(min(p[j]+1,q[j-1]+1,p[j-1]+(ca!=cb)))
        p=q
    return p[-1]
alpha=lambda s: re.sub(r'[^A-Za-z]','',s)
edits=pickle.load(open('auto.pkl','rb'))
c=collections.Counter(); rej=[]
for x in review:
    a=ans.get(x['id'])
    if not a: c['missing']+=1; continue
    v=a[0]
    if x['kind']=='fix':
        if v=='Y': new=x['new']
        elif v=='R' and len(a)>1 and a[1].strip():
            new=a[1].strip()
            if max(sim(x['old'],new), sim(x['new'],new))<0.5: c['R-reject']+=1; rej.append((x['old'],new)); continue
        else: c['fix-N']+=1; continue
        c['fix-'+v]+=1
    else:
        if v!='R' or len(a)<2: c['lone-keep']+=1; continue
        new=a[1].strip()
        ws=x['old'].split(); nw=new.split()
        okedge = bool(nw) and (alpha(nw[0])==alpha(ws[0]) or alpha(nw[-1])==alpha(ws[-1]))
        if not okedge or len(nw)>len(ws) or lev(alpha(x['old']),alpha(new))>2 or sim(x['old'],new)<0.6:
            c['lone-reject']+=1; rej.append((x['old'],new)); continue
        c['lone-R']+=1
    if new==x['old']: continue
    edits.setdefault(x['f'],{}).setdefault(x['si'],[]).append((x['s'],x['e'],new,'review',x['old']))
# overlaps
for n,d in edits.items():
    for si in d:
        xs=sorted(d[si]); keep=[]; end=-1
        for e in xs:
            if e[0]>=end: keep.append(e); end=e[1]
            else: c['overlap']+=1
        d[si]=keep
print(c, sum(len(v) for d in edits.values() for v in d.values()))
pickle.dump(edits,open('final.pkl','wb'))
import random; random.seed(1)
for r in random.sample(rej,min(60,len(rej))): print('REJ',r)
