"""Compare all built-in restriction cut coordinates with Biopython's enzyme database."""
import json
from pathlib import Path
import random
import subprocess

from Bio import Restriction
from Bio.Seq import Seq

ROOT = Path(__file__).resolve().parents[1]
rng = random.Random(24)
enzymes = json.loads(subprocess.check_output(
    ["node", "-e", "console.log(JSON.stringify(require('./Web/lab.js').enzymes))"], cwd=ROOT))
fixtures = []
for name, enzyme in enzymes.items():
    for circular in (False, True):
        for reverse in (False, True):
            for offset in (0, 3, 20, 43, 60):
                letters = "".join(rng.choice("ACGT") for _ in range(64))
                motif = str(Seq(enzyme["site"]).reverse_complement()) if reverse else enzyme["site"]
                if offset + len(motif) > len(letters):
                    if not circular:
                        continue
                    letters = list(letters)
                    for j, base in enumerate(motif):
                        letters[(offset + j) % len(letters)] = base
                    letters = "".join(letters)
                else:
                    letters = letters[:offset] + motif + letters[offset + len(motif):]
                fixtures.append({"name": name, "letters": letters, "circular": circular})

script = """
const Lab=require('./Web/lab.js');
let input='';process.stdin.on('data',chunk=>input+=chunk);
process.stdin.on('end',()=>console.log(JSON.stringify(JSON.parse(input).map(fixture=>
  Lab.sites(fixture.letters,fixture.circular,false)
    .filter(site=>site.enzyme===fixture.name).map(site=>site.cuts[0]+1).sort((a,b)=>a-b)))));
"""
observed = json.loads(subprocess.check_output(
    ["node", "-e", script], input=json.dumps(fixtures).encode(), cwd=ROOT))
for fixture, actual in zip(fixtures, observed):
    expected = sorted(getattr(Restriction, fixture["name"]).search(
        Seq(fixture["letters"]), linear=not fixture["circular"]))
    assert actual == expected, (fixture, actual, expected)
print(f"{len(fixtures)} restriction cut maps agree with Biopython")
