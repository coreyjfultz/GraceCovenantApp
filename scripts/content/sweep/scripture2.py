import json, re, os, sys
sys.argv=['x']; exec(open('scripture.py').read().split("changes=[]")[0])
import pickle; KV=pickle.load(open('kjvvocab.pkl','rb'))
def lev(a,b):
    p=list(range(len(b)+1))
    for i,ca in enumerate(a,1):
        c=[i]
        for j,cb in enumerate(b,1): c.append(min(p[j]+1,c[j-1]+1,p[j-1]+(ca!=cb)))
        p=c
    return p[-1]
W=re.compile(r"[A-Za-z’']+")
out=[]
for dev in ['jay','hawker']:
    for f in sorted(os.listdir(f'{C}/devotionals/{dev}')):
        if not f[0].isdigit(): continue
        p=f'{C}/devotionals/{dev}/{f}'; d=json.load(open(p)); changed=False
        for e in d['entries']:
            s=e.get('scripture'); ref=e.get('reference')
            if not s or not ref: continue
            k=kjv(ref)
            if not k: continue
            s2=re.sub(r"(\w)- (\w)", r"\1\2", s)          # broken hyphenation
            kt=[m.group().replace('’',"'").lower() for m in W.finditer(k)]
            st=list(W.finditer(s2))
            sw=[m.group().replace('’',"'").lower() for m in st]
            # find alignment: best offset in kjv with same token count
            n=len(sw); best=None
            for i in range(0,len(kt)-n+1):
                diffs=[(j,sw[j],kt[i+j]) for j in range(n) if sw[j]!=kt[i+j]]
                if best is None or len(diffs)<len(best[1]): best=(i,diffs)
            if best is None: continue
            i,diffs=best
            ok=all(lev(a.replace("'",""),b.replace("'",""))<=2 and (len(b)>=3 or a.replace("'","")==b.replace("'","")) for _,a,b in diffs) and len(diffs)<=max(2,n//6)
            # apostrophe-only differences ('Lords' vs "lord's") also OK
            PRON={'him','them','her','his','their','he','she','they','it','us','we','me','you','ye'}
            def variant(a,b):
                a=a.replace("'",""); b=b.replace("'","")
                if {a,b}<=PRON: return True
                pairs=[('or','our'),('show','shew'),('jubilee','jubile'),('steadfast','stedfast'),('honor','honour'),('savior','saviour'),('neighbor','neighbour'),('labor','labour'),('favor','favour'),('color','colour')]
                for x,y in pairs:
                    if (x in a and a.replace(x,y)==b) or (x in b and b.replace(x,y)==a): return True
                return False
            if any(variant(a,b) for _,a,b in diffs): continue
            if any(j>0 and st[j].group()[0].isupper() and a.replace("'",'') in KV and a.replace("'",'')!=b.replace("'",'') for j,a,b in diffs): continue
            if not ok: continue
            new=s2
            for j,a,b in sorted(diffs,reverse=True):
                m=st[j]; orig=m.group()
                km=[x.group() for x in W.finditer(k)][i+j]
                rep=km.replace('’',"'")
                if rep.isupper() and len(rep)>1: rep=rep.capitalize()
                if j==0 and orig[0].isupper(): rep=rep[0].upper()+rep[1:]
                apos='’' if '’' in s or '’' in json.dumps(e['blocks'][:3],ensure_ascii=False) else "'"
                rep=rep.replace("'",apos)
                new=new[:m.start()]+rep+new[m.end():]
            if new!=s:
                out.append((dev,e['month'],e['day'],e['period'],s,new)); e['scripture']=new; changed=True
        if changed and '--write' in sys.argv[1:] or (changed and os.environ.get('WRITE')):
            raw=open(p,encoding='utf-8').read()
            nl='\n' if raw.endswith('\n') else ''
            kw=dict(separators=(',',':'),ensure_ascii=False) if raw.startswith('{"') else dict(ensure_ascii=False,indent=2)
            open(p,'w',encoding='utf-8').write(json.dumps(d,**kw)+nl)
print(len(out))
for x in out: print(x[0][:3],x[1],x[2],x[3][:3],'|',x[4],'=>',x[5])
