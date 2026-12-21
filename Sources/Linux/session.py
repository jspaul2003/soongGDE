"""Local file and state handling for the Linux desktop host."""
import base64
import json
import os
from pathlib import Path
import re
import stat
import subprocess
from tempfile import NamedTemporaryFile


ANNOTATION_LIMIT = 4 * 1024 * 1024
DIGEST = re.compile("[0-9a-f]{64}")


def version_one(data):
    def invalid_number(_value):
        raise ValueError("Invalid JSON number.")

    try:
        obj = json.loads(data, parse_constant=invalid_number)
    except (ValueError, RecursionError) as error:
        raise ValueError("Invalid annotation JSON.") from error
    if not isinstance(obj, dict) or type(obj.get("version")) is not int or obj["version"] != 1:
        raise ValueError("Invalid annotation format or version.")
    return obj


def atomic_write(path, data):
    """Use a private sibling and replace the entry only after a successful write."""
    with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(data)
            temp.close()
            os.replace(temp.name, path)
        finally:
            Path(temp.name).unlink(missing_ok=True)


def settings(data):
    if not isinstance(data, dict):
        raise ValueError("Invalid display settings.")
    choices = {
        "appearance": ("system", "light", "dark"),
        "palette": ("arc", "source"),
        "letters": (14, 12, 16, 18),
        "group": (10, 5, 20),
        "showHidden": (True, False),
    }
    return {key: data[key] if type(data.get(key)) is type(values[0]) and data[key] in values
            else values[0] for key, values in choices.items()}


def export_data(message):
    ext = message.get("ext")
    content = message.get("content")
    if ext not in ("svg", "tsv", "txt", "json", "png", "ris", "gff3", "gde", "fa", "gb") or not isinstance(content, str):
        raise ValueError("Unsupported export format.")
    name = str(message.get("name") or "soongGDE").replace("/", "-").replace("\0", "")
    name = name.encode()[:220].decode(errors="ignore") + "." + ext
    if ext == "png":
        data = base64.b64decode(content, validate=True)
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid map image.")
    else:
        data = content.encode()
    if ext in ("fa", "gb"):
        if len(data) > 32 * 1024 * 1024:
            raise ValueError("Sequence exports are limited to 32 MiB.")
        if ext == "fa" and not content.startswith(">"):
            raise ValueError("Expected a FASTA sequence export.")
        if ext == "gb" and (not content.startswith("LOCUS ") or not content.rstrip().endswith("//")):
            raise ValueError("Expected a GenBank sequence export.")
    if ext == "gff3":
        lines = content.splitlines()
        if not lines or lines[0] != "##gff-version 3" or any(
                line and not line.startswith("##sequence-region ") and
                (line.startswith("#") or line.count("\t") != 8) for line in lines[1:]):
            raise ValueError("Expected an annotations-only GFF3 file.")
    if ext == "gde":
        if len(data) > 32 * 1024 * 1024:
            raise ValueError("Snapshots are limited to 32 MiB.")
        obj = version_one(data)
        key = obj.get("source")
        if obj.get("format") != "soongGDE annotations" or not isinstance(key, str) or (
                key not in ("sample", "session") and not DIGEST.fullmatch(key)):
            raise ValueError("Invalid soongGDE snapshot.")
    return name, data


