import os, sys, shutil
from PIL import Image
import numpy as np
from scipy import ndimage
CROPS = {
 "hero": (0,8,250,480),
 "idle": (258,52,362,262),
 "idle-blink": (362,52,465,262),
 "walk-1": (765,58,862,258), "walk-2": (852,58,948,258), "walk-3": (942,58,1038,258), "walk-4": (1032,58,1128,258),
 "run-1": (1128,58,1240,258), "run-2": (1232,58,1335,258), "run-3": (1328,58,1425,258), "run-4": (1418,58,1530,258),
 "jump-1": (238,340,362,510), "jump-2": (362,318,498,510), "jump-3": (488,300,632,505),
 "sit": (622,335,752,512), "crouch": (1048,345,1172,512),
 "jempol": (2,540,172,728), "tertawa": (172,540,325,728), "kaget-lucu": (325,540,475,728), "kagum": (470,540,620,728),
 "menangis": (620,540,775,728), "cemberut": (775,540,928,728), "bingung": (928,530,1095,728), "senang": (1092,540,1235,728),
 "malu": (1225,560,1378,728), "sedih": (1375,540,1532,728),
 "melambai": (2,768,155,1018), "menunjuk": (152,760,305,1018), "hati": (295,760,445,1018), "hadiah": (438,755,578,1018),
 "tersipu": (572,755,708,1018), "kaca-pembesar": (700,755,855,1018), "sorak": (848,760,1005,1018),
 "bintang": (1005,785,1085,865), "koin": (1085,785,1165,865), "piala": (1080,925,1165,1015),
}

sheet = Image.open("/w/sprite-sheet.png").convert("RGBA")
only = sys.argv[1:]
if not only:
    shutil.rmtree("/w/cut", ignore_errors=True); os.makedirs("/w/cut")
for name, (x0,y0,x1,y1) in CROPS.items():
    if only and name not in only: continue
    full = np.array(sheet)[:,:,3]
    band = full[y0:y1] > 160
    # geser batas kiri/kanan ke kolom paling "kosong" di sekitarnya (celah antar sprite)
    def best(x, lo, hi):
        lo, hi = max(0, lo), min(1536, hi)
        cols = band[:, lo:hi].sum(0)
        return lo + int(np.argmin(cols + 0.02*np.abs(np.arange(lo, hi) - x)))
    nx0 = best(x0, x0-22, x0+22); nx1 = best(x1, x1-22, x1+22) + 1
    box = (nx0, max(0, y0-6), nx1, min(1024, y1+6))
    a = np.array(sheet.crop(box))
    al = a[:,:,3]
    al[al < 40] = 0
    m = al > 100
    ER = int(os.environ.get("ERODE", "0"))
    if ER: m = ndimage.binary_erosion(m, iterations=ER)  # putus sambungan tipis ke sprite tetangga
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n+1))
    big = int(np.argmax(sizes)) + 1
    H, W = m.shape
    ids = [big]
    for i, sz in enumerate(sizes):
        if i+1 == big or sz < 0.003*sizes.max(): continue
        ys, xs = np.nonzero(lab == i+1)
        if xs.min() <= 1 or xs.max() >= W-2 or ys.min() <= 1: continue
        ids.append(i+1)
    keep = ndimage.binary_dilation(np.isin(lab, ids), iterations=3 + ER)
    a[:,:,3] = np.where(keep, al, 0)
    img = Image.fromarray(a); img = img.crop(img.getbbox())
    img.save(f"/w/cut/{name}.png"); print(name, img.size, end="; ")
