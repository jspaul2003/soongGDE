"""Offline file interoperability checks with artificial placeholder records."""
from pathlib import Path
import sys, json, subprocess, tempfile, hashlib, warnings
from Bio import SeqIO, AlignIO
from Bio.Seq import Seq
from Bio.SeqRecord import SeqRecord
from Bio.SeqFeature import SeqFeature, FeatureLocation, CompoundLocation
root=Path(__file__).resolve().parents[1]
def invoke(path):
    return subprocess.run([root/'build/check',path],capture_output=True)
def read(path):
    r=invoke(path)
    assert r.returncode==0,(path.suffix,r.stderr)
    return json.loads(r.stdout)
def letters(d):return d['note']
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def main(tmp):
    docs=[]
    rec=SeqRecord(Seq('N'*97),id='TEST001.1',name='TEST001',description='Fictional marker reference')
    rec.annotations.update(molecule_type='DNA',topology='circular',data_file_division='SYN')
    rec.features=[SeqFeature(FeatureLocation(0,12,strand=1),type='misc_feature',qualifiers={'label':['Index A'],'note':['Placeholder notes '*11]}),
      SeqFeature(FeatureLocation(22,35,strand=-1),type='misc_feature',qualifiers={'label':['Index B']}),
      SeqFeature(CompoundLocation([FeatureLocation(45,52,strand=1),FeatureLocation(58,73,strand=1)]),type='misc_feature',qualifiers={'label':['Split marker']})]
    rec2=SeqRecord(Seq('N'*17),id='TEST002.1',name='TEST002',description='Short example')
    rec2.annotations['molecule_type']='DNA'
    for ext,fmt in [('gb','genbank'),('embl','embl')]:
        p=tmp/('placeholder.'+ext)
        SeqIO.write([rec,rec2],p,fmt);docs.append(p)
        original=list(SeqIO.parse(p,fmt))
        actual=read(p)
        assert len(actual['members'])==2 and actual['circular'] and not actual['warnings'],actual['warnings']
        for r,v in zip(original,actual['members']):
            assert str(r.seq).lower()==v['sequence'].lower()
            assert len(r.features)==len(v['features'])
            for f,item in zip(r.features,v['features']):
                assert f.qualifiers['label'][0]==item['name']
                assert [(int(a.start)+1,int(a.end)) for a in f.location.parts]==[(s['start'],s['end']) for s in item['segments']]
                assert (2 if f.location.strand==-1 else 1)==item['direction']
    p=tmp/'Location.gbk'
    source=docs[0].read_text().split('//')[0]+'//\n'
    p.write_text(source.replace('1..12','<1..12',1));docs.append(p)
    result=read(p);assert result['warnings'] and result['features'][0]['segments']==[] and result['features'][0]['fields'][0][1]=='<1..12'
    p=tmp/'Archive.gp'
    aa=SeqRecord(Seq('X'*112),id='TEST003',description='placeholder');aa.annotations['molecule_type']='protein'
    SeqIO.write(aa,p,'genbank');docs.append(p)
    assert read(p)['kind']=='GenPept' and read(p)['units']=='aa'
    for ext,fmt in [('fa','fasta'),('fastq','fastq')]:
        p=tmp/('records.'+ext)
        for r in [rec,rec2]:r.letter_annotations['phred_quality']=[0]*len(r)
        SeqIO.write([rec,rec2],p,fmt);docs.append(p)
        data=read(p)
        assert [str(r.seq) for r in SeqIO.parse(p,fmt)]==[r['sequence'] for r in data['members']]
    p=tmp/'newlines.fa'
    p.write_bytes(b'\xef\xbb\xbf>Empty title test\r\nNnN\r\n>Second\r\nNn\r\n')
    assert [d['sequence'] for d in read(p)['members']]==['NnN','Nn'];docs.append(p)
    p=tmp/'wrapped.fq';p.write_text('@first\nNN\nnn\n+\n!!\n!!\n@second\nN\n+\n!\n')
    assert [d['sequence'] for d in read(p)['members']]==['NNnn','N'];docs.append(p)
    p=tmp/'snapshot.gde'
    segment=dict(kind='standard',color='#188f82',label='Colored',custom=True,start=4,end=2)
    feature=dict(name='Saved <marker>',kind='marker',direction=1,hidden=False,comment='Stored note',
                 segments=[segment],fields=[['label','Archived value']])
    copy=dict(format='soongGDE annotations',version=1,source=digest('original'),title='Fictional record',
              units='bp',circular=True,description='Plain text',sequence='NnNN',structure='(..)',features=[feature])
    p.write_text(json.dumps({**copy,'id':'untrusted','name':'unknown','history':[{}],'note':'private'}))
    actual=read(p);docs.append(p)
    assert actual['name']==p.name and actual['id']==digest(p.read_text()) and actual['history']==[]
    assert actual['kind']=='GDE' and actual['structure']=='(..)' and actual['recordTitle']==copy['title']
    assert actual['recordDescription']=='Plain text' and actual['features']==[feature] and letters(actual)==digest('NnNN')
    session=tmp/'session.gde'
    session.write_text(json.dumps({**copy,'source':'session'}))
    assert read(session)['features']==[feature]
    for invalid in [dict(version=2),dict(source='../other'),dict(sequence='<br>'),dict(structure=')..('),
                    dict(structure='(.)'),dict(circular=False),dict(units='bad'),dict(features=[{**feature,'fields':[['key']]}]),
                    dict(features=[{**feature,'segments':[{**segment,'start':5}]}])]:
        broken=tmp/'Invalid.gde'
        broken.write_text(json.dumps({**copy,**invalid}))
        assert invoke(broken).returncode==1,invalid
    for ext,fmt,v in [('aln','clustal','CLUSTAL W (1.83) multiple sequence alignment\n\nOne    NNN--\nTwo    N-NNN\n\nOne    NN\nTwo    NN\n'),('sto','stockholm','# STOCKHOLM 1.0\nOne NNN--\nTwo N-NNN\n\nOne NN\nTwo NN\n//\n')]:
        p=tmp/('stored.'+ext);p.write_text(v);docs.append(p)
        rows=read(p)['rows'];expected=AlignIO.read(p,fmt)
        assert [(r.id,str(r.seq)) for r in expected]==[(r['title'],r['letters']) for r in rows]
    failures=['@missing\nNN\n+\n!', '@m\nNN\n+n\n!!','>single\n', '>a\nNN\n>b',source.replace('97 bp','98 bp'),source[:-3],'CLUSTAL W\n\nOne  NN\nTwo  N','# STOCKHOLM 1.0\nOne N\n','>a\nN$','>a\nN\n'*1001]
    for i,text in enumerate(failures):
        p=tmp/'bad';p.write_text(text)
        assert invoke(p).returncode==1,('expected rejection',i)
    print('Checked',len(docs),'text fixtures including nested locations, preserved uncertain coordinates, multiple records and stored alignment columns. Rejected',len(failures),'malformed or out-of-scope documents.')
    if len(sys.argv)>1:
        ui=subprocess.run([Path(sys.argv[1])/'Contents/MacOS/soongGDE','--test-ui',root/'Tests',*docs],capture_output=True,text=True)
        assert ui.returncode==0,ui.stderr
        print('Interface checks passed for all',len(docs),'text fixtures.')
with tempfile.TemporaryDirectory() as t:
    main(Path(t))
