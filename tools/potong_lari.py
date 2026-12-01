# Lembar lari (assets/alin/run-sheet.png, 4x4 frame, transparan) -> public/alin/run-strip.webp (satu baris 16 frame)
# Tiap frame: buang halo samar, ambil bagian terbesar, lalu diratakan: kaki di dasar, kepala di tengah horizontal.
from PIL import Image
import numpy as np
from scipy import ndimage
sheet = Image.open("/w/run-sheet.png").convert("RGBA")
W, H = sheet.size
cw, ch = W // 4, H // 4
frames = []
for r in range(4):
    for c in range(4):
        a = np.array(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
        al = a[:, :, 3]
        al[al < 40] = 0
        m = al > 100
        lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=2))
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 0.02 * sizes.max()])
        a[:, :, 3] = np.where(keep, al, 0)
        img = Image.fromarray(a)
        bb = img.getbbox()
        img = img.crop(bb)
        arr = np.array(img)[:, :, 3] > 100
        top = arr[: arr.shape[0] // 3]  # sepertiga atas = kepala
        xs = np.nonzero(top.any(0))[0]
        head_cx = (xs.min() + xs.max()) / 2
        frames.append((img, head_cx))
FW = max(int(max(max(f.width - cx, cx) for f, cx in frames) * 2) + 4, 1)
FH = max(f.height for f, _ in frames) + 2
strip = Image.new("RGBA", (FW * len(frames), FH), (0, 0, 0, 0))
for i, (f, cx) in enumerate(frames):
    strip.paste(f, (int(i * FW + FW / 2 - cx), FH - f.height - 1), f)
strip.save("/p/alin/run-strip.webp", "WEBP", quality=88, method=6)
strip.save("/w/run-strip.png")
print("frame", FW, FH, "jumlah", len(frames))
