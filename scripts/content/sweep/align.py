import json, glob, re, difflib, sys, collections
review=json.load(open('review.json'))
def load(b):
    rows={}
    for f in sorted(glob.glob(f'results/batch{b}*.tsv')):
        for line in open(f,encoding='utf-8'):
            p=line.rstrip('\n').split('\t')
            if p and p[0].isdigit(): rows[int(p[0])]=p[1:]
    return rows
def sim(a,b): return difflib.SequenceMatcher(None,a.lower(),b.lower()).ratio()
def fit(x, rep):
    old=x['old']; new=x.get('new') or ''
    return max(sim(old,rep), sim(new,rep) if new else 0)
for b in sys.argv[1:]:
    rows=load(b); ids=sorted(rows); good=bad=shift=0; ex=[]
    for i in ids:
        v=rows[i]
        if v[0]!='R' or len(v)<2: continue
        f0=fit(review[i],v[1])
        fn=max([fit(review[j],v[1]) for j in (i-2,i-1,i+1,i+2) if 0<=j<len(review)])
        if f0>=0.5: good+=1
        elif fn>=0.6: shift+=1; ex.append((i,review[i]['old'],v[1]))
        else: bad+=1
    print(b, len(rows), 'R good',good,'shifted',shift,'bad',bad, ex[:6])
