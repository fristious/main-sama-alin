# Lembar sprite grid (hasil kunci_hijau.py) -> WebP beranimasi untuk <img> biasa (layar CSS tanpa Phaser, mis. Patung Joget).
# Pakai (container msa-rembg, /p = public): python ani_webp.py <lembar> <lebar_frame> <tinggi_frame> <jumlah> <ms_per_frame> <keluaran> [tinggi] [ulang]
#   ulang: 0 = berulang terus (bawaan), 1 = diputar sekali lalu berhenti di frame terakhir (mis. kaget)
import sys
from PIL import Image
src, fw, fh, n, ms, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), sys.argv[6]
H = int(sys.argv[7]) if len(sys.argv) > 7 else fh
LOOP = int(sys.argv[8]) if len(sys.argv) > 8 else 0
sheet = Image.open("/p/alin/" + src).convert("RGBA")
cols = sheet.width // fw
frames = []
for i in range(n):
    f = sheet.crop(((i % cols) * fw, (i // cols) * fh, (i % cols) * fw + fw, (i // cols) * fh + fh))
    if H != fh:
        f = f.resize((round(fw * H / fh), H), Image.LANCZOS)
    frames.append(f)
frames[0].save("/p/alin/" + out, "WEBP", save_all=True, append_images=frames[1:], duration=ms, loop=LOOP, quality=85, method=6)
print(out, len(frames), "frame", ms, "ms")
