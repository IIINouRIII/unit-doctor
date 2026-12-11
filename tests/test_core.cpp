// Native test for the Unit Doctor core. Builds boxes in memory, checks the size,
// volume and surface area, then checks the unit guess against known factors.

#include <cstdio>
#include <cstring>
#include <vector>

extern "C" {
int ud_load(const unsigned char* data, int len);
void ud_reset();
void ud_summary(float* out);
int ud_triangles();
const unsigned char* ud_export(float scale, int* outLen);
}

static int failures = 0;

static void check(bool ok, const char* what) {
  std::printf("%s %s\n", ok ? "PASS" : "FAIL", what);
  if (!ok) failures++;
}

static void push(std::vector<unsigned char>& out, const void* p, size_t n) {
  const unsigned char* b = (const unsigned char*)p;
  out.insert(out.end(), b, b + n);
}

struct Vec { float x, y, z; };

static void face(std::vector<unsigned char>& out, Vec a, Vec b, Vec c) {
  float n[3] = {0, 0, 0};
  push(out, n, 12);
  for (Vec v : {a, b, c}) { float p[3] = {v.x, v.y, v.z}; push(out, p, 12); }
  unsigned short attr = 0;
  push(out, &attr, 2);
}

static const int FACES[12][3] = {
  {0,2,1},{0,3,2},{4,5,6},{4,6,7},{0,1,5},{0,5,4},
  {1,2,6},{1,6,5},{2,3,7},{2,7,6},{3,0,4},{3,4,7}
};

static std::vector<unsigned char> boxStl(float sx, float sy, float sz) {
  Vec v[8] = {
    {0, 0, 0}, {sx, 0, 0}, {sx, sy, 0}, {0, sy, 0},
    {0, 0, sz}, {sx, 0, sz}, {sx, sy, sz}, {0, sy, sz}
  };
  std::vector<unsigned char> out(84, 0);
  unsigned count = 0;
  for (auto& f : FACES) {
    face(out, v[f[0]], v[f[1]], v[f[2]]);
    count++;
  }
  std::memcpy(out.data() + 80, &count, 4);
  return out;
}

static bool run(const std::vector<unsigned char>& stl, float* s) {
  ud_reset();
  if (ud_load(stl.data(), (int)stl.size()) <= 0) return false;
  ud_summary(s);
  return true;
}

int main() {
  float s[10];

  // 12 x 12 x 8 box: volume 1152, surface 672, largest side 12.
  check(run(boxStl(12, 12, 8), s), "12 mm box loads");
  check(s[1] > 11.99f && s[1] < 12.01f && s[2] > 11.99f && s[3] > 7.99f && s[3] < 8.01f, "box size is 12 x 12 x 8");
  check(s[4] > 1151 && s[4] < 1153, "box volume is 1152");
  check(s[5] > 671 && s[5] < 673, "box surface is 672");
  check(s[6] == 0, "box has no degenerate triangle");
  check((int)s[9] == 0 && s[8] == 1.0f, "12 mm box reads as millimetres");

  // 1.2 units is a small part in millimetres; millimetres win when they fit.
  check(run(boxStl(1.2f, 1.2f, 0.8f), s), "1.2 box loads");
  check((int)s[9] == 0 && s[8] == 1.0f, "1.2 box reads as millimetres");

  // 0.472441 units is 12 mm in inches.
  check(run(boxStl(0.472441f, 0.472441f, 0.314961f), s), "inch box loads");
  check((int)s[9] == 2, "inch box reads as inches");
  check(s[1] * s[8] > 11.99f && s[1] * s[8] < 12.01f, "inches scale to 12 mm");

  // 12000 units is 12 mm in micrometres.
  check(run(boxStl(12000, 12000, 8000), s), "micron box loads");
  check((int)s[9] == 3, "micron box reads as micrometres");
  check(s[1] * s[8] > 11.99f && s[1] * s[8] < 12.01f, "micrometres scale to 12 mm");

  // 0.012 units is 12 mm in metres.
  check(run(boxStl(0.012f, 0.012f, 0.008f), s), "metre box loads");
  check((int)s[9] == 4, "metre box reads as metres");
  check(s[1] * s[8] > 11.99f && s[1] * s[8] < 12.01f, "metres scale to 12 mm");

  // 5000 units is 5 mm in micrometres, the closest plausible answer.
  check(run(boxStl(5000, 5000, 5000), s), "5000 box loads");
  check((int)s[9] == 3, "5000 units read as micrometres");
  check(s[1] * s[8] > 4.99f && s[1] * s[8] < 5.01f, "5000 micrometres are 5 mm");

  // A file with no plausible unit at all.
  check(run(boxStl(1000000, 1000000, 1000000), s), "huge box loads");
  check((int)s[9] == 5, "a 1 000 000 unit part has no unit guess");

  // Export: scale a 12 mm box by 0.1 and read it back.
  ud_reset();
  std::vector<unsigned char> stl = boxStl(12, 12, 8);
  check(ud_load(stl.data(), (int)stl.size()) > 0, "export source loads");
  int len = 0;
  const unsigned char* out = ud_export(0.1f, &len);
  check(out != 0 && len == 84 + 12 * 50, "export gives a binary STL");
  std::vector<unsigned char> copy(out, out + len);
  check(run(copy, s), "exported file loads again");
  check(s[1] > 1.199f && s[1] < 1.201f, "exported file has a 1.2 unit side");
  check((int)s[9] == 0, "exported 1.2 part reads as millimetres");

  // A degenerate triangle is counted.
  std::vector<unsigned char> bad = boxStl(12, 12, 8);
  face(bad, {1, 1, 1}, {1, 1, 1}, {2, 2, 2});
  unsigned thirteen = 13;
  std::memcpy(bad.data() + 80, &thirteen, 4);
  check(run(bad, s), "file with a degenerate triangle loads");
  check((int)s[6] == 1, "degenerate triangle is counted");

  // Rejections.
  ud_reset();
  unsigned char junk[8] = {0};
  check(ud_load(junk, 8) < 0, "short file is rejected");

  std::printf("%s\n", failures ? "FAILED" : "ALL PASS");
  return failures ? 1 : 0;
}
