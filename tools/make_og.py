"""Draw the 1200 x 630 social card for Unit Doctor with Pillow."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = (11, 18, 32)
PANEL = (17, 26, 44)
LINE = (31, 44, 69)
TEXT = (230, 237, 243)
MUTED = (147, 162, 184)
ACCENT = (96, 165, 250)
GOOD = (63, 214, 168)
ORANGE = (255, 159, 67)

BOLD = "C:/Windows/Fonts/segoeuib.ttf"
REG = "C:/Windows/Fonts/segoeui.ttf"

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

for r in range(300, 0, -8):
    a = int(14 * (1 - r / 300))
    d.ellipse([960 - r, 320 - r, 960 + r, 320 + r], fill=(BG[0] + a, BG[1] + a + 2, BG[2] + a + 6))

title_font = ImageFont.truetype(BOLD, 82)
sub_font = ImageFont.truetype(REG, 29)
row_font = ImageFont.truetype(BOLD, 30)
small_font = ImageFont.truetype(REG, 21)

d.text((72, 86), "Unit ", font=title_font, fill=TEXT)
w_unit = d.textlength("Unit ", font=title_font)
d.text((72 + w_unit, 86), "Doctor", font=title_font, fill=ACCENT)

d.text((74, 190), "An STL has no unit. This one finds it,", font=sub_font, fill=MUTED)
d.text((74, 230), "and writes the mesh back in millimetres.", font=sub_font, fill=MUTED)

rows = [("12 000 µm", ORANGE), ("0.472 in", ORANGE), ("12 mm", GOOD)]
top = 306
for i, (text, colour) in enumerate(rows):
    y = top + i * 62
    d.rounded_rectangle([74, y, 330, y + 48], radius=12, fill=PANEL, outline=LINE)
    d.text((94, y + 9), text, font=row_font, fill=colour)

# Arrow and the answer.
d.line([(348, top + 108), (404, top + 108)], fill=MUTED, width=3)
d.polygon([(404, top + 108), (392, top + 101), (392, top + 115)], fill=MUTED)

d.rounded_rectangle([430, top + 30, 1128, top + 186], radius=16, fill=PANEL, outline=LINE)
d.text((456, top + 52), "12.00 × 12.00 × 8.00 mm", font=ImageFont.truetype(BOLD, 42), fill=TEXT)
d.text((456, top + 112), "1152 mm³ · 672 mm² · 12 triangles", font=small_font, fill=MUTED)

d.text((74, 540), "C++ in WebAssembly · no upload · no account", font=small_font, fill=MUTED)
d.text((74, 572), "github.com/IIINouRIII/unit-doctor", font=small_font, fill=(90, 105, 128))

out = Path(__file__).resolve().parent.parent / "docs" / "og.png"
img.save(out, optimize=True)
print("wrote", out, img.size)
