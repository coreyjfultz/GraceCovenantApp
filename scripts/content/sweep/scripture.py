import json, re, os, difflib, sys
C='/home/user/GraceCovenantApp/content'
meta=json.load(open(C+'/bible/kjv/'+[f for f in os.listdir(C+'/bible/kjv') if f.endswith('.json')][0]))
NAME={}
for b in meta['books']:
    NAME[b['name'].lower()]=b['id']
NAME.update({'psalm':'PSA','song of songs':'SNG','canticles':'SNG','revelations':'REV'})
BK={}
def chap(bid,c):
    if bid not in BK: BK[bid]=json.load(open(f"{C}/bible/kjv/books/{bid}.json"))['chapters']
    ch=BK[bid]; return ch[c-1] if 0<c<=len(ch) else None
def kjv(ref):
    m=re.match(r"(.+?) (\d+):(\d+)(?:[-–](\d+))?", ref)
    if not m: return None
    bid=NAME.get(m.group(1).lower())
    if not bid: return None
    ch=chap(bid,int(m.group(2)))
    if not ch: return None
    a=int(m.group(3)); b=int(m.group(4) or a)
    return ' '.join(ch[a-1:b]) if a<=len(ch) else None
norm=lambda s: re.sub(r"[^a-z' ]","",s.lower().replace('’',"'")).split()
changes=[]
for dev in ['jay','hawker','spurgeon-morning-evening']:
    for f in sorted(os.listdir(f'{C}/devotionals/{dev}')):
        if not f[0].isdigit(): continue
        d=json.load(open(f'{C}/devotionals/{dev}/{f}'))
        for e in d['entries']:
            s=e.get('scripture'); ref=e.get('reference')
            if not s or not ref: continue
            k=kjv(ref)
            if not k: continue
            S=norm(s); toks=list(re.finditer(r"\S+",k)); K=[norm(t.group())[0] if norm(t.group()) else '' for t in toks]
            if ' '.join(S) in ' '.join(K): continue
            best=(0,None)
            n=len(S)
            for i in range(len(K)):
                for L in range(max(1,n-2), n+3):
                    if i+L>len(K): break
                    r=difflib.SequenceMatcher(None,' '.join(S),' '.join(K[i:i+L])).ratio()
                    if r>best[0]: best=(r,(i,L))
            if best[0]>=0.85:
                i,L=best[1]; new=k[toks[i].start():toks[i+L-1].end()]
                if s.rstrip()[-1:] in '.!?' and new[-1:] not in '.!?;:,': new+='.'
                elif new[-1:] in ',;:' and s.rstrip()[-1:] in '.!?': new=new[:-1]+s.rstrip()[-1]
                if new[0].islower() and s[0].isupper(): new=new[0].upper()+new[1:]
                changes.append((dev,f,e['month'],e['day'],e['period'],s,new,round(best[0],3)))
            else:
                changes.append((dev,f,e['month'],e['day'],e['period'],s,None,round(best[0],3)))
json.dump(changes,open('scripture-changes.json','w'),ensure_ascii=False)
fix=[c for c in changes if c[6]]; nomatch=[c for c in changes if not c[6]]
print(len(fix),'fixable',len(nomatch),'no match')
for c in fix[:40]: print(c[0][:4],c[2],c[3],c[4][:3],'|',c[5],'=>',c[6],c[7])
print('--- no match sample')
for c in nomatch[:15]: print(c[0][:4],c[2],c[3],c[4][:3],'|',c[5],c[7])
