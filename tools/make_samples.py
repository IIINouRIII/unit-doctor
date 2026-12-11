"""Build the demo STLs: the same 12 x 12 x 8 mm box in three units."""

import struct
from pathlib import Path

FACES = [
    (0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7),
    (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5),
    (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7),
]


def box(sx, sy, sz):
    v = [
        (0, 0, 0), (sx, 0, 0), (sx, sy, 0), (0, sy, 0),
        (0, 0, sz), (sx, 0, sz), (sx, sy, sz), (0, sy, sz),
    ]
    return [(v[a], v[b], v[c]) for a, b, c in FACES]


def write(path, tris):
    data = bytearray(84)
    data[0:20] = b"Unit Doctor sample  "
    struct.pack_into("<I", data, 80, len(tris))
    for a, b, c in tris:
        data += struct.pack("<3f", 0.0, 0.0, 0.0)
        for v in (a, b, c):
            data += struct.pack("<3f", *v)
        data += b"\0\0"
    Path(path).write_bytes(bytes(data))


out = Path(__file__).resolve().parent.parent / "docs" / "samples"
out.mkdir(parents=True, exist_ok=True)

write(out / "box-12mm.stl", box(12, 12, 8))
write(out / "box-micron.stl", box(12000, 12000, 8000))
write(out / "box-inch.stl", box(12 / 25.4, 12 / 25.4, 8 / 25.4))
print("wrote 3 files to", out)
