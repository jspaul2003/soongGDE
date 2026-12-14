"""Exercise the Linux host's file-handling boundary with generated fixtures."""
from hashlib import sha256
import json
import lzma
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "build/soongGDE-linux"
sys.path.insert(0, str(APP))
from session import Session, export_data


def block(tag, value):
    return struct.pack(">BI", tag, len(value)) + value


def header(family):
    return block(9, b"SnapGene" + struct.pack(">HHH", family, 15, 20))


def run(folder):
    rejects = TestCase().assertRaises
    directory = folder / "state"
    native = Session(APP / "documents", directory)
    source = folder / "Example.dna"
    batch = folder / "Example.fa"
    batch.write_text(">First\nN N\tn\n; comment\n\n>Second\nNN\n")
    imported = native.read(batch)
    assert imported["sequence"] == "" and imported["features"] == []
    assert [m["sequence"] for m in imported["members"]] == ["NNn", "NN"]
    native.opened(batch, imported)
    assert native.active[imported["id"]] == 5
    native.close(imported["id"])
    history = b'<HistoryTree><Node ID="1" name="Draft"><Node ID="2" name="Final"/></Node></HistoryTree>'
    features = b'<Features><Feature name="Label" type="region"><Segment range="4-2"/></Feature></Features>'
    doc = header(1) + block(0, b"\x03NNNN") + block(10, features)
    for xml in (history, lzma.compress(history)):
        source.write_bytes(doc + block(7, xml))
        data = native.read(source)
        key = data["id"]
        assert key == sha256(source.read_bytes()).hexdigest()
        assert data["circular"] and data["features"][0]["segments"][0]["start"] == 4
        assert data["history"] == [{"key": "1", "title": "Draft"}, {"key": "2", "title": "Final", "parent": 0}]
        assert not data["warnings"]

    native.opened(source, data)
    native.dirty.add(key)
    with rejects(ValueError):
        native.close(key)
    for invalid in ("not an open document", "../Notes/unknown"):
        with rejects(ValueError):
            native.save_note(invalid, "Test")
    with rejects(ValueError):
        native.save_note(key, "x"*400001)
    native.save_note(key, "A temporary note")

    # File-level note warnings must survive the viewer restoring each member.
    batch_note = directory / "Notes" / (imported["id"] + ".txt")
    batch_note.write_bytes(b"\xff")
    recovered_batch = native.read(batch)
    assert all(any("personal note could not be loaded" in w for w in m["warnings"])
               for m in recovered_batch["members"])
    assert batch_note.read_bytes() == b"\xff"
    notes = directory / "Notes" / (key + ".txt")
    assert notes.stat().st_mode & 0o077 == 0
    assert native.read(source)["note"] == "A temporary note"
    assert not native.dirty
    for content in (b"\xff\xfe", b"x" * 400001):
        notes.write_bytes(content)
        recovered = native.read(source)
        assert recovered["id"] == key and recovered["sequence"] == "NNNN"
        assert any("personal note could not be loaded" in warning for warning in recovered["warnings"])
        assert notes.read_bytes() == content
    native.save_note(key, "A temporary note")

    native.save_settings({"appearance": "dark", "letters": 16, "group": 300, "showHidden": False})
    expected = {"appearance": "dark", "letters": 16, "palette": "arc", "group": 10, "showHidden": False}
    assert Session(APP / "documents", directory).load_settings() == expected
    native.save_settings({"appearance": 42, "showHidden": 0})
    assert native.load_settings()["appearance"] == "system" and native.load_settings()["showHidden"]

    snapshot = source.read_bytes()
    link = folder / "link"
    link.symlink_to(source)
    for target in (source, link):
        with rejects(ValueError):
            native.export(target, b"changed")
    assert source.read_bytes() == snapshot
    name, content = export_data({"name": "A/B", "ext": "json", "content": '{"sum": 4}'})
    native.export(folder / name, content)
    assert name == "A-B.json" and json.loads((folder / name).read_text()) == {"sum": 4}
    for request in [{"ext": "png", "content": "AAAA"}, {"ext": "bad", "content": "invalid"}]:
        with rejects(ValueError):
            export_data(request)

    groups = native.documents("add", name="Archive", keys=[key], paths=native.paths)
    assert groups[0]["count"] == 1
    items = native.documents("files", id=groups[0]["id"])
    assert items == [{"hash": key, "path": str(source)}]
    native.close(key)
    source.write_bytes(doc)
    with rejects(ValueError):
        native.read(source, key)
    assert native.documents("remove", id=groups[0]["id"]) == []
    assert source.read_bytes() == doc and notes.exists()

    source.write_bytes(header(8) + block(33, b'<GelSummary><InputFile segId="2" name="Label"/>'
        b'<Lanes><LadderLane number="1"/><TemplateLane number="2" segId="2"/></Lanes></GelSummary>'))
    lanes = native.read(source)["lanes"]
    assert lanes[0]["role"] == "Reference" and lanes[1]["label"] == "Label"

    source.write_bytes(b".scf")
    with rejects(ValueError):
        native.read(source)
    native.active = {"open": 23999997}
    with rejects(ValueError):
        native.opened(source, data)
    # The combined limit counts decoded samples, excluding Base64 padding.
    native.active = {"open": 23999992}
    native.opened(source, {**data, "trace": {"samples": "AAAAAA=="}})
    assert sum(native.active.values()) == 24000000


with TemporaryDirectory() as temp:
    run(Path(temp))
print("Linux file, note, archive, collection, settings and export checks passed")
