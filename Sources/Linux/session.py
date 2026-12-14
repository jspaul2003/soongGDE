"""Local file and state handling for the Linux desktop host."""
import base64
import json
import os
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile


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
    if ext not in ("svg", "tsv", "txt", "json", "png", "ris") or not isinstance(content, str):
        raise ValueError("Unsupported export format.")
    name = str(message.get("name") or "soongGDE").replace("/", "-").replace("\0", "")
    name = name.encode()[:220].decode(errors="ignore") + "." + ext
    if ext == "png":
        data = base64.b64decode(content, validate=True)
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid map image.")
    else:
        data = content.encode()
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
        return record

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
        self.active[key] = length

    def close(self, key):
        if key in self.dirty:
            raise ValueError("Save your note before closing this document.")
        self.paths.pop(key, None)
        self.active.pop(key, None)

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
