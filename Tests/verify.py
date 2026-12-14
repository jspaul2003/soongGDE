"""Independent read-only audit. No sample content or private filenames are written."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import io, json, plistlib, struct, subprocess, sys
import xml.etree.ElementTree as ET
try:
    from Bio import SeqIO, __version__ as bio_version
except ImportError:
    SeqIO = None

root = Path(__file__).resolve().parents[1]
check = root / 'build/check'
app = Path(sys.argv[1] if len(sys.argv)>1 else '/Applications/SnapGene.app') / 'Contents'
manifest = plistlib.loads((app/'Info.plist').read_bytes())
codes = {'.dna':(1,0),'.prot':(2,21),'.rna':(7,32),'.dnaln':(3,None),'.praln':(4,None),'.gel':(8,None)}
paths = sorted(p for p in (app/'Resources').rglob('*') if p.suffix in codes)
assert paths
def digest(b): return sha256(b).hexdigest()
def run(paths):
    lines = subprocess.check_output([check,*paths]).splitlines()
    assert len(lines)==len(paths)
    return map(json.loads, lines)
counts, packets = Counter(), Counter()
for path, r in zip(paths,run(paths)):
    b = path.read_bytes()
    typ, code = codes[path.suffix]
    assert r['id']==digest(b) and len(b)==r['size'] and r['name']==path.name
    assert b[5:13]==b'SnapGene' and r['versions']==list(struct.unpack_from('>HHH',b,13)) and r['versions'][0]==typ
    counts[r['kind']]+=1
    pos = 0
    contents = {}
    for packet in r['packets']:
        k,n = struct.unpack_from('>BI',b,pos)
        assert (packet['code'],packet['size'],packet['offset'])==(k,n,pos)
        contents[k] = b[pos+5:pos+5+n]
        packets[k]+=1
        pos += 5+n
    assert len(b)==pos
    if code is None:
        assert not r['features']
        if typ in (3,4):
            def chunks(data):
                pos=4
                while pos<len(data):
                    key,n=struct.unpack_from('>BI',data,pos)
                    yield key,data[pos+5:pos+5+n]
                    pos+=5+n
                assert pos==len(data)
            stored=[(int.from_bytes(v[:4],'big'),letters[1:].decode()) for k,v in chunks(contents[25]) if k==16
                    for code,letters in chunks(v) if code in (0,21)]
            assert stored==[(x['key'],x['letters']) for x in r['rows']]
            counts['saved rows']+=len(stored)
            counts['stored differences']+=sum(x.get('same')==False for x in r['rows'])
        if typ==8:
            assert r['metadata'] and r['lanes'] and not r['warnings']
            counts['embedded records']+=len(r['metadata'])
        continue
    assert all(w.startswith('RNA letters') for w in r['warnings'])
    seq = contents[code][1:]
    assert r['note']==digest(seq) and r['flags']==contents[code][0]
    counts['sequence bytes']+=len(seq)
    if typ==1 and SeqIO:
        other = SeqIO.read(io.BytesIO(b), 'snapgene')
        assert str(other.seq).encode()==seq
        assert (other.annotations['topology']=='circular')==r['circular']
        counts['Biopython DNA comparisons']+=1
    if r['circular']: counts['circular']+=1
    xml = ET.fromstring(contents.get(10,b'<Features/>'))
    assert len(xml.findall('Feature'))==len(r['features'])
    for raw, item in zip(xml.findall('Feature'),r['features']):
        counts['features']+=1
        assert (raw.get('name') or 'Untitled')==item['name'] and raw.get('type')==item['kind']
        assert int(raw.get('directionality','0'))==item['direction'] and (raw.get('visible')=='0')==item['hidden']
        segs = raw.findall('Segment')
        assert len(segs)==len(item['segments'])
        for s,seg in zip(segs,item['segments']):
            counts['segments']+=1
            assert [seg['start'],seg['end']]==list(map(int,s.get('range').split('-')))
            assert seg['color']==s.get('color') and seg['kind']==s.get('type')
            if seg['start']>seg['end']: counts['wraps']+=1
        fields = [[q.get('name'), next(v.attrib[a] for a in ['text','int','predef'] if a in v.attrib)]
                  for q in raw.findall('Q') for v in q.findall('V') if any(a in v.attrib for a in ['text','int','predef'])]
        assert fields==item['fields']
        counts['qualifier values']+=len(fields)
print('SnapGene',manifest['CFBundleShortVersionString'],'•',len(manifest['CFBundleDocumentTypes']),'document declarations')
print('Executable SHA-256',digest((app/'MacOS/SnapGene').read_bytes()))
print('Validated',len(paths),'containers and',sum(packets.values()),'packets')
print('Reader comparisons',dict(counts))
print('Biopython',bio_version if SeqIO else 'not installed; optional cross-check skipped')
def packet(k,v): return struct.pack('>BI',k,len(v))+v
header=packet(9,b'SnapGene'+struct.pack('>HHH',1,15,20))
payload=packet(0,b'\x03NNNN')
valid=header+payload
with TemporaryDirectory() as tmp:
    p=Path(tmp)/'fixture.dna'
    invalid=[b'',b'random',header,valid+b'\x01',valid+packet(0,b''),valid+header,header+packet(0,b'\x00N\x00N'),
             valid+b'\x05\xff\xff\xff\xff',b'>empty\n',b'>one\nNN\n>two\n']
    invalid.extend(valid[:i] for i in range(1,len(valid)))
    for data in invalid:
        p.write_bytes(data)
        result=subprocess.run([check,p],capture_output=True)
        assert result.returncode==1, (data,result.returncode)
    omitted=[b'<Features><Feature><Segment range="1-8"/></Feature></Features>', b'<Features>',
             b'<!DOCTYPE Features [<!ENTITY x "test">]><Features/>', b'<Notes/>']
    for data in omitted:
        p.write_bytes(valid+packet(10,data))
        r=next(run([p]))
        assert len(r['warnings'])==1 and not r['features']
    p.write_bytes(header+packet(10,b'<Features><Feature name="Test"><Segment range="4-2"/></Feature></Features>')+packet(200,b'')+payload)
    r=next(run([p]))
    assert len(r['features'])==1 and not r['warnings'] and r['circular']
    p.write_bytes(b'>test\r\nNN\r\nnN\r\n')
    assert next(run([p]))['note']==digest(b'NNnN')
    print('Additional checks passed',len(invalid),'rejections,',len(omitted),'XML warnings, reordered packets, wraparound, unknown tag and FASTA')
