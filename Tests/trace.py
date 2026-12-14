"""Check the native SCF and ABIF bridges with generated signals. Needs build/check."""
import base64
import json
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

checker = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / 'build/check'


def fixture(width=1, count=4, peaks=(0, 2, 3), labels=b'N?-'):
    # Deliberately place the base record before the sample block.
    assert len(labels) == len(peaks)
    bases = struct.pack(f'>{len(peaks)}I', *peaks) + bytes(len(peaks)*4) + labels + bytes(len(peaks)*3)
    signal = bytes(range(4 * count * width)) if count <= 4 else bytes(4 * count * width)
    sample_start = 128 + len(bases)
    private = b'never export'
    header = struct.pack('>4s8I4s4I', b'.scf', count, sample_start, len(peaks), 0, 0, 128, 0, 0,
                         b'3.00', width, 0, len(private), sample_start + len(signal))
    return header.ljust(128, b'\x00') + bases + signal + private


def check(data, *, bad=False):
    path.write_bytes(data)
    run = subprocess.run([checker, path], capture_output=True)
    assert run.returncode == (1 if bad else 0), run.stderr
    if not bad:
        assert b'never export' not in run.stdout
        return json.loads(run.stdout)


def abif(entries, directory_first=False):
    """Build inline and external entries with private tags interleaved."""
    directory, payload = bytearray(), bytearray()
    base = 128 + (28*len(entries) if directory_first else 0)
    for key, num, kind, data in entries:
        width = 2 if kind == 4 else 1
        if len(data) <= 4:
            address = data.ljust(4, b'\x00')
        else:
            address = struct.pack('>I', base + len(payload))
            payload.extend(data)
        directory.extend(struct.pack('>4sIHHII4sI', key, num, kind, width, len(data)//width,
                                     len(data), address, 0))
    offset = 128 if directory_first else 128 + len(payload)
    header = struct.pack('>4sH4sIHHIIII', b'ABIF', 101, b'tdir', 1, 1023, 28,
                         len(entries), len(directory)+28, offset, 0)
    return header.ljust(128, b'\0') + (directory+payload if directory_first else payload+directory)


with TemporaryDirectory() as folder:
    path = Path(folder) / 'synthetic.scf'
    for width in (1, 2):
        data = fixture(width)
        doc = check(data)
        assert not doc['warnings'] and not doc['sequence']
        assert len(doc['sections']) == 3
        assert doc['trace'] == dict(width=width, samples=base64.b64encode(bytes(range(16*width))).decode(),
                                    calls='N?-', peaks=[0, 2, 3])
        check(data[:-1], bad=True)
        check(data[:8] + struct.pack('>I', 128) + data[12:], bad=True)  # overlap
        check(data[:4] + struct.pack('>I', 0xffffffff) + data[8:], bad=True)
    check(fixture(3), bad=True)
    bare = check(fixture(labels=b'', peaks=()))
    assert not bare['warnings'] and bare['trace']['calls'] == ''
    for invalid in (fixture(peaks=(0, 1, 4)), fixture(labels=b'\x00?-'),
                    fixture(peaks=(0,)*16385, labels=b'N'*16385)):
        result = check(invalid)
        assert result['warnings'] and result['trace']['peaks'] == [] and not result['trace']['calls']
    assert 'trace' in check(fixture(count=131072))
    large = check(fixture(count=131073))
    assert large['warnings'] and 'trace' not in large and large['sections']
    assert 'trace' not in check(fixture(count=0, labels=b'', peaks=()))
    ztr = check(b'\xaeZTR\r\n\x1a\n\x01\x02BASE' + bytes(8))
    assert ztr['sections'] and 'trace' not in ztr

    path = Path(folder) / 'synthetic.ab1'
    order = (b'FWO_', 1, 2, b'TGAC')
    signals = [struct.pack('>5h', -32768+i, -2, i, 100+i, 32767-i) for i in range(4)]
    data = [(b'DATA', 9+i, 4, array) for i, array in enumerate(signals)]
    raw = [(b'DATA', 1+i, 4, array[:4]) for i, array in enumerate(signals)]
    labels = [(b'PBAS', 2, 2, b'N?-'), (b'PLOC', 2, 4, struct.pack('>3h', 0, 2, 4))]
    edited = [(b'PBAS', 1, 2, b'?N'), (b'PLOC', 1, 4, struct.pack('>2h', 1, 3))]
    private = [(b'SMPL', 1, 19, b'never export\0'), (b'DATA', 5, 4, b'never export')]
    canonical = b''.join(signals[i] for i in (2, 3, 1, 0))
    for directory_first in (False, True):
        example = abif(data[::-1] + private + edited + [order] + raw + labels, directory_first)
        doc = check(example)
        assert not doc['sequence'] and not doc['warnings'] and doc['kind'] == 'ABIF archive'
        assert doc['trace'] == dict(width=2, abif='analyzed', samples=base64.b64encode(canonical).decode(),
                                    calls='N?-', peaks=[0, 2, 4])
        assert 'SMPL' not in str(doc) and 'DATA5' not in str(doc)
        check(example[:-1], bad=True)
    path = path.with_suffix('.abi')
    assert check(abif(data + [order] + edited))['trace']['calls'] == '?N'
    bare = check(abif(raw + [order] + labels))['trace']
    assert bare['abif'] == 'raw' and not bare['calls'] and not bare['peaks']
    assert base64.b64decode(bare['samples']) == b''.join(signals[i][:4] for i in (2, 3, 1, 0))
    for invalid in (data, data + [(b'FWO_', 1, 2, b'TTAC')], raw + [order, data[0]],
                    data[1:] + [order, (b'DATA', 9, 4, b'\0\1')],
                    [(b'DATA', 9+i, 4, bytes(2*131073)) for i in range(4)] + [order]):
        result = check(abif(invalid))
        assert result['warnings'] and 'trace' not in result
    for invalid in ([labels[0], edited[1]], [labels[0], (b'PLOC', 2, 4, struct.pack('>3h', -1, 2, 4))],
                    [(b'PBAS', 2, 2, b'N'*16385), (b'PLOC', 2, 4, bytes(32770))]):
        result = check(abif(data + [order] + invalid))
        assert result['warnings'] and not result['trace']['calls']
    check(abif(data + [order, order]), bad=True)
    check(b'ABIF', bad=True)
    for field, replacement in ((4, b'\0\xc8'), (18, bytes(4)), (26, bytes(4)),
                               (128+20, b'\xff'*4), (128+20, struct.pack('>I', 128))):
        check(example[:field] + replacement + example[field+len(replacement):], bad=True)
    alias = abif(data + [order] + private, True)
    check(alias[:148] + alias[148+28:152+28] + alias[152:], bad=True)

print('SCF and ABIF reader checks passed')
