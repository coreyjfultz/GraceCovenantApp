import json, re, os, sys
sys.argv=['x']; exec(open('scripture.py').read().split("changes=[]")[0])
W=re.compile(r"[A-Za-z’']+")
for dev in ['jay','hawker']:
    for f in sorted(os.listdir(f'{C}/devotionals/{dev}')):
        if not f[0].isdigit(): continue
        for e in json.load(open(f'{C}/devotionals/{dev}/{f}'))['entries']:
            s=e.get('scripture'); k=kjv(e.get('reference') or '')
            if not s or not k: continue
            kt=[m.group().replace('’',"'").lower() for m in W.finditer(k)]
            sw=[m.group().replace('’',"'").lower() for m in W.finditer(s)]
            n=len(sw); best=None
            for i in range(0,len(kt)-n+1):
                diffs=[(sw[j],kt[i+j]) for j in range(n) if sw[j]!=kt[i+j]]
                if best is None or len(diffs)<len(best): best=diffs
            if best and len(best)<=max(2,n//6):
                sh=[(a,b) for a,b in best if len(a)<=2 and len(b)<=3 and a not in ('he','ye','we','me','us','it','in','on','to','of','or','an','my','so','do','no','be','by','is','as','at','if')]
                if sh: print(dev,e['month'],e['day'],e['period'],sh,'|',s[:90])
