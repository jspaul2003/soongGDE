"""Independent parsing of saved history, references, lanes, trace directories and invalid input."""
from pathlib import Path
import xml.etree.ElementTree as ET
from collections import Counter
from tempfile import TemporaryDirectory
import json, struct, subprocess, lzma
from hashlib import sha256
root=Path(__file__).resolve().parents[1]
base=Path('/Applications/SnapGene.app/Contents/Resources')
checker=root/'build/check'
files=sorted(p for p in base.rglob('*') if p.suffix in ('.dna','.prot','.rna','.gel','.praln','.dnaln','.scf','.ztr'))
def run(paths):
    r=subprocess.run([checker,*paths],capture_output=True,check=True)
    results=[json.loads(line) for line in r.stdout.splitlines()]
    assert len(results)==len(paths)
    return results
counts=Counter()
def visit(node, parent, out):
    for child in node.findall('Node'):
        k=len(out)
        row={'key':child.get('ID',''),'title':child.get('name','Unnamed record')}
        if parent is not None:row['parent']=parent
        out.append(row)
        visit(child,k,out)
for p,doc in zip(files,run(files)):
    b=p.read_bytes()
    assert doc['id']==sha256(b).hexdigest()
    sections=[];nodes=[];refs=[];lanes=[];saved_text=[]
    if p.suffix=='.scf':
        hdr=struct.unpack_from('>8I4s4I',b,4)
        assert hdr[8]==b'3.00'
        ranges=[('Samples',hdr[1],hdr[0]*hdr[9]*4),('Base records',hdr[5],hdr[2]*12),('Comments',hdr[7],hdr[6]),('Private data',hdr[12],hdr[11])]
        for name,pos,n in ranges:
            if n:sections.append([name,str(pos),str(n)])
        assert int(sections[-1][1])+int(sections[-1][2])==len(b)
    elif p.suffix=='.ztr':
        i=10
        while i<len(b):
            kind,n=struct.unpack_from('>4sI',b,i)
            i+=8+n
            length=struct.unpack_from('>I',b,i)[0];i+=4
            sections.append([kind.decode(),str(i),str(length)])
            i+=length
        assert i==len(b)
    else:
        pos=0
        while pos<len(b):
            tag,n=struct.unpack_from('>BI',b,pos)
            data=b[pos+5:pos+5+n];pos+=5+n
            if tag==5:
                saved_text=[p.get('sequence','') for p in ET.fromstring(data).findall('Primer')]
            if tag==7:
                xz=data.startswith(b'\xfd7zXZ\0')
                xml=ET.fromstring(lzma.decompress(data) if xz else data)
                visit(xml,None,nodes)
                counts['XZ history files' if xz else 'plain history files']+=1
            if tag==6:
                xml=ET.fromstring(data)
                refs=[{k:v for k,v in e.attrib.items() if k!='journal'} for e in xml.iter('Reference')]
            if tag==33:
                xml=ET.fromstring(data)
                titles={e.get('segId'):e.get('name') for e in xml.iter('InputFile')}
                for e in xml.find('Lanes'):
                    key=e.get('segId','')
                    lanes.append({'number':e.get('number'),'source':key,'role':{'LadderLane':'Reference','TemplateLane':'Document'}[e.tag],'label':titles.get(key,'')})
        assert pos==len(b)
    assert [entry.get('archivedText',entry['sequence']) for entry in doc['primers']]==saved_text
    counts['saved text values']+=len(saved_text)
    for field,expected in [('sections',sections),('history',nodes),('references',refs),('lanes',lanes)]:
        assert doc[field]==expected, (field,p.suffix,len(expected),len(doc[field]))
        counts[field]+=len(expected)
    assert not any(('omitted' in s or 'unresolved' in s) for s in doc['warnings'])
print('Archive comparisons passed on',len(files),'bundled files')
print(dict(counts))
def block(k,b):return struct.pack('>BI',k,len(b))+b
header=block(9,b'SnapGene'+struct.pack('>HHH',1,15,20))+block(0,b'\x03NNNN')
invalid=[b'.scf', b'.scf'+bytes(124),b'\xaeZTR\r\n\x1a\n\x01',b'\xaeZTR\r\n\x1a\n\x01\x02BASE\xff\xff\xff\xff\0\0\0\0']
for f in files:
    if f.suffix in ('.scf','.ztr'):invalid.extend([f.read_bytes()[:-1],f.read_bytes()[:92]])
with TemporaryDirectory() as tmp:
    test=Path(tmp)/'example'
    values=['n-n','N'*1001,'  Mixed <text> & symbols  ','']
    directory=ET.Element('Primers')
    for text in values:
        ET.SubElement(directory,'Primer',name='Placeholder',sequence=text)
    fixture=header+block(5,ET.tostring(directory))
    test.write_bytes(fixture)
    document=run([test])[0]
    entries=document['primers']
    assert [entry.get('archivedText',entry['sequence']) for entry in entries]==values
    assert any('original text' in warning for warning in document['warnings'])
    assert test.read_bytes()==fixture
    print('Preserved original saved text for',len(values),'edge cases')
    for data in invalid:
        test.write_bytes(data)
        a=subprocess.run([checker,test],capture_output=True)
        assert a.returncode==1,(len(data),a.returncode)
    for xml in (b'\xfd7zXZ\0garbage',b'<HistoryTree><Node>',b'<!DOCTYPE HistoryTree><HistoryTree/>',lzma.compress(b'<HistoryTree><Node name="bad">')):
        test.write_bytes(header+block(7,xml))
        d=run([test])[0]
        assert not d['history'] and len(d['warnings'])==1 and d['warnings'][0].startswith('History omitted.')
    print('Additional checks passed on',len(invalid),'malformed trace files and 4 invalid history blocks.')
