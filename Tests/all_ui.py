"""Check every bundled example through the compiled app and WebKit, in batches."""
from pathlib import Path
import sys,subprocess
root=Path(__file__).resolve().parents[1]
app=Path(sys.argv[1] if len(sys.argv)>1 else root/'build/soongGDE.app')
files=sorted(p for p in Path('/Applications/SnapGene.app/Contents/Resources').rglob('*') if p.suffix in ('.dna','.rna','.prot','.gel','.praln','.dnaln','.scf','.ztr'))
for i in range(0,len(files),30):
    r=subprocess.run([app/'Contents/MacOS/soongGDE','--test-ui',root/'Tests',*files[i:i+30]],capture_output=True,text=True)
    print('Batch',1+i//30,r.stdout.strip(),flush=True)
    if r.returncode:
        print(r.stderr[:2000])
        raise SystemExit(1)
print('UI passed on',len(files),'documents')
