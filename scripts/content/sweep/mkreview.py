import pickle, re, json, collections, random, os
from corr import uni, V
E=pickle.load(open('edits.pkl','rb')); docs=pickle.load(open('docs.pkl','rb')); src=pickle.load(open('src.pkl','rb'))
def u(w): return uni.get(w,0)
AUTO={'word-auto','dot','hyph','Iam','lama','sic','digit','gill-lone','gill-z','J-I','longs'}
auto={}; review=[]
def snap(t,s,e,pad=70):
    ws=max(0,s-pad); we=min(len(t),e+pad)
    while ws>0 and t[ws-1]!=' ' and s-ws<pad+20: ws-=1
    while we<len(t) and t[we]!=' ' and we-e<pad+20: we+=1
    return ws,we
for n,d in E.items():
    for si,xs in d.items():
        t=docs[n][si][1]
        for (s,e,new,rule,old) in xs:
            if rule=='longs':
                l=new.lower()
                if u(l)<20 or re.search(r"[-—]\s*$", t[max(0,s-4):s]): 
                    review.append(dict(f=n,si=si,s=s,e=e,old=old,new=new,kind='fix')); continue
            if rule in AUTO: auto.setdefault(n,{}).setdefault(si,[]).append((s,e,new,rule,old))
            else: review.append(dict(f=n,si=si,s=s,e=e,old=old,new=new,kind='fix'))
# lone letters outside Gill: span = prev word + letter + next word
R_lone=re.compile(r"(?<=[A-Za-z,;:.] )([b-hj-np-zB-HJ-NP-Z])(?= [A-Za-z])")
taken=collections.defaultdict(list)
for n,d in auto.items():
    for si,xs in d.items(): taken[(n,si)]+= [(x[0],x[1]) for x in xs]
for x in review: taken[(x['f'],x['si'])].append((x['s'],x['e']))
nl=0
for n,segs in docs.items():
    if n.startswith('commentaries/gill/') or src[n]=='derived' or (n.startswith('library/') and n.endswith('.json')): continue
    for si,(path,t) in enumerate(segs):
        for m in R_lone.finditer(t):
            Lt=m.group(1); e1=m.end()
            if Lt in 'vxcVXCLMDl' and re.match(r"[.,]? ?\d", t[e1:e1+3]): continue
            nx=re.match(r" ([A-Za-z]+)", t[e1:])
            if Lt=='e' and nx and nx.group(1).lower() in ('contra','contrario','regione','mortuis','converso','diametro','cathedra','vestigio','re'): continue
            if Lt in 'AB' and nx and nx.group(1) in ('B','C'): continue
            pv=re.search(r"([A-Za-z]+)([,;:.]?) $", t[max(0,m.start()-30):m.start()])
            s = m.start()-len(pv.group(0)) if pv else m.start()
            e = e1+len(nx.group(0)) if nx else e1
            if any(not (e<=a or s>=b) for a,b in taken[(n,si)]): continue
            taken[(n,si)].append((s,e))
            review.append(dict(f=n,si=si,s=s,e=e,old=t[s:e],new=None,kind='lone')); nl+=1
print('auto', sum(len(v) for d in auto.values() for v in d.values()), 'review', len(review), 'lone', nl)
pickle.dump(auto, open('auto.pkl','wb'))
# write batches
random.seed(0)
for i,x in enumerate(review): x['id']=i
json.dump(review, open('review.json','w'))
os.makedirs('batches', exist_ok=True)
for f in os.listdir('batches'): os.remove('batches/'+f)
B=12; per=(len(review)+B-1)//B
for b in range(B):
    with open(f'batches/batch{b:02d}.txt','w') as fh:
        for x in review[b*per:(b+1)*per]:
            t=docs[x['f']][x['si']][1]; ws,we=snap(t,x['s'],x['e'])
            before=t[ws:x['s']].replace('\n',' '); after=t[x['e']:we].replace('\n',' ')
            prop = f"⟦{x['old']} → {x['new']}⟧" if x['kind']=='fix' else f"⟦{x['old']}⟧"
            title=x['f'].split('/')[-1].rsplit('.',1)[0]
            fh.write(f"{x['id']}\t{title}\t{before}{prop}{after}\n")
print(per, 'per batch')
