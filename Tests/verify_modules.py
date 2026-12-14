"""Use Apple's otool as a second decoder for each Mach-O load table."""
from pathlib import Path
import collections, json, os, subprocess, re
root=Path(__file__).resolve().parents[1]
base=Path('/Applications/SnapGene.app/Contents')
if Path('/Library/Developer/CommandLineTools').exists():
    os.environ['DEVELOPER_DIR']='/Library/Developer/CommandLineTools'
d=json.loads((root/'Report/Analysis.json').read_text())
t=d['tables']
exe=subprocess.check_output(['xcrun','-f','otool'],text=True).strip()
names=collections.defaultdict(list)
for p,dep,link,arches,origin in t['edges']:
    for cpu in arches.split(', '):names[p,cpu].append(dep)
checked=0
for path,cpu,kind,minimum,sdk,size,n in t['modules']:
    op=subprocess.check_output([exe,'-arch',cpu,'-l',str(base/path)],text=True)
    deps=re.findall(r'cmd LC_(?:LOAD_DYLIB|LOAD_WEAK_DYLIB|REEXPORT_DYLIB|LOAD_UPWARD_DYLIB)\s+cmdsize \d+\s+name (.*?) \(offset \d+\)',op)
    assert sorted(names[path,cpu])==sorted(deps) and n==len(deps),(path,cpu,len(deps),n)
    checked+=n
assert set(p for p,sz in t['binaries'])==set(p[0] for p in t['modules'])
assert d['architectures']['arm64']['classes']==d['architectures']['x86_64']['classes']
assert d['architectures']['arm64']['ui']==d['architectures']['x86_64']['ui']
for name,first,depth,label,methods in t['ancestry']:
    full=label.split(' → ')
    assert full[0]==first and full[-1]==name and depth==len(full)-1
    for parent,child in zip(full,full[1:]):
        assert d['architectures']['x86_64']['classes'][child][0]==parent
print('Mach-O tables verified against otool for',len(t['binaries']),'binaries,',len(t['modules']),'slices and',checked,'library loads.')
print(len(t['ancestry']),'Qt class paths and',len(t['methods']),'selected UI method records agree on both architectures.')
