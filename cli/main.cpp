// unitdoctor - command line front end for the Unit Doctor core.
//
// Usage: unitdoctor model.stl [--json] [--scale 0.1] [--out fixed.stl]

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>

extern "C" {
int ud_load(const unsigned char* data, int len);
void ud_reset();
void ud_summary(float* out);
int ud_triangles();
const unsigned char* ud_export(float scale, int* outLen);
}

static bool readFile(const char* path, std::vector<unsigned char>& out) {
  FILE* f = std::fopen(path, "rb");
  if (!f) return false;
  std::fseek(f, 0, SEEK_END);
  long size = std::ftell(f);
  std::fseek(f, 0, SEEK_SET);
  if (size <= 0) { std::fclose(f); return false; }
  out.resize((size_t)size);
  size_t got = std::fread(out.data(), 1, out.size(), f);
  std::fclose(f);
  return got == out.size();
}

static bool writeFile(const char* path, const unsigned char* data, int len) {
  FILE* f = std::fopen(path, "wb");
  if (!f) return false;
  size_t put = std::fwrite(data, 1, (size_t)len, f);
  std::fclose(f);
  return put == (size_t)len;
}

static const char* unitName(int code) {
  switch (code) {
    case 0: return "millimetres";
    case 1: return "centimetres";
    case 2: return "inches";
    case 3: return "micrometres";
    case 4: return "metres";
    default: return "unknown";
  }
}

int main(int argc, char** argv) {
  const char* path = 0;
  const char* outPath = 0;
  float scale = 0;
  bool json = false;

  for (int i = 1; i < argc; i++) {
    if (!std::strcmp(argv[i], "--json")) json = true;
    else if (!std::strcmp(argv[i], "--scale") && i + 1 < argc) scale = (float)std::atof(argv[++i]);
    else if (!std::strcmp(argv[i], "--out") && i + 1 < argc) outPath = argv[++i];
    else if (argv[i][0] != '-') path = argv[i];
  }

  if (!path) {
    std::fprintf(stderr, "usage: unitdoctor model.stl [--json] [--scale 0.1] [--out fixed.stl]\n");
    return 2;
  }

  std::vector<unsigned char> bytes;
  if (!readFile(path, bytes)) {
    std::fprintf(stderr, "unitdoctor: cannot read %s\n", path);
    return 2;
  }

  ud_reset();
  int tris = ud_load(bytes.data(), (int)bytes.size());
  if (tris <= 0) {
    std::fprintf(stderr, "unitdoctor: not a usable STL (error %d)\n", tris);
    return 1;
  }

  float s[10];
  ud_summary(s);
  int code = (int)s[9];
  float suggested = s[8];
  if (scale == 0) scale = code == 5 ? 1.0f : suggested;

  const char* written = 0;
  if (outPath) {
    int len = 0;
    const unsigned char* data = ud_export(scale, &len);
    if (!data || len <= 0 || !writeFile(outPath, data, len)) {
      std::fprintf(stderr, "unitdoctor: cannot write %s\n", outPath);
      return 1;
    }
    written = outPath;
  }

  if (json) {
    std::printf("{\n");
    std::printf("  \"file\": \"%s\",\n", path);
    std::printf("  \"triangles\": %d,\n", tris);
    std::printf("  \"degenerateTriangles\": %d,\n", (int)s[6]);
    std::printf("  \"sizeAsIs\": [%.4f, %.4f, %.4f],\n", s[1], s[2], s[3]);
    std::printf("  \"volumeAsIs\": %.4f,\n", s[4]);
    std::printf("  \"areaAsIs\": %.4f,\n", s[5]);
    std::printf("  \"largestSideAsIs\": %.4f,\n", s[7]);
    std::printf("  \"unit\": \"%s\",\n", unitName(code));
    std::printf("  \"scale\": %.6f,\n", scale);
    std::printf("  \"sizeMm\": [%.4f, %.4f, %.4f]%s\n",
                s[1] * scale, s[2] * scale, s[3] * scale,
                written ? "," : "");
    if (written) std::printf("  \"written\": \"%s\"\n", written);
    std::printf("}\n");
    return 0;
  }

  std::printf("file        %s\n", path);
  std::printf("triangles   %d", tris);
  if ((int)s[6] > 0) std::printf(" (%d degenerate)", (int)s[6]);
  std::printf("\n");
  std::printf("size        %.3f x %.3f x %.3f\n", s[1], s[2], s[3]);
  std::printf("volume      %.3f cubic units\n", s[4]);
  std::printf("area        %.3f square units\n", s[5]);
  std::printf("largest     %.3f units\n", s[7]);
  if (code == 5) std::printf("unit        unknown (largest side is out of range)\n");
  else std::printf("unit        %s\n", unitName(code));
  std::printf("scale       %.6f\n", scale);
  std::printf("size in mm  %.3f x %.3f x %.3f\n", s[1] * scale, s[2] * scale, s[3] * scale);
  if (written) std::printf("written     %s\n", written);
  return 0;
}
