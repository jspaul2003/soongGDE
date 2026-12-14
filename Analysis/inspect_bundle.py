"""Build a local report from this Mac's installed SnapGene bundle. No app execution."""
import lzma
from modules import report, ancestry
import sys, struct, re, hashlib, pathlib, plistlib, collections, json, csv, subprocess
from pathlib import Path
from xml.etree import ElementTree as ET
from collections import Counter,defaultdict
ROOT=Path(__file__).resolve().parents[1]
APP=Path(sys.argv[1] if len(sys.argv)>1 else '/Applications/SnapGene.app')
BASE=APP/'Contents'
OUT=ROOT/'Report'
OUT.mkdir(exist_ok=True)
PL=plistlib.loads((BASE/'Info.plist').read_bytes())
def sha(b):return hashlib.sha256(b).hexdigest()
def name(b):return b.split(b'\0')[0].decode('utf8','replace')
def write(name, data):
    (OUT/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
def integer(b,o): return struct.unpack_from('<I',b,o)[0]
def parse_slice(b,arch):
    # Decode load commands, sections and function boundary counts, with no code patches.
    assert integer(b,0)==0xfeedfacf
    sections={}; libs=[]; segments={}; offset=32; funcs=None
    for _ in range(integer(b,16)):
        cmd,length=struct.unpack_from('<II',b,offset)
        assert length>=8 and offset+length<=len(b)
        if cmd==25:
            seg=name(b[offset+8:offset+24])
            vm,vmLen,fo,fs=struct.unpack_from('<4Q',b,offset+24)
            segments[seg]=fs
            if seg in ('__TEXT','__DATA_CONST','__DATA'):assert vm-fo==1<<32
            for j in range(integer(b,offset+64)):
                pos=offset+72+j*80
                label=name(b[pos:pos+16])
                size,start=struct.unpack_from('<QI',b,pos+40)
                sections[seg+'.'+label]=(start,size)
        elif cmd in (12,0x80000018,0x8000001f,0x80000023):
            s=offset+integer(b,offset+8)
            libs.append([name(b[s:offset+length]),'weak' if cmd==0x80000018 else 'direct'])
        elif cmd==0x26:
            start,size=struct.unpack_from('<II',b,offset+8)
            funcs=0
            for val in b[start:start+size]:
                if not val:break
                if val<128:funcs+=1
        offset+=length
    dataStart,dataLength=sections['__DATA_CONST.__const']
    ro,roLength=sections['__TEXT.__const']
    # Qt6 QMetaObject data has references to the string and integer tables.
    # Check both against section bounds, string lengths, metadata revisions,
    # method names and signal counts before accepting a class.
    objects={}; ui=[]
    for p in range(dataStart,dataStart+dataLength-56,8):
        s,m=integer(b,p+8),integer(b,p+16)
        if not (ro<=s<ro+roLength-8 and ro<=m<ro+roLength-56): continue
        rev,classIdx,infoCount,infoIndex,n,idx,props,propIdx,enums,enumIdx,ctors,ctorIdx,flags,sig=struct.unpack_from('<14I',b,m)
        if rev!=12 or classIdx!=0 or n>5000 or sig>n or (n and idx<14): continue
        length=integer(b,s)
        if length==0 or length%8 or length>64000: continue
        names=[];relative=length
        for t in range(s,s+length,8):
            k,l=struct.unpack_from('<II',b,t)
            if k!=relative or s+k+l>=ro+roLength or b[s+k+l]!=0:break
            names.append(b[s+k:s+k+l].decode('utf8','replace'))
            relative+=l+1
        if len(names)!=length//8 or not re.fullmatch(r'[a-zA-Z_][A-Za-z0-9_:.<>]*',names[0]):continue
        if m+(idx+6*n)*4>ro+roLength:continue
        kinds=Counter(); methods=[]
        for j in range(n):
            ni,argc,params,tag,f,metatype=struct.unpack_from('<6I',b,m+idx*4+j*24)
            if ni>=len(names) or tag>=len(names) or argc>500:break
            kinds[f&12]+=1
            if names[0] in ("ExportGraphicOptions","ExportFilesView","PrintablePage","PrintingOptionsDialog","Preferences","FontLibrary","OpenRecentFileMenu","NoteScannerImpl","CollectionSearchControl","CollectionSearchDialog","CollectionsDisplayColumnsPane","CollectionSettingsDisplayPage","FileMenuState","TableController","RecentDocumentWidget","RecentManager","SearchWidget","SearchOptionsDialog","SettingsWindow","ExportPane::Impl","CollectionSearchForm","CollectionAllSearchForm","View","ViewContainer","MapView","SequenceView","SequenceViewContainer","TableView","ScrollArea","TreeView","ViewerScrollBar","SequenceWindow","MainWindow","WindowManager","TextViewer","SequenceViewWidget","HistoryView","HistoryViewContainer","FilesView","AbstractFeaturesView","AbstractFeaturesViewContainer","CollectionTreeView","ViewMenuState","ViewOptionsWindow","SideToolBar","AnnotationsViewContainer"):
                methods.append([names[0],names[ni],{0:"Method",4:"Signal",8:"Slot",12:"Constructor"}[f&12],argc])
        if sum(kinds.values())!=n or kinds[4]!=sig:continue
        ui.extend(methods)
        objects[p]=(names[0],integer(b,p),n,sig,kinds[8],props,enums)
    table={}
    for label,parent,n,sig,slots,props,enums in objects.values():
        base=objects.get(parent,[''])[0]
        table[label]=[base,n,sig,slots,props,enums]
    return dict(arch=arch,bytes=len(b),sha256=sha(b),segments=segments,functions=funcs,
                sections={k:v[1] for k,v in sections.items()},dependencies=libs,classes=table,ui=sorted(ui))

def main_binary():
    data=(BASE/'MacOS'/PL['CFBundleExecutable']).read_bytes()
    magic,num=struct.unpack_from('>II',data)
    assert magic==0xcafebabe
    slices={}
    for i in range(num):
        cpu,_,offset,size,_=struct.unpack_from('>5I',data,8+i*20)
        arch={0x100000c:'arm64',0x1000007:'x86_64'}[cpu]
        slices[arch]=parse_slice(data[offset:offset+size],arch)
    return sha(data),slices

def translation(path):
    data=path.read_bytes();i=16; contexts=Counter()
    while i+5<=len(data):
        tag,length=struct.unpack_from('>BI',data,i);i+=5
        stop=i+length
        if tag==105:
            while i<stop:
                k=data[i];i+=1
                if k==1:continue
                assert k in (3,6,7,8)
                n=struct.unpack_from('>I',data,i)[0];i+=4
                if n==0xffffffff:n=0
                if k==7:contexts[data[i:i+n].decode()]+=1
                i+=n
            assert i==stop
        i=stop
    return contexts

def inventory():
    rows=[];stats=defaultdict(Counter);bins=[]
    for p in sorted(BASE.rglob('*')):
        rel=p.relative_to(BASE)
        if p.is_symlink():
            rows.append([str(rel),'Link',0,''])
            continue
        if not p.is_file():continue
        dig=hashlib.sha256();size=0
        with p.open('rb') as f:
            first=f.read(4);f.seek(0)
            while chunk:=f.read(1024*1024):
                dig.update(chunk);size+=len(chunk)
        kind='File'
        if first in (b'\xca\xfe\xba\xbe',b'\xcf\xfa\xed\xfe',b'\xfe\xed\xfa\xcf',b'\xca\xfe\xba\xbf'):
            kind='Mach-O candidate';bins.append([str(rel),size])
        rows.append([str(rel),kind,size,dig.hexdigest()])
        key='/'.join(rel.parts[:2]) if len(rel.parts)>1 else 'Root metadata'
        stats[key]['files']+=1;stats[key]['size']+=size
    with (OUT/'Bundle inventory.csv').open('w',newline='') as f:
        c=csv.writer(f); c.writerow(['Relative to Contents','Kind','File bytes','SHA-256']); c.writerows(rows)
    return rows,[[k,v['files'],v['size']] for k,v in sorted(stats.items(),key=lambda kv:-kv[1]['size'])],bins

def documents():
    dec=PL['UTExportedTypeDeclarations']+PL['UTImportedTypeDeclarations']
    tags={v['UTTypeIdentifier']:v.get('UTTypeTagSpecification',{}).get('public.filename-extension',[]) for v in dec}
    rows=[]
    for d in PL['CFBundleDocumentTypes']:
        ids=d.get('LSItemContentTypes',[]);extensions=[]
        for i in ids:
            exts=tags.get(i,[])
            extensions+=exts if isinstance(exts,list) else [exts]
        rows.append([d['CFBundleTypeName'],', '.join(extensions),d.get('CFBundleTypeRole',''),d.get('LSHandlerRank',''),', '.join(ids)])
    return rows

def packets():
    ptypes=defaultdict(Counter);sizes=defaultdict(list); roots=defaultdict(set);attrs=defaultdict(lambda:defaultdict(set))
    counts=Counter(); versions=Counter(); perfile=[];formats=Counter()
    for p in sorted((BASE/'Resources').rglob('*')):
        if p.suffix not in ('.dna','.rna','.prot','.gel','.dnaln','.praln','.ftrs'):continue
        b=p.read_bytes()
        if b[5:13]!=b'SnapGene':continue
        counts[p.suffix]+=1
        words=struct.unpack_from('>HHH',b,13)
        versions[p.suffix,words]+=1
        i=0; tags=[]
        while i<len(b):
            k,n=struct.unpack_from('>BI',b,i);v=b[i+5:i+5+n];i+=5+n
            ptypes[k][p.suffix]+=1; sizes[k].append(n);tags.append(k)
            if k==7 and v.startswith(b'\xfd7zXZ\x00'):
                v=lzma.decompress(v)
            if v.lstrip().startswith(b'<') and b'<!DOCTYPE' not in v:
                try:root=ET.fromstring(v)
                except ET.ParseError:pass
                else:
                    roots[k].add(root.tag)
                    for el in root.iter():attrs[k][el.tag].update(el.attrib.keys())
            if v.startswith(b'\xfd7zXZ\x00'):formats[k,'XZ signature']+=1
            if v.startswith(b'{'):formats[k,'Opening brace']+=1
        assert i==len(b)
        perfile.append([str(p.relative_to(BASE)),p.suffix,len(b),len(tags),', '.join(map(str,tags))])
    inferred={0:'DNA sequence',9:'Header',16:'Embedded record',21:'Protein sequence',23:'Embedded document',24:'Alignment JSON',25:'Saved rows',32:'RNA sequence',34:'XZ data',35:'XZ data'}
    result=[]
    for k in sorted(ptypes):
        label=', '.join(roots[k]) or inferred.get(k,'Uninterpreted')
        result.append([k,label,len(sizes[k]),min(sizes[k]),max(sizes[k]),'  '.join(t+' × '+str(n) for t,n in sorted(ptypes[k].items()))])
    fields=[[k,t,', '.join(sorted(v))] for k in sorted(attrs) for t,v in sorted(attrs[k].items())]
    return result,perfile,fields,[[a,*b,n] for (a,b),n in sorted(versions.items())]

def build():
    sig=subprocess.run(['codesign','--verify','--deep','--strict',str(APP)],capture_output=True)
    assert sig.returncode==0,sig.stderr
    digest,slices=main_binary(); arm=slices['arm64']['classes'];intel=slices['x86_64']['classes']
    assert slices['arm64']['ui']==slices['x86_64']['ui']
    print('UI method records',len(slices['arm64']['ui']))
    print('Slices',[(a,len(d['classes']),d['functions'],len(d['dependencies'])) for a,d in slices.items()])
    print('Equal',sum(arm[k]==intel.get(k) for k in arm),'In both',len(set(arm)&set(intel)),'Linked parents',sum(bool(v[0]) for v in arm.values()))
    print('Examples',[(k,arm.get(k)) for k in ('SequenceView','SequenceViewer','SequenceWindow','AlignmentViewer','DesktopApplication')])
    ja,zh=[translation(BASE/'Resources/translations'/('SnapGene_'+lang+'.qm')) for lang in ['ja','zh']]
    names=sorted(set(arm)|set(intel)|set(ja)|set(zh),key=str.casefold)
    classes=[]
    for k in names:
        a=arm.get(k);x=intel.get(k)
        source='Both match' if a and a==x else 'Different' if a and x else 'ARM' if a else 'Intel' if x else 'Catalog only'
        classes.append([k,source,*(a or x or ['']*6),ja[k],zh[k]])
    print('Name union',len(names),'JA',len(ja),sum(ja.values()),'ZH',len(zh),sum(zh.values()))
    inventoryRows,bygroup,executables=inventory()
    packetrows,examples,schema,headers=packets()
    docs=documents()
    print('Files',sum(g[1] for g in bygroup),'bytes',sum(g[2] for g in bygroup),'binaries',len(executables),'sample containers',len(examples),'tags',len(packetrows),'xml elements',len(schema))
    print(headers)
    depNames=sorted(set(dep[0] for sl in slices.values() for dep in sl['dependencies']))
    deps=[[p,*(dict(slices[arch]['dependencies']).get(p,'') for arch in ('arm64','x86_64'))] for p in depNames]
    sectionNames=sorted(set(s for sl in slices.values() for s in sl['sections']))
    sections=[[s,*(slices[arch]['sections'].get(s,'') for arch in ('arm64','x86_64'))] for s in sectionNames]
    data=dict(version=PL['CFBundleShortVersionString'],identifier=PL['CFBundleIdentifier'],sha=digest,
              executableBytes=(BASE/'MacOS/SnapGene').stat().st_size,files=sum(g[1] for g in bygroup),bytes=sum(g[2] for g in bygroup),
              matched=sum(arm[k]==intel.get(k) for k in arm),parents=sum(bool(v[0]) for v in arm.values()),
              tables=dict(components=classes,methods=slices["arm64"]["ui"],types=docs,packets=packetrows,xml=schema,headers=headers,examples=examples,libraries=deps,sections=sections,groups=bygroup,binaries=executables,files=inventoryRows),
              architectures=slices)
    data['tables'].update(report(BASE,executables))
    data['tables']['ancestry']=ancestry(arm)
    print('Module tables',{k:len(data['tables'][k]) for k in ['modules','edges','uses','ancestry']})
    write('Analysis.json',data)
    template=Path(__file__).with_name('template.html')
    if template.exists():
        text=template.read_text().replace('/*DATA*/', json.dumps(data,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c'))
        (OUT/'SnapGene analysis.html').write_text(text)
if __name__=='__main__':build()
