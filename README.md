# Unit Doctor

[![tests](https://github.com/IIINouRIII/unit-doctor/actions/workflows/tests.yml/badge.svg)](https://github.com/IIINouRIII/unit-doctor/actions/workflows/tests.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Which unit is this STL? Fix it to millimetres in your browser.** An STL file
carries no unit, so a crown that should be 12 mm arrives as 12, as 12000 or as
0.47. Drop the file and Unit Doctor shows the size, volume and surface area,
suggests the unit, and writes the mesh back in millimetres.

The core is C++, compiled to WebAssembly. No install, no account, no upload —
the file is read in your browser and never leaves your computer.

**[Open the app →](https://iiinouriii.github.io/unit-doctor/)** · three built-in
samples: the same 12 × 12 × 8 mm box in millimetres, micrometres and inches.

## Why

A part that is ten or a thousand times too large is the most common STL
surprise. Most viewers show the number and leave the unit to you. Unit Doctor
adds the two things you need: a guess you can argue with, and an export that is
in millimetres with the same triangles.

## What it reports

| Value | Meaning |
| --- | --- |
| Size | Bounding box, as the file has it, and again in mm |
| Volume | Cubic units, and again in mm³ |
| Surface | Square units, and again in mm² |
| Largest side | The number the unit guess uses |
| Unit | Millimetres, micrometres, inches, centimetres, metres or unknown |
| Degenerate triangles | Faces with no area, which the volume ignores |

The unit menu sets the factor: mm ×1, µm ×0.001, in ×25.4, cm ×10, m ×1000.
"Download STL in mm" writes a binary STL with every point multiplied by that
factor and a normal recomputed per face.

## How the guess works

A part is between 1 mm and 500 mm. The code tries the units in the order
**mm, µm, in, cm, m** and takes the first one that puts the largest side into
that range. Millimetres come first because that is what nearly every CAD tool
writes. The guess is a suggestion, not a fact: a file with a largest side of
1.2 could be a 1.2 mm part or a 12 mm part in centimetres, and the menu is there
for that case.

## How it is built

| File | Role |
| --- | --- |
| `core/unitdoctor.cpp` | The engine. Freestanding C++17: no libc, no STL, no exceptions. Binary and ASCII STL parser, bounding box, volume from the signed tetrahedra, surface area, unit guess, binary STL writer. |
| `docs/unitdoctor.wasm` | The same C++ file compiled for wasm32 — 6 KB |
| `docs/wasm.js` | Loads the module, copies the file into wasm memory, reads the result and the export back |
| `docs/ui.js` | Report, unit menu, download, shaded view on a canvas |
| `cli/main.cpp` | `unitdoctor model.stl` for the command line, text or `--json`, `--out` writes the fixed file |

There is no emscripten and no runtime library in the wasm build: the core has
its own 64 MB bump allocator, so JavaScript hands it a pointer and a length.

## Build it

Windows, with the C++ workload of Visual Studio (Clang and wasm-ld are in the
same install):

```bat
build.bat        :: build\unitdoctor.exe and build\test_core.exe
build-wasm.bat   :: docs\unitdoctor.wasm
```

Linux or macOS:

```bash
clang++ -std=c++17 -O2 -o unitdoctor cli/main.cpp core/unitdoctor.cpp
clang++ -std=c++17 -O2 -o test_core tests/test_core.cpp core/unitdoctor.cpp && ./test_core
clang++ --target=wasm32 -std=c++17 -O2 -ffreestanding -fno-exceptions -fno-rtti -nostdlib \
  -Wl,--no-entry -Wl,--export-all -Wl,--export-memory \
  -o docs/unitdoctor.wasm core/unitdoctor.cpp
```

Then serve the folder: `python -m http.server 8773 --bind 127.0.0.1` and open
`http://127.0.0.1:8773/`.

```bash
./unitdoctor docs/samples/box-micron.stl --json
./unitdoctor crown.stl --out crown-mm.stl
```

The sample files are built by `tools/make_samples.py`.

## Tests

- `tests/test_core.cpp` — 31 checks on boxes built in memory: size, volume and
  surface against the analytic answer, the unit guess for mm, µm, in, m, a
  file with no plausible unit, the export round trip and a degenerate triangle.
- `tests/wasm.test.mjs` — 8 checks against the wasm build in Node, including the
  shipped micron sample.
- `docs/tests.html` — 15 checks in the browser against the same wasm file.

GitHub Actions builds the native core, the command line tool and the wasm
module on every push and runs both suites.

## Limits

- The guess uses only the largest side of the bounding box. A large part and a
  small part can give the same number in different units, so check the menu.
- The volume is the signed sum over the triangles. An open or inverted mesh
  gives a wrong volume; it is not repaired here.
- Only STL: no OBJ, no 3MF. Units are never stored in the file, only in your
  choice.
- The wasm build holds one file at a time.

## License

MIT.
