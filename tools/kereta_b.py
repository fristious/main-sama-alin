# GIF kereta berlatar hijau (assets/race/kereta-b-hijau.gif, 30 frame, sudah berulang) -> 6 lembar sprite berwarna
# public/race/kereta-<warna>.webp (grid 6x5, frame 176x240). Langkah: ffmpeg -vsync 0 gif -> <dir>/f%03d.png, lalu
# kereta_video.py <dir> <out> 0 30 100 (chroma key + ganti rona), lalu skrip ini: python kereta_b.py <out>
import sys
from PIL import Image
SRC = sys.argv[1]
COLORS = ["biru", "kuning", "hijau", "ungu", "oranye", "merah"]
H, COLS, N = 240, 6, 30
for c in COLORS:
    fr = [Image.open(f"{SRC}/{c}-{i:02d}.png") for i in range(N)]
    W = round(fr[0].width * H / fr[0].height)
    sheet = Image.new("RGBA", (W * COLS, H * (N // COLS)), (0, 0, 0, 0))
    for i, f in enumerate(fr):
        sheet.paste(f.resize((W, H), Image.LANCZOS), ((i % COLS) * W, (i // COLS) * H))
    sheet.save(f"/p/race/kereta-{c}.webp", "WEBP", quality=85, method=6, exact=True)
print("frame", W, "x", H)
