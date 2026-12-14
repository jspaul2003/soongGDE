"""Cross-check descriptive statistics against independent calculations."""
from collections import Counter
from itertools import product
import json
from pathlib import Path
import subprocess

from Bio.Seq import Seq

root = Path(__file__).resolve().parents[1]
script = """
const stats = require('./Web/statistics.js');
const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const output = input.map(letters => {
  const composition = stats.composition(letters, 'nucleotide');
  const frames = [0,1,2].map(offset=>{
    const f = stats.triplets(letters, offset);
    return {...f, symbols:Array.from({length:f.length},(_,i)=>f.symbol(i)).join('')};
  });
  return {composition,frames};
});
console.log(JSON.stringify(output));
"""
alphabet = "".join(map("".join, product("ACGT", repeat=3)))
inputs = [alphabet, alphabet.replace("T", "U"), "N-.?N", "N", "NN", "NNNNNN", "N"*362, "TUN..."]
results = json.loads(subprocess.check_output(["node", "-e", script], input=json.dumps(inputs),
                                             text=True, cwd=root))
assert len(inputs) == len(results)
for letters, result in zip(inputs, results):
    composition = result["composition"]
    assert {r['letter']: r['count'] for r in composition["rows"]} == Counter(letters)
    valid = sum(letters.count(c) for c in "ACGTU")
    gc = (letters.count("G") + letters.count("C")) / valid if valid else None
    assert composition["gc"] == gc
    assert composition["gaps"] == letters.count(".") + letters.count("-")
    for frame, values in enumerate(result["frames"]):
        expected = []
        counts = Counter()
        for i in range(frame, len(letters)-2, 3):
            triplet = letters[i:i+3]
            if set(triplet) <= set("ACGTU"):
                expected.append(str(Seq(triplet).translate(table=1)))
                counts[triplet.replace("U", "T")] += 1
            else:
                expected.append("X")
        assert values["symbols"] == "".join(expected)
        assert values["stops"] == expected.count("*")
        assert values["unknown"] == expected.count("X")
        assert values["tail"] == len(letters[frame:]) % 3
        assert len(values["usage"]) == 64
        for row in values["usage"]:
            assert row["count"] == counts[row["triplet"].replace("U", "T")]
            assert row["label"] == str(Seq(row["triplet"]).translate(table=1))
print("Composition, translation and counts checked against Biopython")
