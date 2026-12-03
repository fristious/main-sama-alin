# GIF lari berlatar hijau (assets/alin/run-hijau.gif, 30 frame) -> public/alin/lari-3d.webp (grid 6 kolom, transparan).
# Chroma key: dominasi hijau d = G - max(R,B); d kecil -> utuh, d besar -> transparan, di antaranya tepi halus.
# Sisa pantulan hijau di tepi (rambut, baju) dinetralkan: G dibatasi max(R,B). Semua frame dipotong dengan kotak yang sama
# (posisi tetap antar frame), lalu diperkecil ke tinggi H.
import sys
from PIL import Image, ImageSequence
import numpy as np
from scipy import ndimage

SRC, OUT = "/w/run-hijau.gif", "/p/alin/lari-3d.webp"
T0, T1 = 28.0, 70.0  # ambang dominasi hijau: di bawah T0 utuh, di atas T1 transparan
H = 300  # tinggi frame hasil (px)
COLS = 6

frames = []
for f in ImageSequence.Iterator(Image.open(SRC)):
    a = np.array(f.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = g - np.maximum(r, b)
    alpha = 1 - np.clip((d - T0) / (T1 - T0), 0, 1)
    # buang bintik kecil yang lolos (derau di latar)
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    if n:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 0.01 * sizes.max()])
        alpha = np.where(ndimage.binary_dilation(keep, iterations=2), alpha, 0)
    g2 = np.minimum(g, np.maximum(r, b) + 6)  # netralkan pantulan hijau
    rgba = np.dstack([r, g2, b, alpha * 255]).clip(0, 255).astype(np.uint8)
    frames.append(Image.fromarray(rgba, "RGBA"))

box = None
for f in frames:
    bb = f.getbbox()
    box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
pad = 4
box = (max(0, box[0] - pad), max(0, box[1] - pad), min(frames[0].width, box[2] + pad), min(frames[0].height, box[3] + pad))
w0, h0 = box[2] - box[0], box[3] - box[1]
W = round(w0 * H / h0)
rows = (len(frames) + COLS - 1) // COLS
sheet = Image.new("RGBA", (W * COLS, H * rows), (0, 0, 0, 0))
for i, f in enumerate(frames):
    fr = f.crop(box).resize((W, H), Image.LANCZOS)
    sheet.paste(fr, ((i % COLS) * W, (i // COLS) * H))
sheet.save(OUT, "WEBP", quality=88, method=6, exact=True)
sheet.save("/w/run-strip-hijau.png")
print(f"frame {W}x{H}, {len(frames)} frame, grid {COLS}x{rows}, kotak {box}")
