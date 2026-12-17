"""Crop owner reference controls into transparent circular WebP assets.
Source: workspace/user/files/1000040872_0_0nab.png (1672x941).
Centres/radii measured from non-white connected components.
"""
from PIL import Image, ImageDraw
from pathlib import Path
src = Image.open(Path.home()/"workspace/user/files/1000040872_0_0nab.png").convert("RGB")
out = Path.home()/"workspace/Gameverse/apps/android/www/assets/controls"; out.mkdir(parents=True, exist_ok=True)
items = {"joystick":(325,586,292),"action-fist":(884,531,169),"run":(1173,221,194),
         "sit":(1495,422,154),"jump":(1220,683,179),"lie":(1525,793,138)}
for name,(cx,cy,r) in items.items():
    crop = src.crop((cx-r,cy-r,cx+r,cy+r)).resize((256,256),Image.LANCZOS).convert("RGBA")
    mask = Image.new("L",(1024,1024),0); ImageDraw.Draw(mask).ellipse((2,2,1022,1022),fill=255)
    crop.putalpha(mask.resize((256,256),Image.LANCZOS))
    crop.save(out/f"{name}.webp",quality=92,method=6)
