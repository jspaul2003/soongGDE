"""Static package report for macOS bundles. Only read file headers and load commands."""
from collections import Counter, defaultdict
import mmap,struct
from pathlib import Path

def vstr(n):
    return f'{n>>16}.{(n>>8)&255}.{n&255}'
def read_executable(path):
    with path.open('rb') as src, mmap.mmap(src.fileno(),0,access=mmap.ACCESS_READ) as b:
        if b[:4]==bytes.fromhex('cafebabe'):
            total=struct.unpack_from('>I',b,4)[0]
            assert 0<total<64
            slices=[struct.unpack_from('>II',b,16+j*20) for j in range(total)]
        else:
            slices=[(0,len(b))]
        found={}
        for start,length in slices:
            assert start+length<=len(b)
            magic,cpu,sub,kind,ncmds,sizeofcmds=struct.unpack_from('<6I',b,start)
            assert magic==0xfeedfacf and 32+sizeofcmds<=length
            cpu={0x100000c:'arm64',0x1000007:'x86_64'}[cpu]
            kind={2:'Application or helper',6:'Library',8:'Plugin'}.get(kind,'Other')
            pos=start+32
            libs=[]; minimum=sdk=''; own=''
            for _ in range(ncmds):
                cmd,size=struct.unpack_from('<II',b,pos)
                assert size>=8 and pos+size<=start+32+sizeofcmds
                if cmd in (12,13,0x80000018,0x8000001f,0x80000023):
                    i=pos+struct.unpack_from('<I',b,pos+8)[0]
                    assert pos<=i<pos+size
                    p=b[i:pos+size].split(b'\0',1)[0].decode()
                    if cmd==13:own=p
                    else:libs.append((p,{12:'direct',0x80000018:'weak',0x8000001f:'reexport',0x80000023:'deferred'}[cmd]))
                if cmd in (0x24,0x32):
                    m,s=struct.unpack_from('<II',b,pos+(12 if cmd==0x32 else 8))
                    minimum=vstr(m);sdk=vstr(s)
                pos+=size
            assert pos==start+32+sizeofcmds
            found[cpu]=dict(size=length,kind=kind,deps=libs,own=own,minimum=minimum,sdk=sdk)
        return found
def report(base,binaries):
    modules={p:read_executable(base/p) for p,size in binaries}
    by_name=defaultdict(list)
    for p,m in modules.items():
        for arch,s in m.items():by_name[arch,Path(p).name].append(p)
    links=[];groups=[];uses=defaultdict(set)
    for p,m in modules.items():
        group=defaultdict(list)
        for arch,s in m.items():
            for lib,link in s['deps']:
                bi=Path(lib).name
                found=by_name[arch,bi]
                origin='System' if lib.startswith(('/System/','/usr/lib/')) else 'One matching filename' if len(found)==1 else 'Multiple filename matches' if found else 'External or unresolved'
                group[lib,link,origin].append(arch)
                uses[lib].add(p)
            groups.append([p,arch,s['kind'],s['minimum'],s['sdk'],s['size'],len(s['deps'])])
        links.extend([[p,k[0],k[1],', '.join(sorted(arch)),k[2]] for k,arch in group.items()])
    use=[[name,len(paths),', '.join(sorted(Path(p).name for p in paths))] for name,paths in sorted(uses.items(),key=lambda kv:(-len(kv[1]),kv[0]))]
    return dict(modules=groups,edges=links,uses=use)
def ancestry(classes):
    rows=[]
    for name in sorted(classes):
        hierarchy=[name]
        while classes[hierarchy[0]][0]:
            parent=classes[hierarchy[0]][0]
            assert parent in classes and parent not in hierarchy
            hierarchy.insert(0,parent)
        rows.append([name,hierarchy[0],len(hierarchy)-1,' → '.join(hierarchy),classes[name][1]])
    return rows
