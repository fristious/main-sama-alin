# UJI COBA (belum dipakai game): video kereta berlatar hijau (assets/race/kereta-video-a.mp4, tanpa kuda) ->
# potongan berulang 3,33 dtk -> chroma key -> 6 warna (rona biru digeser) -> pratinjau.
# Frame diambil dulu: ffmpeg -i kereta-video-a.mp4 -vf fps=12 <dir>/f%03d.png
import sys, glob, os
from PIL import Image
import numpy as np
from scipy import ndimage

FR = sys.argv[1]  # folder frame
OUT = sys.argv[2]  # folder keluaran
# potongan berulang: argumen 3-5 = mulai, panjang, ms/frame (video A: 57 40 83 @12 fps; GIF B: 0 30 100)
START = int(sys.argv[3]) if len(sys.argv) > 3 else 57
LEN = int(sys.argv[4]) if len(sys.argv) > 4 else 40
MS = int(sys.argv[5]) if len(sys.argv) > 5 else 83
T0, T1 = 28.0, 70.0
H = 320
# rona target (derajat) per warna; biru = asli
TARGETS = {"biru": None, "kuning": 46, "hijau": 128, "ungu": 278, "oranye": 26, "merah": 352}

def key(im):
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = g - np.maximum(r, b)
    alpha = 1 - np.clip((d - T0) / (T1 - T0), 0, 1)
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    if n:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 0.02 * sizes.max()])  # buang percikan lepas
        alpha = np.where(ndimage.binary_dilation(keep, iterations=2), alpha, 0)
    g2 = np.minimum(g, np.maximum(r, b) + 6)
    return np.dstack([r, g2, b, alpha * 255]).clip(0, 255)

def recolor(rgba, hue_deg):
    if hue_deg is None:
        return rgba
    rgb = Image.fromarray(rgba[..., :3].astype(np.uint8), "RGB").convert("HSV")
    hsv = np.asarray(rgb).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    blue = (h > 135) & (h < 185) & (s > 35)  # rona biru/navy (skala PIL 0-255)
    h2 = np.where(blue, hue_deg / 360 * 255, h)
    if hue_deg in (46, 26):  # kuning/oranye perlu lebih terang supaya tidak kusam
        v = np.where(blue, np.clip(v * 1.18 + 12, 0, 255), v)
    out = Image.fromarray(np.dstack([h2, s, v]).astype(np.uint8), "HSV").convert("RGB")
    return np.dstack([np.asarray(out).astype(np.float32), rgba[..., 3]])

files = sorted(glob.glob(os.path.join(FR, "f*.png")))[START:START + LEN]
keyed = [key(Image.open(f)) for f in files]
box = None
for k in keyed:
    bb = Image.fromarray(k.astype(np.uint8), "RGBA").getbbox()
    box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
w0, h0 = box[2] - box[0], box[3] - box[1]
W = round(w0 * H / h0)
os.makedirs(OUT, exist_ok=True)
for name, hue in TARGETS.items():
    frames = []
    for k in keyed:
        im = Image.fromarray(recolor(k, hue).astype(np.uint8), "RGBA").crop(box).resize((W, H), Image.LANCZOS)
        frames.append(im)
    frames[0].save(os.path.join(OUT, f"{name}.webp"), "WEBP", save_all=True, append_images=frames[1:], duration=MS, loop=0, quality=85, method=4)
    for i, f in enumerate(frames):
        f.save(os.path.join(OUT, f"{name}-{i:02d}.png"))
print(f"frame {W}x{H}, {len(keyed)} frame, kotak {box}")
