"""Reader regressions for literal qualifiers, saved primers and alignment identity."""
import json
from pathlib import Path
import random
import struct
import subprocess
from tempfile import TemporaryDirectory

from Bio import SeqIO

ROOT = Path(__file__).resolve().parents[1]
READER = ROOT / "build/soongGDE-linux/documents"


def packet(kind, payload):
    return struct.pack(">BI", kind, len(payload)) + payload


def header(kind=1):
    return packet(9, b"SnapGene" + struct.pack(">HHH", kind, 15, 20))


def run(path):
    return subprocess.run([READER], input=json.dumps({"action": "read", "path": str(path)}),
                          text=True, capture_output=True, timeout=10)


def read(path):
    result = run(path)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


with TemporaryDirectory() as area:
    path = Path(area) / "quote.gb"
    body = '''LOCUS       QUOTED                    12 bp    DNA     linear   SYN 01-JAN-2000
DEFINITION  Test.
ACCESSION   QUOTED
FEATURES             Location/Qualifiers
     misc_feature    complement(join(1..3,9..12))
                     /note="ends in an escaped ""quote""
                     and another ""quote""
                     continued here"
                     /label="Final ""label"""
ORIGIN
        1 acgtacgtacgt
//
'''
    path.write_text(body)
    expected = SeqIO.read(path, "genbank").features[0]
    observed = read(path)["features"][0]
    assert observed["name"] == expected.qualifiers["label"][0]
    assert dict(observed["fields"])["note"] == expected.qualifiers["note"][0]
    assert observed["direction"] == 2
    assert [(s["start"], s["end"]) for s in observed["segments"]] == [
        (int(p.start) + 1, int(p.end)) for p in expected.location.parts]
    path.write_text(body.replace('continued here"', 'continued here'))
    assert run(path).returncode == 1, "An unclosed qualifier must fail"

    # Invalid/truncated stored text must remain inspectable but never become a
    # different, apparently usable saved primer for PCR.
    path = Path(area) / "primers.dna"
    values = ["acgtacgtacgt", " ACGT ACGT ACGT ", "ACGTACGTACGT-!", "A" * 1001]
    import xml.etree.ElementTree as ET
    root = ET.Element("Primers")
    for index, value in enumerate(values):
        ET.SubElement(root, "Primer", name=f"Primer {index}", sequence=value)
    primer_bytes = header() + packet(0, b"\0ACGTACGTACGT") + packet(5, ET.tostring(root))
    path.write_bytes(primer_bytes)
    doc = read(path)
    assert [p["sequence"] for p in doc["primers"]] == ["ACGTACGTACGT", "ACGTACGTACGT", "", ""]
    assert [p.get("archivedText", p["sequence"]) for p in doc["primers"]] == values
    assert any("unavailable for calculations" in warning for warning in doc["warnings"])
    assert path.read_bytes() == primer_bytes

    # A single annotation or primer cannot expand into an unbounded number of
    # drawing segments even while remaining under the XML element budget.
    for kind, opening, closing, field in [
        (10, b'<Features><Feature name="many">', b'</Feature></Features>', "features"),
        (5, b'<Primers><Primer name="many" sequence="ACGTACGTACGT">', b'</Primer></Primers>', "primers"),
    ]:
        segments = b'<Segment range="1-2"/>' * 2049
        path.write_bytes(header() + packet(0, b"\0ACGTACGTACGT") + packet(kind, opening + segments + closing))
        limited = read(path)
        assert limited[field] == [] and any("Too many segments" in warning for warning in limited["warnings"])

    # Both supported gap characters must be ignored when comparing an archived
    # display row to its underlying source sequence.
    def nested_row(sequence):
        return packet(16, struct.pack(">I", 7) + packet(0, b"\0" + sequence))
    alignment = header(3) + nested_row(b"ACGT") + packet(25, struct.pack(">I", 1) + nested_row(b"A.C-GT"))
    path = Path(area) / "gapped.dnaln"
    path.write_bytes(alignment)
    doc = read(path)
    assert doc["rows"][0]["same"] is True and not doc["warnings"]

    # Deterministic malformed container mutations must never trap the process.
    rng = random.Random(518)
    for index in range(80):
        mutant = bytearray(primer_bytes if index % 2 else alignment)
        if index % 3 == 0:
            mutant = mutant[:rng.randrange(len(mutant))]
        else:
            for _ in range(1 + index % 4):
                mutant[rng.randrange(len(mutant))] = rng.randrange(256)
        path.write_bytes(mutant)
        result = run(path)
        assert result.returncode in (0, 1), (index, result.returncode, result.stderr)
        if result.returncode == 0:
            json.loads(result.stdout)

print("Reader qualifier, reverse-join, saved-primer, gap and 80 malformed-container checks passed")
