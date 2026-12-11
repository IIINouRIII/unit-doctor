import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const wasm = readFileSync(join(here, '..', 'docs', 'unitdoctor.wasm'));
const { instance } = await WebAssembly.instantiate(wasm, {});
const ex = instance.exports;

const FACES = [
  [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
  [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
  [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]
];

function box(sx, sy, sz) {
  const v = [
    [0, 0, 0], [sx, 0, 0], [sx, sy, 0], [0, sy, 0],
    [0, 0, sz], [sx, 0, sz], [sx, sy, sz], [0, sy, sz]
  ];
  return FACES.map((f) => [v[f[0]], v[f[1]], v[f[2]]]);
}

function binaryStl(tris) {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const t of tris) {
    o += 12;
    for (const v of t) {
      dv.setFloat32(o, v[0], true);
      dv.setFloat32(o + 4, v[1], true);
      dv.setFloat32(o + 8, v[2], true);
      o += 12;
    }
    o += 2;
  }
  return new Uint8Array(buf);
}

function asciiStl(tris) {
  let s = 'solid test\n';
  for (const t of tris) {
    s += 'facet normal 0 0 0\nouter loop\n';
    for (const v of t) s += 'vertex ' + v[0] + ' ' + v[1] + ' ' + v[2] + '\n';
    s += 'endloop\nendfacet\n';
  }
  return new TextEncoder().encode(s + 'endsolid test\n');
}

function put(bytes) {
  const ptr = ex.ud_alloc(bytes.length);
  assert.ok(ptr, 'the core allocates the file');
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  return ptr;
}

function run(stl) {
  ex.ud_reset();
  assert.ok(ex.ud_load(put(stl), stl.length) > 0, 'the core loads the file');
  const ptr = ex.ud_alloc(40);
  ex.ud_summary(ptr);
  const s = new Float32Array(ex.memory.buffer, ptr, 10).slice();
  return {
    triangles: Math.round(s[0]),
    dims: [s[1], s[2], s[3]],
    volume: s[4],
    area: s[5],
    degenerate: Math.round(s[6]),
    maxDim: s[7],
    scale: s[8],
    unitCode: Math.round(s[9])
  };
}

test('a 12 mm box measures 12 x 12 x 8 with volume 1152', () => {
  const r = run(binaryStl(box(12, 12, 8)));
  assert.equal(r.triangles, 12);
  assert.ok(Math.abs(r.dims[0] - 12) < 0.01);
  assert.ok(Math.abs(r.dims[2] - 8) < 0.01);
  assert.ok(Math.abs(r.volume - 1152) < 1);
  assert.ok(Math.abs(r.area - 672) < 1);
  assert.equal(r.unitCode, 0);
});

test('12000 units read as micrometres and scale to 12 mm', () => {
  const r = run(binaryStl(box(12000, 12000, 8000)));
  assert.equal(r.unitCode, 3);
  assert.ok(Math.abs(r.dims[0] * r.scale - 12) < 0.01);
});

test('0.47 units read as inches and scale to 12 mm', () => {
  const r = run(binaryStl(box(12 / 25.4, 12 / 25.4, 8 / 25.4)));
  assert.equal(r.unitCode, 2);
  assert.ok(Math.abs(r.dims[0] * r.scale - 12) < 0.01);
});

test('ASCII STL parses', () => {
  const r = run(asciiStl(box(12, 12, 8)));
  assert.equal(r.triangles, 12);
  assert.equal(r.unitCode, 0);
});

test('a part with no plausible unit gets no guess', () => {
  const r = run(binaryStl(box(1000000, 1000000, 1000000)));
  assert.equal(r.unitCode, 5);
});

test('the export is a binary STL in millimetres', () => {
  const r = run(binaryStl(box(12000, 12000, 8000)));
  assert.equal(r.unitCode, 3);
  const lenPtr = ex.ud_alloc(4);
  const dataPtr = ex.ud_export(r.scale, lenPtr);
  const len = new Int32Array(ex.memory.buffer, lenPtr, 1)[0];
  assert.ok(dataPtr);
  assert.equal(len, 84 + 12 * 50);
  const copy = new Uint8Array(ex.memory.buffer, dataPtr, len).slice();
  const back = run(copy);
  assert.ok(Math.abs(back.dims[0] - 12) < 0.01);
});

test('a short file is rejected', () => {
  ex.ud_reset();
  const ptr = ex.ud_alloc(8);
  new Uint8Array(ex.memory.buffer, ptr, 8).fill(0);
  assert.ok(ex.ud_load(ptr, 8) < 0);
});

test('the shipped micron sample matches the core', () => {
  const bytes = readFileSync(join(here, '..', 'docs', 'samples', 'box-micron.stl'));
  const r = run(new Uint8Array(bytes));
  assert.equal(r.unitCode, 3);
  assert.ok(Math.abs(r.dims[0] * r.scale - 12) < 0.01);
});
