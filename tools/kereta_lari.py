# Lembar kereta kencana 6 warna (assets/race/kereta-sheet.png, grid 3x2 sel 512, sudah transparan) ->
# public/race/kereta-lari.webp: grid 4 frame x 6 warna. Kaki belakang kuda dianimasikan bergantian (kiri terangkat,
# kanan terangkat): bagian bawah kaki dimampatkan ke atas sehingga kuku naik. Halo samar (alpha < 60) dibuang.
from PIL import Image
import numpy as np

SHEET = "/w/kereta-sheet.png"
OUT = "/p/race/kereta-lari.webp"
BOX = (44, 13, 468, 470)  # kotak isi tiap sel (sama untuk keenam warna)
ROWS = (359, 427)  # baris kaki bawah (relatif ke BOX): dari atas lutut sampai bawah kuku
LEGS = [(300, 374), (374, 424)]  # kolom kaki kiri & kanan (relatif ke BOX)
LIFT = 24  # px kuku terangkat
W_OUT = 300  # lebar frame hasil

src = np.array(Image.open(SHEET).convert("RGBA"))
src[..., 3] = np.where(src[..., 3] < 60, 0, src[..., 3])
sheet_img = Image.fromarray(src)

def lifted(img, leg):
    a = img.copy()
    x0, x1 = LEGS[leg]
    y0, y1 = ROWS
    strip = a.crop((x0, y0, x1, y1))
    a.paste((0, 0, 0, 0), (x0, y0, x1, y1))
    a.alpha_composite(strip.resize((x1 - x0, (y1 - y0) - LIFT), Image.LANCZOS), (x0, y0))
    return a

frames_all = []
for i in range(6):
    cell = sheet_img.crop(((i % 3) * 512, (i // 3) * 512, (i % 3) * 512 + 512, (i // 3) * 512 + 512)).crop(BOX)
    frames_all.append([cell, lifted(cell, 0), cell, lifted(cell, 1)])

fw = W_OUT
fh = round(frames_all[0][0].height * W_OUT / frames_all[0][0].width)
out = Image.new("RGBA", (fw * 4, fh * 6), (0, 0, 0, 0))
for r, frames in enumerate(frames_all):
    for c, f in enumerate(frames):
        out.paste(f.resize((fw, fh), Image.LANCZOS), (c * fw, r * fh))
out.save(OUT, "WEBP", quality=88, method=6, exact=True)
print(f"frame {fw}x{fh}, 4 frame x 6 warna")
