// Unit Doctor core - which unit is this STL in, and a clean mesh in mm.
//
// Freestanding C++: no libc, no STL, no exceptions. It builds for wasm32
// (the web page) and as a static library (the command line tool).
//
// The guess is simple and honest: compare the largest side of the bounding box
// with the range of a normal part, 1 mm to 500 mm, for each unit factor.

typedef unsigned char u8;
typedef unsigned int u32;
typedef int i32;
typedef float f32;

// ---------------------------------------------------------------- memory ----

static const u32 kArenaBytes = 64u << 20;
__attribute__((aligned(16))) static u8 gArena[kArenaBytes];
static u32 gArenaTop = 0;

static void* alloc(u32 bytes) {
  u32 at = (gArenaTop + 15u) & ~15u;
  if (bytes > kArenaBytes || at + bytes > kArenaBytes) return 0;
  gArenaTop = at + bytes;
  void* p = gArena + at;
  u8* b = (u8*)p;
  for (u32 i = 0; i < bytes; i++) b[i] = 0;
  return p;
}

// ------------------------------------------------------------------ input ---

static f32* gPos = 0;
static i32 gTris = 0;
static i32 gError = 0;

static u32 readU32(const u8* p) {
  return (u32)p[0] | ((u32)p[1] << 8) | ((u32)p[2] << 16) | ((u32)p[3] << 24);
}

static f32 readF32(const u8* p) {
  union { u32 u; f32 f; } v;
  v.u = readU32(p);
  return v.f;
}

