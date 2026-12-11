(function () {
  'use strict';

  const drop = document.getElementById('drop');
  const dropText = document.getElementById('dropText');
  const fileInput = document.getElementById('file');
  const canvas = document.getElementById('view');
  const ctx = canvas.getContext('2d');
  const rowsEl = document.getElementById('rows');
  const verdictEl = document.getElementById('verdict');
  const hintEl = document.getElementById('viewHint');
  const downloadBtn = document.getElementById('download');
  const jsonBtn = document.getElementById('json');
  const rawEl = document.getElementById('raw');
  const unitSelect = document.getElementById('unit');

  const SAMPLES = {
    sampleMm: 'samples/box-12mm.stl',
    sampleMicron: 'samples/box-micron.stl',
    sampleInch: 'samples/box-inch.stl'
  };

  let core = null;
  let model = null;
  let scale = 1;
  let angle = 0.6;
  let tilt = 0.42;
  let drag = null;

  const MAX_DRAW = 30000;
  const SHADES = 8;
  const fmt = (n, d) => (isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');

  const UNIT_LABEL = {
    0: 'millimetres',
    1: 'centimetres',
    2: 'inches',
    3: 'micrometres',
    4: 'metres',
    5: 'unknown'
  };

  // -------------------------------------------------------------- state ----

  function setVerdict(kind, text) {
    verdictEl.className = 'verdict ' + kind;
    verdictEl.lastElementChild.textContent = text;
  }

  function row(label, value, cls) {
    const div = document.createElement('div');
    div.className = 'row';
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('b'); b.textContent = value;
    if (cls) b.className = cls;
    div.append(a, b);
    rowsEl.appendChild(div);
  }

  // Numbers get small or huge here, so show them in a compact way.
  function big(n) {
    if (!isFinite(n)) return '—';
    if (n !== 0 && (Math.abs(n) >= 1e6 || Math.abs(n) < 0.01)) return n.toExponential(3);
    return fmt(n, 3);
  }

  function report() {
    if (!model) return;
    const m = model;
    const dims = m.dims;
    rowsEl.innerHTML = '';
    row('File', m.name);
    row('Triangles', m.triangles.toLocaleString() + (m.degenerate > 0 ? ' · ' + m.degenerate + ' degenerate' : ''));
    row('Size as it is', big(dims[0]) + ' × ' + big(dims[1]) + ' × ' + big(dims[2]));
    row('Size in mm', fmt(dims[0] * scale, 2) + ' × ' + fmt(dims[1] * scale, 2) + ' × ' + fmt(dims[2] * scale, 2) + ' mm',
      m.unitCode === 0 ? '' : 'warn');
    row('Volume as it is', big(m.volume) + ' cubic units');
    row('Volume in mm³', big(m.volume * scale * scale * scale) + ' mm³');
    row('Surface as it is', big(m.area) + ' square units');
    row('Surface in mm²', big(m.area * scale * scale) + ' mm²');
    row('Largest side', big(m.maxDim) + ' units');

    const mm = m.maxDim * scale;
    if (m.unitCode === 5) {
      setVerdict('broken', 'No unit guess · check the file');
    } else if (m.unitCode === 0 && scale === 1) {
      setVerdict('ok', 'Millimetres · a ' + fmt(mm, 2) + ' mm part');
    } else {
      setVerdict('warn', 'Probably ' + UNIT_LABEL[m.unitCode] + ' · ' + fmt(mm, 2) + ' mm after scaling');
    }

    downloadBtn.disabled = false;
    jsonBtn.disabled = false;
  }

  // --------------------------------------------------------------- draw ----

  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 340;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function draw() {
    const size = resize();
    const w = size.w, h = size.h;
    ctx.clearRect(0, 0, w, h);
    if (!model) return;

    const m = model;
    const maxDim = Math.max(m.dims[0], m.dims[1], m.dims[2]) || 1;
    const s = 0.72 * Math.min(w, h) / maxDim;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const c = m.center;
    const n = m.triangles;
    const step = Math.ceil(n / MAX_DRAW);
    const count = Math.ceil(n / step);
    const px = m.positions;

    const grey = [];
    for (let i = 0; i < SHADES; i++) {
      const f = 0.5 + 0.5 * (i / (SHADES - 1));
      grey.push('rgb(' + Math.round(118 * f) + ',' + Math.round(134 * f) + ',' + Math.round(160 * f) + ')');
    }

    const sx = new Float32Array(n * 3);
    const sy = new Float32Array(n * 3);
    const dep = new Float32Array(n);
    const shades = new Uint8Array(n);
    const order = [];
    const normals = m.normals;

    for (let t = 0; t < n; t += step) {
      let sum = 0;
      for (let v = 0; v < 3; v++) {
        const o = (t * 3 + v) * 3;
        const x = px[o] - c[0];
        const y = px[o + 1] - c[1];
        const z = px[o + 2] - c[2];
        const rx = x * ca + z * sa;
        const rz = -x * sa + z * ca;
        const ry = y * ct - rz * st;
        const rz2 = y * st + rz * ct;
        sx[t * 3 + v] = w / 2 + rx * s;
        sy[t * 3 + v] = h / 2 - ry * s;
        sum += rz2;
      }
      dep[t] = sum / 3;
      const no = t * 3;
      const nx = normals[no], ny = normals[no + 1], nz = normals[no + 2];
      const nxr = nx * ca + nz * sa;
      const nzr = -nx * sa + nz * ca;
      const nyr = ny * ct - nzr * st;
      const nz2 = ny * st + nzr * ct;
      const b = 0.35 + 0.65 * Math.abs(nz2);
      shades[t] = Math.max(0, Math.min(SHADES - 1, Math.round((b - 0.35) / 0.65 * (SHADES - 1))));
      order.push(t);
    }

    order.sort(function (a, b) { return dep[a] - dep[b]; });
    for (let i = 0; i < count; i++) {
      const t = order[i];
      ctx.fillStyle = grey[shades[t]];
      const o = t * 3;
      ctx.beginPath();
      ctx.moveTo(sx[o], sy[o]);
      ctx.lineTo(sx[o + 1], sy[o + 1]);
      ctx.lineTo(sx[o + 2], sy[o + 2]);
      ctx.closePath();
      ctx.fill();
    }
  }

  // --------------------------------------------------------------- file ----

  function fail(message) {
    model = null;
    rowsEl.innerHTML = '';
    setVerdict('broken', message);
    hintEl.textContent = 'No model loaded.';
    downloadBtn.disabled = true;
    jsonBtn.disabled = true;
    rawEl.classList.add('hidden');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function buildNormals(pos, n) {
    const normals = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
      const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[t * 3] = nx / len;
      normals[t * 3 + 1] = ny / len;
      normals[t * 3 + 2] = nz / len;
    }
    return normals;
  }

  function use(name, bytes) {
    core.load(bytes);
    const result = core.summary();
    const pos = result.positions;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i] < minX) minX = pos[i];
      if (pos[i + 1] < minY) minY = pos[i + 1];
      if (pos[i + 2] < minZ) minZ = pos[i + 2];
      if (pos[i] > maxX) maxX = pos[i];
      if (pos[i + 1] > maxY) maxY = pos[i + 1];
      if (pos[i + 2] > maxZ) maxZ = pos[i + 2];
    }
    model = Object.assign(result, {
      name: name,
      center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
      normals: buildNormals(pos, result.triangles)
    });
    scale = result.unitCode === 5 ? 1 : result.suggestedScale;
    // The core returns a 32-bit float, so compare the numbers, not the text.
    let picked = null;
    for (const opt of unitSelect.options) {
      const value = Number(opt.value);
      if (Math.abs(value - scale) <= Math.abs(value) * 1e-4) { picked = opt; break; }
    }
    unitSelect.value = (picked || unitSelect.options[0]).value;
    scale = Number(unitSelect.value);
    hintEl.textContent = 'Drag to turn the model.';
    drop.classList.add('loaded');
    report();
    draw();
  }

  function readFile(file) {
    if (!core) { fail('The core is still loading.'); return; }
    const reader = new FileReader();
    reader.onload = function () {
      hintEl.textContent = 'Reading…';
      setTimeout(function () {
        try {
          use(file.name, new Uint8Array(reader.result));
          dropText.textContent = file.name;
        } catch (err) {
          dropText.textContent = 'or click to choose a file · binary or ASCII';
          fail(err.message);
        }
      }, 20);
    };
    reader.onerror = function () { fail('The file could not be read.'); };
    reader.readAsArrayBuffer(file);
  }

  function readSample(path) {
    if (!core) return;
    hintEl.textContent = 'Loading the sample…';
    fetch(path).then(function (r) {
      if (!r.ok) throw new Error('Cannot load the sample (' + r.status + ').');
      return r.arrayBuffer();
    }).then(function (buf) {
      try {
        use(path.replace(/^samples\//, ''), new Uint8Array(buf));
        dropText.textContent = path.replace(/^samples\//, '');
      } catch (err) {
        fail(err.message);
      }
    }).catch(function (err) { fail(err.message); });
  }

  // -------------------------------------------------------------- export ---

  function summaryText() {
    const m = model;
    return [
      'Unit Doctor — ' + m.name,
      'Unit: ' + UNIT_LABEL[m.unitCode] + (m.unitCode === 5 ? '' : ' (scale ' + m.suggestedScale + ')'),
      'Size as it is ' + big(m.dims[0]) + ' × ' + big(m.dims[1]) + ' × ' + big(m.dims[2]),
      'Size in mm ' + fmt(m.dims[0] * scale, 3) + ' × ' + fmt(m.dims[1] * scale, 3) + ' × ' + fmt(m.dims[2] * scale, 3) + ' mm',
      'Volume ' + big(m.volume) + ' cubic units, ' + big(m.volume * scale * scale * scale) + ' mm³',
      'Surface ' + big(m.area) + ' square units, ' + big(m.area * scale * scale) + ' mm²',
      'Triangles ' + m.triangles + (m.degenerate > 0 ? ', ' + m.degenerate + ' degenerate' : ''),
      'Measured with the Unit Doctor C++ core in WebAssembly.'
    ].join('\n');
  }

  function summaryJson() {
    const m = model;
    return JSON.stringify({
      file: m.name,
      triangles: m.triangles,
      degenerateTriangles: m.degenerate,
      largestSideAsIs: +m.maxDim.toFixed(4),
      sizeAsIs: m.dims.map(function (d) { return +d.toFixed(4); }),
      volumeAsIs: +m.volume.toFixed(4),
      areaAsIs: +m.area.toFixed(4),
      unit: UNIT_LABEL[m.unitCode],
      suggestedScale: m.suggestedScale,
      scale: scale,
      sizeMm: m.dims.map(function (d) { return +(d * scale).toFixed(3); }),
      volumeMm3: +(m.volume * scale * scale * scale).toFixed(3),
      areaMm2: +(m.area * scale * scale).toFixed(3)
    }, null, 2);
  }

  // --------------------------------------------------------------- wire ----

  drop.addEventListener('click', function () { fileInput.click(); });
  drop.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) readFile(fileInput.files[0]);
    fileInput.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (type) {
    drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.add('hot'); });
  });
  ['dragleave', 'drop'].forEach(function (type) {
    drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.remove('hot'); });
  });
  drop.addEventListener('drop', function (e) {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) readFile(file);
  });

  Object.keys(SAMPLES).forEach(function (id) {
    document.getElementById(id).addEventListener('click', function () { readSample(SAMPLES[id]); });
  });

  unitSelect.addEventListener('change', function () {
    scale = Number(unitSelect.value) || 1;
    if (model) { report(); }
  });

  downloadBtn.addEventListener('click', function () {
    if (!model) return;
    try {
      const bytes = core.exportStl(scale);
      const blob = new Blob([bytes], { type: 'model/stl' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (model.name.replace(/\.stl$/i, '') || 'model') + '-mm.stl';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    } catch (err) {
      fail(err.message);
    }
  });

  jsonBtn.addEventListener('click', function () {
    if (!model) return;
    rawEl.textContent = summaryJson();
    rawEl.classList.remove('hidden');
    const blob = new Blob([rawEl.textContent], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (model.name.replace(/\.stl$/i, '') || 'model') + '-unit-doctor.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (!model) return;
    drag = { x: e.clientX, y: e.clientY };
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    angle += (e.clientX - drag.x) * 0.01;
    tilt += (e.clientY - drag.y) * 0.006;
    tilt = Math.max(-1.3, Math.min(1.3, tilt));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    canvas.addEventListener(type, function () {
      drag = null;
      canvas.classList.remove('dragging');
    });
  });
  window.addEventListener('resize', draw);

  // --------------------------------------------------------------- boot ----

  draw();

  UnitDoctorCore.load('unitdoctor.wasm').then(function (c) {
    core = c;
    Object.keys(SAMPLES).forEach(function (id) { document.getElementById(id).disabled = false; });
    hintEl.textContent = 'Ready. Drop an STL or try a sample.';
  }).catch(function (err) {
    setVerdict('broken', err.message);
  });
})();
