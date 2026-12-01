from PIL import Image
import glob, os
os.makedirs("/p/alin", exist_ok=True)
tot=0
for f in sorted(glob.glob("/w/cut/*.png")):
    n=os.path.basename(f)[:-4]
    if n in ("bintang","koin","piala"): continue
    im=Image.open(f)
    im.save(f"/p/alin/{n}.webp", "WEBP", quality=88, method=6)
    tot+=os.path.getsize(f"/p/alin/{n}.webp")
print("total KB", tot//1024)