static bool isSpace(u8 c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r'; }

static const u8* parseNumber(const u8* p, const u8* end, f32* out) {
  i32 sign = 1;
  while (p < end && isSpace(*p)) p++;
  if (p < end && (*p == '-' || *p == '+')) {
    if (*p == '-') sign = -1;
    p++;
  }
  f32 v = 0;
  bool any = false;
  while (p < end && *p >= '0' && *p <= '9') { v = v * 10 + (f32)(*p - '0'); p++; any = true; }
  if (p < end && *p == '.') {
    p++;
    f32 f = 0.1f;
    while (p < end && *p >= '0' && *p <= '9') { v += (f32)(*p - '0') * f; f *= 0.1f; p++; any = true; }
  }
  if (any && p < end && (*p == 'e' || *p == 'E')) {
    p++;
    i32 es = 1;
    if (p < end && (*p == '-' || *p == '+')) { if (*p == '-') es = -1; p++; }
    i32 ev = 0;
    while (p < end && *p >= '0' && *p <= '9') { ev = ev * 10 + (*p - '0'); p++; }
    if (ev > 64) ev = 64;
    for (i32 i = 0; i < ev; i++) v = es > 0 ? v * 10 : v * 0.1f;
  }
  *out = sign * v;
  return p;
}

static bool wordAt(const u8* p, const u8* end, const char* w) {
  while (*w) {
    if (p >= end || *p != (u8)*w) return false;
    p++; w++;
  }
  return true;
}

static i32 parseAscii(const u8* d, i32 len) {
  const u8* end = d + len;
  i32 count = 0;
  for (const u8* q = d; q + 6 <= end; q++) {
    if (wordAt(q, end, "vertex") && (q == d || !(q[-1] >= 'a' && q[-1] <= 'z' || q[-1] >= 'A' && q[-1] <= 'Z'))) count++;
  }
  if (count == 0 || count % 3 != 0) return -10;
  if ((u32)count * 3u * 4u > kArenaBytes / 2) return -11;
  f32* pos = (f32*)alloc((u32)count * 3u * 4u);
  if (!pos) return -12;
  i32 at = 0;
  for (const u8* q = d; q + 6 <= end && at < count; q++) {
    if (wordAt(q, end, "vertex") && (q == d || !(q[-1] >= 'a' && q[-1] <= 'z' || q[-1] >= 'A' && q[-1] <= 'Z'))) {
      const u8* r = q + 6;
      f32 x = 0, y = 0, z = 0;
      r = parseNumber(r, end, &x);
      r = parseNumber(r, end, &y);
      r = parseNumber(r, end, &z);
      pos[at * 3] = x; pos[at * 3 + 1] = y; pos[at * 3 + 2] = z;
      at++;
      q = r - 1;
    }
  }
  if (at != count) return -13;
  gPos = pos;
  gTris = count / 3;
  return gTris;
}

static i32 parseBinary(const u8* d, i32 len) {
  if (len < 84) return -20;
  u32 count = readU32(d + 80);
  if (count == 0) return -21;
  if (84u + count * 50u > (u32)len + 1u) return -22;
  if ((u32)count * 9u * 4u > kArenaBytes / 2) return -23;
  f32* pos = (f32*)alloc((u32)count * 9u * 4u);
  if (!pos) return -24;
  const u8* p = d + 84;
  for (u32 t = 0; t < count; t++) {
    p += 12; // stored normal is ignored, the winding gives the normal
    for (i32 v = 0; v < 9; v++) { pos[t * 9 + v] = readF32(p); p += 4; }
    p += 2;
  }
  gPos = pos;
  gTris = (i32)count;
  return gTris;
}

static i32 loadMesh(const u8* data, i32 len) {
  if (!data || len < 15) { gError = -1; return -1; }
  if (len >= 84) {
    u32 count = readU32(data + 80);
    if (count > 0 && 84u + count * 50u == (u32)len) {
      i32 r = parseBinary(data, len);
      gError = r < 0 ? r : 0;
      return r;
    }
  }
  const u8* p = data;
  const u8* end = data + len;
  while (p < end && isSpace(*p)) p++;
  if (wordAt(p, end, "solid")) {
    i32 r = parseAscii(data, len);
    if (r >= 0) { gError = 0; return r; }
  }
  i32 r = parseBinary(data, len);
  gError = r < 0 ? r : 0;
  return r;
}

// --------------------------------------------------------------- results ----

static f32 gDims[3] = {0, 0, 0};
static f32 gMin[3] = {0, 0, 0};
static f32 gMax[3] = {0, 0, 0};
static f32 gVolume = 0;      // cubic units of the file
static f32 gArea = 0;        // square units of the file
static i32 gDegenerate = 0;
static f32 gMaxDim = 0;
static f32 gSuggestedScale = 0;
static i32 gUnitCode = 5;    // 0 mm, 1 cm, 2 inch, 3 um, 4 m, 5 unknown

static f32 sqrtf32(f32 x) { return __builtin_sqrtf(x); }

static f32 absf32(f32 x) { return x < 0 ? -x : x; }

static void analyse() {
  gDims[0] = gDims[1] = gDims[2] = 0;
  gVolume = 0;
  gArea = 0;
  gDegenerate = 0;
  gMaxDim = 0;
  gUnitCode = 5;
  gSuggestedScale = 0;
  if (gTris <= 0 || !gPos) return;

  f32 mn[3] = {1e30f, 1e30f, 1e30f};
  f32 mx[3] = {-1e30f, -1e30f, -1e30f};
  double vol = 0;

  for (i32 t = 0; t < gTris; t++) {
    const f32* p = gPos + t * 9;
    for (i32 v = 0; v < 3; v++) {
      for (i32 a = 0; a < 3; a++) {
        f32 c = p[v * 3 + a];
        if (c < mn[a]) mn[a] = c;
        if (c > mx[a]) mx[a] = c;
      }
    }
    // Signed volume of the tetrahedron (origin, a, b, c), summed.
    f32 ax = p[0], ay = p[1], az = p[2];
    f32 bx = p[3], by = p[4], bz = p[5];
    f32 cx = p[6], cy = p[7], cz = p[8];
    double cxx = (double)by * cz - (double)bz * cy;
    double cyy = (double)bz * cx - (double)bx * cz;
    double czz = (double)bx * cy - (double)by * cx;
    vol += ((double)ax * cxx + (double)ay * cyy + (double)az * czz) / 6.0;

    f32 ux = bx - ax, uy = by - ay, uz = bz - az;
    f32 vx = cx - ax, vy = cy - ay, vz = cz - az;
    f32 nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    f32 len = sqrtf32(nx * nx + ny * ny + nz * nz);
    if (len < 1e-12f) { gDegenerate++; continue; }
    gArea += len * 0.5f;
  }

  for (i32 a = 0; a < 3; a++) {
    gMin[a] = mn[a];
    gMax[a] = mx[a];
    gDims[a] = mx[a] - mn[a];
    if (gDims[a] > gMaxDim) gMaxDim = gDims[a];
  }
  gVolume = (f32)(vol < 0 ? -vol : vol);

  // A part is between 1 mm and 500 mm. Take the first unit in the order
  // millimetres, micrometres, inches, centimetres, metres that puts the
  // largest side in that range: millimetres is what nearly every CAD tool
  // writes, so it comes first.
  const f32 kLo = 1.0f, kHi = 500.0f;
  const f32 factors[5] = {1.0f, 0.001f, 25.4f, 10.0f, 1000.0f};
  const i32 codes[5] = {0, 3, 2, 1, 4};
  for (i32 i = 0; i < 5; i++) {
    f32 mm = gMaxDim * factors[i];
    if (mm >= kLo && mm <= kHi) {
      gUnitCode = codes[i];
      gSuggestedScale = factors[i];
      return;
    }
  }
  gUnitCode = 5;
  gSuggestedScale = 0;
}

// Binary STL of the loaded mesh, scaled, in a buffer of the arena.
static u8* gOut = 0;
static i32 gOutLen = 0;

static void putU32(u8* p, u32 v) {
  p[0] = (u8)(v & 255);
  p[1] = (u8)((v >> 8) & 255);
  p[2] = (u8)((v >> 16) & 255);
  p[3] = (u8)((v >> 24) & 255);
}

static void putF32(u8* p, f32 v) {
  union { u32 u; f32 f; } c;
  c.f = v;
  putU32(p, c.u);
}

extern "C" {

void ud_reset() {
  gArenaTop = 0;
  gPos = 0;
  gTris = 0;
  gError = 0;
  gOut = 0;
  gOutLen = 0;
}

void* ud_alloc(u32 bytes) { return alloc(bytes); }

u32 ud_arena_used() { return gArenaTop; }

// Returns the triangle count, or a negative error code.
i32 ud_load(const u8* data, i32 len) {
  gPos = 0;
  gTris = 0;
  i32 r = loadMesh(data, len);
  if (r > 0) analyse();
  return r;
}

i32 ud_error() { return gError; }
i32 ud_triangles() { return gTris; }
const f32* ud_positions() { return gPos; }

// 10 floats: triangles, dx, dy, dz, volume, area, degenerate, maxDim,
// suggested scale, unit code.
void ud_summary(f32* out) {
  out[0] = (f32)gTris;
  out[1] = gDims[0];
  out[2] = gDims[1];
  out[3] = gDims[2];
  out[4] = gVolume;
  out[5] = gArea;
  out[6] = (f32)gDegenerate;
  out[7] = gMaxDim;
  out[8] = gSuggestedScale;
  out[9] = (f32)gUnitCode;
}

// Build a binary STL with every point multiplied by scale. Returns the buffer
// and writes its length to outLen, or null on failure.
const u8* ud_export(f32 scale, i32* outLen) {
  if (outLen) *outLen = 0;
  if (gTris <= 0 || !gPos) return 0;
  if (scale == 0) scale = 1.0f;
  u32 len = 84u + (u32)gTris * 50u;
  if (len > kArenaBytes / 2) return 0;
  u8* out = (u8*)alloc(len);
  if (!out) return 0;

  const char* name = "Unit Doctor export, millimetres";
  for (i32 i = 0; name[i] && i < 80; i++) out[i] = (u8)name[i];
  putU32(out + 80, (u32)gTris);

  u8* p = out + 84;
  for (i32 t = 0; t < gTris; t++) {
    const f32* s = gPos + t * 9;
    f32 ax = s[0] * scale, ay = s[1] * scale, az = s[2] * scale;
    f32 bx = s[3] * scale, by = s[4] * scale, bz = s[5] * scale;
    f32 cx = s[6] * scale, cy = s[7] * scale, cz = s[8] * scale;
    f32 ux = bx - ax, uy = by - ay, uz = bz - az;
    f32 vx = cx - ax, vy = cy - ay, vz = cz - az;
    f32 nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    f32 l = sqrtf32(nx * nx + ny * ny + nz * nz);
    if (l > 0) { nx /= l; ny /= l; nz /= l; } else { nx = ny = nz = 0; }
    putF32(p, nx); putF32(p + 4, ny); putF32(p + 8, nz);
    putF32(p + 12, ax); putF32(p + 16, ay); putF32(p + 20, az);
    putF32(p + 24, bx); putF32(p + 28, by); putF32(p + 32, bz);
    putF32(p + 36, cx); putF32(p + 40, cy); putF32(p + 44, cz);
    p[48] = 0; p[49] = 0;
    p += 50;
  }
  gOut = out;
  gOutLen = (i32)len;
  if (outLen) *outLen = gOutLen;
  return out;
}

} // extern "C"
