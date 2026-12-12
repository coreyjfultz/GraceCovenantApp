"""Apply edits.pkl (or a JSON list of fixes) to the content files, keeping each file's JSON layout."""
import pickle, json, os, sys
ROOT='/home/user/GraceCovenantApp/content'
docs = pickle.load(open('docs.pkl','rb'))
edits = pickle.load(open(sys.argv[1] if len(sys.argv)>1 else 'edits.pkl','rb'))
def fmt(raw, d):
    for kw in [dict(separators=(',',':'),ensure_ascii=False),dict(ensure_ascii=False,indent=2),dict(separators=(',',':')),dict(indent=2)]:
        s=json.dumps(d,**kw)
        if s==raw: return kw,''
        if s+'\n'==raw: return kw,'\n'
    return dict(separators=(',',':'),ensure_ascii=False),''
nfiles=nedits=0; skipped=0
for name, segd in edits.items():
    p=os.path.join(ROOT,name); raw=open(p,encoding='utf-8').read(); d=json.loads(raw)
    kw,nl=fmt(raw,d)
    for si,E in segd.items():
        path,text=docs[name][si]
        o=d
        for k in path[:-1]: o=o[k]
        if o[path[-1]]!=text: skipped+=1; continue
        for s,e,new,rule,old in sorted(E, key=lambda x:-x[0]):
            assert text[s:e]==old
            text=text[:s]+new+text[e:]; nedits+=1
        o[path[-1]]=text
    open(p,'w',encoding='utf-8').write(json.dumps(d,**kw)+nl); nfiles+=1
print('files',nfiles,'edits',nedits,'segments skipped (changed since scan)',skipped)
