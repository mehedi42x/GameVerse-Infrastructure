#!/usr/bin/env python3
"""Proof renders of games/parkour-adventure/scene.json (isometric
painter render of the actual scene geometry — platforms, islands,
objects) so the map's colour/polish can be inspected without a phone.
Also writes thumbnail.webp used as the game thumbnail.
"""
import json, math, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(__file__), "..")
scene = json.load(open(os.path.join(ROOT, "../Gameverse/games/parkour-adventure/scene.json")))
OUT = os.path.join(ROOT, "../Gameverse/games/parkour-adventure/proof")
os.makedirs(OUT, exist_ok=True)

def rgb(hexs, shade=1.0):
    if not hexs or not isinstance(hexs, str) or not hexs.startswith("#"):
        return (160, 160, 200)
    n = int(hexs[1:], 16)
    return tuple(max(0, min(255, int(c * shade))) for c in
                 ((n >> 16) & 255, (n >> 8) & 255, n & 255))

def font(sz):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, sz)
    return ImageFont.load_default()

def render(focus, forward, title, path, W=1280, H=800, scale=17.0, radius=55):
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img, "RGBA")
    for y in range(H):  # sky gradient
        t = y / H
        d.line([(0, y), (W, y)], fill=(int(46 + 120 * t), int(116 + 96 * t),
                                       int(196 + 40 * t)))
    fx, fz = forward
    focus = (focus[0] + fx * 11, focus[1], focus[2] + fz * 11)
    rx, rz = fz, -fx  # right vector
    def proj(x, y, z):
        dx, dz = x - focus[0], z - focus[2]
        u = dx * rx + dz * rz
        v = dx * fx + dz * fz
        return (W / 2 + u * scale, H * 0.68 - v * scale * 0.40
                - (y - focus[1]) * scale, v)
    items = []
    for p in scene["platforms"]:
        if math.hypot(p["x"] - focus[0], p["z"] - focus[2]) > radius:
            continue
        items.append((proj(p["x"], p["y"], p["z"])[2], "plat", p))
    for o in scene["objects"]:
        if math.hypot(o["x"] - focus[0], o["z"] - focus[2]) > radius:
            continue
        items.append((proj(o["x"], o["y"], o["z"])[2], "obj", o))
    items.sort(key=lambda t: -t[0])  # far first
    for _, kind, it in items:
        if kind == "plat":
            p = it; top = p["y"] + p["h"]
            corners = [(p["x"] + sx * p["w"] / 2, top, p["z"] + sz * p["d"] / 2)
                       for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            pts = [proj(*c)[:2] for c in corners]
            # side skirt
            skirt = [(x, y + p["h"] * scale * 0.8) for x, y in pts]
            d.polygon([pts[3], pts[2], skirt[2], skirt[3]],
                      fill=rgb(p.get("color"), 0.62))
            d.polygon([pts[1], pts[2], skirt[2], skirt[1]],
                      fill=rgb(p.get("color"), 0.78))
            d.polygon(pts, fill=rgb(p.get("color"), 1.0),
                      outline=(255, 255, 255, 90))
        else:
            o = it; t = o["type"]
            cx, cy, _ = proj(o["x"], o["y"], o["z"])
            sx, sy = o["sx"] * scale, o["sy"] * scale
            col = rgb(o.get("color"))
            if t == "island":
                top_y = cy - sy / 2
                d.polygon([(cx - sx / 2, top_y + 4), (cx + sx / 2, top_y + 4),
                           (cx, cy + sy / 2)], fill=rgb(o.get("color2"), 0.95))
                d.ellipse([cx - sx / 2, top_y - 5, cx + sx / 2, top_y + 7],
                          fill=col)
            elif t == "tree":
                d.rectangle([cx - 3, cy, cx + 3, cy + sy / 2], fill=(110, 70, 35))
                d.ellipse([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 6],
                          fill=col)
                d.ellipse([cx - sx / 3, cy - sy / 1.6, cx + sx / 3, cy - sy / 8],
                          fill=rgb(o.get("color"), 1.12))
            elif t == "cloud":
                d.ellipse([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2],
                          fill=(255, 255, 255, 225))
            elif t == "coin" or t == "star":
                r = max(4, sx / 2)
                d.ellipse([cx - r, cy - r, cx + r, cy + r],
                          fill=(251, 191, 36), outline=(255, 240, 180))
            elif t == "crystal":
                d.polygon([(cx, cy - sy / 2), (cx + sx / 2, cy),
                           (cx, cy + sy / 2), (cx - sx / 2, cy)], fill=col,
                          outline=(255, 255, 255, 160))
            elif t == "gate":
                for sd in (-1, 1):
                    gx = cx + sd * sx / 2
                    d.rectangle([gx - 5, cy - sy / 2, gx + 5, cy + sy / 2],
                                fill=col)
                d.rectangle([cx - sx / 2 - 6, cy - sy / 2 - 8,
                             cx + sx / 2 + 6, cy - sy / 2 + 8], fill=col)
                d.polygon([(cx, cy - sy / 2 - 34), (cx + 12, cy - sy / 2 - 8),
                           (cx - 12, cy - sy / 2 - 8)],
                          fill=rgb(o.get("color2")))
            elif t == "hammer":
                d.line([(cx, cy - 3.6 * scale), (cx, cy)], fill=(90, 80, 70),
                       width=5)
                d.rectangle([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2],
                            fill=col, outline=(250, 204, 21))
            elif t == "spike":
                n = max(2, int(o["sx"] / 0.55))
                for i in range(n):
                    x0 = cx - sx / 2 + i * sx / n
                    d.polygon([(x0, cy + sy / 2), (x0 + sx / n, cy + sy / 2),
                               (x0 + sx / n / 2, cy - sy / 2)], fill=col)
            elif t == "spring":
                d.ellipse([cx - sx / 2, cy - 7, cx + sx / 2, cy + 7], fill=col,
                          outline=(255, 255, 255))
            elif t == "balloon":
                d.ellipse([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 4],
                          fill=col)
                d.rectangle([cx - 8, cy + sy / 3, cx + 8, cy + sy / 2],
                            fill=(146, 64, 14))
            elif t in ("house",):
                d.rectangle([cx - sx / 2, cy - sy / 6, cx + sx / 2, cy + sy / 2],
                            fill=col)
                d.polygon([(cx - sx / 1.7, cy - sy / 6), (cx + sx / 1.7, cy - sy / 6),
                           (cx, cy - sy / 1.7)], fill=(180, 83, 9))
            elif t == "cylinder":
                d.ellipse([cx - sx / 2, cy - sy / 2 - 5, cx + sx / 2,
                           cy - sy / 2 + 5], fill=rgb(o.get("color"), 1.1))
                d.rectangle([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2],
                            fill=col)
                d.ellipse([cx - sx / 2, cy + sy / 2 - 5, cx + sx / 2,
                           cy + sy / 2 + 5], fill=rgb(o.get("color"), 0.8))
            elif t == "cone":
                d.polygon([(cx - sx / 2, cy + sy / 2), (cx + sx / 2, cy + sy / 2),
                           (cx, cy - sy / 2)], fill=col)
            elif t == "sphere":
                d.ellipse([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2],
                          fill=col, outline=(255, 255, 255, 120))
            else:  # box/door/sign/ladder/rock/plot...
                d.rectangle([cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2],
                            fill=col, outline=(0, 0, 0, 60))
    # checkpoint rings
    for i, cp in enumerate(scene["checkpoints"]):
        if math.hypot(cp["x"] - focus[0], cp["z"] - focus[2]) > radius:
            continue
        cx, cy, _ = proj(cp["x"], cp["y"], cp["z"])
        d.ellipse([cx - 22, cy - 8, cx + 22, cy + 8], outline=(34, 230, 120),
                  width=5)
        d.line([(cx, cy), (cx, cy - 52)], fill=(255, 255, 255), width=4)
        d.polygon([(cx, cy - 52), (cx + 30, cy - 42), (cx, cy - 32)],
                  fill=(250, 204, 21))
    d.rectangle([0, 0, W, 64], fill=(13, 7, 38, 165))
    d.text((26, 14), title, font=font(34), fill=(255, 255, 255))
    img.save(path)
    print(path, img.size)

cps = scene["checkpoints"]
spawn = scene["spawn"]; fin = scene["finish"]
def fwd(a, b):
    dx, dz = b["x"] - a["x"], b["z"] - a["z"]
    l = math.hypot(dx, dz) or 1
    return (dx / l, dz / l)
views = [
    ("stage1-green-starter.png", spawn, fwd(spawn, cps[0]),
     "Stage 1 · Green Starter Island"),
    ("stage3-machine.png", cps[1], fwd(cps[1], cps[2]),
     "Stage 3 · Rotating Machine Island"),
    ("stage5-mountain.png", cps[3], fwd(cps[3], cps[4]),
     "Stage 5 · Climbing Mountain"),
    ("stage7-lava.png", cps[5], fwd(cps[5], cps[6]),
     "Stage 7 · Lava Volcano World"),
    ("stage9-city.png", cps[7], fwd(cps[7], cps[8]),
     "Stage 9 · Advanced Parkour City"),
    ("stage10-castle-finish.png", fin, fwd(cps[9], fin),
     "Stage 10 · Final Extreme Castle"),
]
for name, foc, fw, title in views:
    render((foc["x"], foc["y"], foc["z"]), fw, title, os.path.join(OUT, name))
# thumbnail: stage 1 view, no title bar crop
render((spawn["x"], spawn["y"], spawn["z"]), fwd(spawn, cps[0]),
       "Parkour Adventure", os.path.join(ROOT, "../Gameverse/games/parkour-adventure/thumbnail.png"),
       W=1280, H=720, scale=14.5, radius=70)
thumb = Image.open(os.path.join(ROOT, "../Gameverse/games/parkour-adventure/thumbnail.png"))
thumb.save(os.path.join(ROOT, "../Gameverse/games/parkour-adventure/thumbnail.webp"),
           quality=88)
print("thumbnail.webp", os.path.getsize(
    os.path.join(ROOT, "../Gameverse/games/parkour-adventure/thumbnail.webp")))
