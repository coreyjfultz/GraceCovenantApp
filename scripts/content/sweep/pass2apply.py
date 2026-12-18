import pickle,re,collections
src=pickle.load(open('src.pkl','rb')); docs=pickle.load(open('docs_after.pkl','rb'))
M=dict(x.split('>') for x in """unte>unto snould>should themselyes>themselves Jsaiah>Isaiah salyation>salvation betore>before Seripture>Scripture Seriptures>Scriptures seripture>scripture Chtist>Christ flesn>flesh cither>either Isracl>Israel yersion>version Egypr>Egypt Israclites>Israelites Israclite>Israelite Spitit>Spirit spitit>spirit unta>unto eyery>every Egyprians>Egyptians Egyplians>Egyptians pricst>priest heayen>heaven erom>from snews>shews snewed>shewed Sepruagint>Septuagint Septungint>Septuagint Septragint>Septuagint burat>burnt Menasseh>Manasseh Manesseh>Manasseh propher>prophet Canaar>Canaan Canaen>Canaan Leviles>Levites Csesar>Caesar Ceesar>Caesar Hkely>likely seyen>seven secing>seeing Jewisn>Jewish offetings>offerings whetefore>wherefore aposties>apostles docttines>doctrines Pharach>Pharaoh hving>living Hving>Living heving>having eurse>curse yery>very intetest>interest sertled>settled fruirs>fruits coutse>course bisnop>bishop ptiest>priest Israeliles>Israelites righteoushess>righteousness worda>words serpunt>serpent beheved>believed conseeration>consecration reconcihation>reconciliation tahen>taken Philipplans>Philippians servantz>servants foith>faith ptaises>praises wtought>wrought yain>vain establisn>establish censent>consent seuls>souls abrood>abroad Eeformers>Reformers Eeformation>Reformation Eeformed>Reformed Eemarks>Remarks Eedeemer>Redeemer""".split())
ROM=re.compile(r"\b(?=[xvil]*il)[xvil]{3,}\b|\b(?=[XVIL]*IL)[XVIL]{3,}\b")
VALID=re.compile(r"^(l?x{0,3})(ix|iv|v?i{0,3})$",re.I)
IX=re.compile(r"\bI(x[xvi]+|x)\b")
W=re.compile(r"[A-Za-z]+")
def fixrom(m):
    w=m.group(); r=re.sub(r"(?<=[iI])[lL]", lambda k: 'i' if k.group()=='l' else 'I', w)
    return r if VALID.match(r) and r!=w else w
edits={}; c=collections.Counter()
for n,segs in docs.items():
    k='gill' if 'gill' in n else src.get(n,'?')
    if k not in ('ocr','clean','gill'): continue
    for si,(path,t) in enumerate(segs):
        E=[]
        for m in W.finditer(t):
            if m.group() in M: E.append((m.start(),m.end(),M[m.group()],'p2',m.group())); c['map']+=1
        for m in ROM.finditer(t):
            r=fixrom(m)
            if r!=m.group(): E.append((m.start(),m.end(),r,'rom',m.group())); c['rom']+=1
        for m in IX.finditer(t):
            if len(m.group())>=3 and re.search(r"(Psa|Ps|Isa|Gen|Deut|Ezek|Jer|chap|ch|Exod|Num)\.?\s*$", t[max(0,m.start()-12):m.start()]):
                E.append((m.start(),m.end(),'l'+m.group()[1:],'ix',m.group())); c['ix']+=1
        if E:
            E.sort(); keep=[]; end=-1
            for e in E:
                if e[0]>=end: keep.append(e); end=e[1]
            edits.setdefault(n,{})[si]=keep
print(c)
pickle.dump(edits,open('pass2.pkl','wb'))
import random; random.seed(2)
allr=[(n,e) for n,d in edits.items() for v in d.values() for e in v if e[3]!='p2']
for x in random.sample(allr,min(25,len(allr))): print(x[1][4],'->',x[1][2])