class Session:
    def __init__(self, reader, directory):
        self.reader = reader
        self.directory = directory
        self.preferences = directory / "Display.json"
        self.active = {}
        self.paths = {}
        self.sources = set()
        self.dirty = set()
        self.annotation_dirty = set()
        self.annotation_errors = set()

    def documents(self, action, **fields):
        request = {"action": action, "directory": str(self.directory), **fields}
        try:
            result = subprocess.run([self.reader], input=json.dumps(request).encode(),
                                    capture_output=True, timeout=60)
        except subprocess.TimeoutExpired as error:
            raise ValueError("The file reader timed out.") from error
        if result.returncode:
            detail = result.stderr.decode(errors="replace").strip()
            raise ValueError(detail[:500] if result.returncode == 1 and detail else "File reader failed.")
        return json.loads(result.stdout)

    def read(self, path, expected=None):
        record = self.documents("read", path=str(path), hash=expected)
        note = self.directory / "Notes" / (record["id"] + ".txt")
        try:
            if note.exists():
                if not note.is_file():
                    raise ValueError("The saved personal note is not a regular file.")
                with note.open("rb") as stream:
                    data = stream.read(400001)
                if len(data) > 400000:
                    raise ValueError("The saved personal note exceeds the 400,000-byte limit.")
                record["note"] = data.decode("utf-8")
        except (OSError, ValueError):
            warning = (
                "The saved personal note could not be loaded (unreadable, invalid UTF-8, or over 400,000 bytes). "
                "Its file was left unchanged.")
            record.setdefault("warnings", []).append(warning)
            for member in record.get("members", []):
                member.setdefault("warnings", []).append(warning)
        try:
            edits = self.annotation_path(record["id"])
            with open(edits, "rb", opener=lambda file, flags: os.open(file, flags | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
                if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                    raise ValueError("Expected a regular annotation file.")
                content = stream.read(ANNOTATION_LIMIT + 1)
                if len(content) > ANNOTATION_LIMIT:
                    raise ValueError("Annotation file too large.")
                record["annotationEdits"] = content.decode("utf-8")
        except FileNotFoundError:
            pass
        except (ValueError, OSError):
            # Keep the source usable without replacing an unreadable sidecar.
            record["annotationEditsError"] = True
        return record

    def annotation_path(self, key):
        if not isinstance(key, str) or not DIGEST.fullmatch(key):
            raise ValueError("Invalid document identifier.")
        directory = self.directory / "Annotations"
        if directory.is_symlink():
            raise ValueError("The annotation folder is a symbolic link.")
        return directory / (key + ".json")

    def opened(self, path, record):
        key = record["id"]
        members = record["members"] or [record]
        length = sum(len(entry["sequence"]) for entry in members)
        length += sum(len(row["letters"]) for row in record["rows"])
        length += len(record.get("trace", {}).get("samples", "").rstrip("=")) * 3 // 4
        if key not in self.active and (len(self.active) >= 50 or sum(self.active.values()) + length > 24000000):
            raise ValueError("Close some documents before opening more files.")
        self.sources.add(path.resolve())
        self.paths.setdefault(key, str(path.absolute()))
        if record.get("annotationEditsError"):
            self.annotation_errors.add(key)
        else:
            self.annotation_errors.discard(key)
        self.active[key] = length

    def close(self, key):
        if key in self.annotation_dirty:
            raise ValueError("Save or discard your annotation changes before closing this document.")
        if key in self.dirty:
            raise ValueError("Save your note before closing this document.")
        self.annotation_errors.discard(key)
        self.paths.pop(key, None)
        self.active.pop(key, None)

    def annotations_changed(self, key, dirty):
        if isinstance(key, str) and key in self.active and type(dirty) is bool:
            if dirty:
                self.annotation_dirty.add(key)
            else:
                self.annotation_dirty.discard(key)

    def save_annotations(self, key, text):
        if not isinstance(key, str) or key not in self.active:
            raise ValueError("Open this document before saving annotations.")
        self.annotation_dirty.add(key)
        path = self.annotation_path(key)
        if key in self.annotation_errors or path.is_symlink() or path.resolve() in self.sources:
            raise ValueError("Cannot safely replace this annotation file.")
        if not isinstance(text, str):
            raise ValueError("Expected annotation text.")
        content = text.encode()
        if len(content) > ANNOTATION_LIMIT:
            raise ValueError("Annotation edits must be UTF-8 text up to 4 MiB.")
        data = version_one(text)
        if set(data) != {"version", "source", "pages"} or data["source"] != key or not isinstance(data["pages"], list):
            raise ValueError("Annotations do not match this document.")
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        atomic_write(path, content)
        self.annotation_dirty.discard(key)

    def save_note(self, key, text):
        if key not in self.active or not isinstance(text, str) or len(text.encode()) > 400000:
            raise ValueError("Unable to save this note.")
        notes = self.directory / "Notes"
        notes.mkdir(parents=True, exist_ok=True, mode=0o700)
        atomic_write(notes / (key + ".txt"), text.encode())
        self.dirty.discard(key)

    def save_settings(self, data):
        values = settings(data)
        self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        atomic_write(self.preferences, json.dumps(values).encode())
        return values

    def load_settings(self):
        if not self.preferences.exists():
            return settings({})
        if self.preferences.stat().st_size > 4096:
            raise ValueError("Display settings are too large.")
        return settings(json.loads(self.preferences.read_text(encoding="utf-8")))

    def export(self, path, data):
        if path.resolve() in self.sources:
            raise ValueError("Choose a new name to preserve the source file.")
        atomic_write(path, data)
