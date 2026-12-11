// Loader for the C++ core compiled to WebAssembly. No emscripten, no libc:
// the module exports plain C functions and one memory.

(function (root) {
  'use strict';

  const ERRORS = {
    '-1': 'The file is empty or unreadable.',
    '-10': 'The ASCII STL has no complete triangles.',
    '-11': 'The mesh is too big for the core.',
    '-12': 'Not enough memory for the vertices.',
    '-13': 'The ASCII STL ended early.',
    '-20': 'The file is too small to be a binary STL.',
    '-21': 'The binary STL has zero triangles.',
    '-22': 'The binary STL header does not match the file size.',
    '-23': 'The mesh is too big for the core.',
    '-24': 'Not enough memory for the vertices.'
  };

  const UNITS = ['millimetres', 'centimetres', 'inches', 'micrometres', 'metres', 'unknown'];

  function errorText(code) {
    return ERRORS[String(code)] || 'The core rejected the file (' + code + ').';
  }

  function Core(exports) {
    this.ex = exports;
  }

  Core.prototype.reset = function () {
    this.ex.ud_reset();
  };

  Core.prototype.load = function (bytes) {
    const ex = this.ex;
    ex.ud_reset();
    const ptr = ex.ud_alloc(bytes.byteLength);
    if (!ptr) throw new Error('The file is too big for the core.');
    new Uint8Array(ex.memory.buffer, ptr, bytes.byteLength).set(bytes);
    const tris = ex.ud_load(ptr, bytes.byteLength);
    if (tris <= 0) throw new Error(errorText(tris));
    return tris;
  };

  Core.prototype.summary = function () {
    const ex = this.ex;
    const n = ex.ud_triangles();
    const ptr = ex.ud_alloc(40);
    if (!ptr) throw new Error('Not enough memory for the result.');
    ex.ud_summary(ptr);
    const s = new Float32Array(ex.memory.buffer, ptr, 10).slice();
    const positions = new Float32Array(ex.memory.buffer, ex.ud_positions(), n * 9).slice();
    const code = Math.round(s[9]);
    return {
      triangles: n,
      dims: [s[1], s[2], s[3]],
      volume: s[4],
      area: s[5],
      degenerate: s[6],
      maxDim: s[7],
      suggestedScale: s[8],
      unitCode: code,
      unit: UNITS[code] || 'unknown',
      positions: positions
    };
  };

  // Returns a copy of the binary STL with every point multiplied by scale.
  Core.prototype.exportStl = function (scale) {
    const ex = this.ex;
    const lenPtr = ex.ud_alloc(4);
    if (!lenPtr) throw new Error('Not enough memory for the export.');
    const dataPtr = ex.ud_export(scale, lenPtr);
    if (!dataPtr) throw new Error('The export failed.');
    const len = new Int32Array(ex.memory.buffer, lenPtr, 1)[0];
    return new Uint8Array(ex.memory.buffer, dataPtr, len).slice();
  };

  async function load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Cannot load the core (' + res.status + ').');
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    if (!instance.exports.ud_load) throw new Error('The core has no ud_load export.');
    return new Core(instance.exports);
  }

  root.UnitDoctorCore = { load: load };
})(typeof window !== 'undefined' ? window : globalThis);
