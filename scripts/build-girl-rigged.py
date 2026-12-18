#!/usr/bin/env python3
"""Build compact protected Girl asset from owner-supplied GLB zip.
No code from archive is executed; GLB JSON/binary accessors are parsed only.
Output: girl-rigged.gvchar + girl-rigged.webp (base color, 1024).
Animations kept: idle/walk/run/sit/prone_idle/crawl_forward.
Jump has no source clip; runtime pose-blends run/idle in air.
"""
import io, json, os, struct, sys, zipfile
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(
    "~/workspace/user/files/cartoon_character_finger_rig_and_animations_2_efou.zip")
OUT = os.path.join(os.path.dirname(__file__), "..", "../Gameverse/apps/android/www/assets")
FPS = 15
# clip -> (file, start, end or None); sit is a seated loop segment
CLIPS = {
    "idle": ("anime_character_animations_finger_rigged.glb", 0.0, None),
    "walk": ("anime_character_animations_finger_rigged.glb", 0.0, None),
    "run": ("anime_character_animations_finger_rigged.glb", 0.0, None),
    "sit": ("anime_character_animations_finger_rigged.glb", 2.0, 4.0),
    "prone": ("anime_character_manual_ground_actions.glb", 0.0, None),
    "crawl": ("anime_character_manual_ground_actions.glb", 0.0, None),
}
SRC_NAME = {"prone": "prone_idle", "crawl": "crawl_forward"}

def load(z, name):
    d = z.read(name)
    if d[:4] != b"glTF":
        raise ValueError(name + " not GLB")
    clen, ctype = struct.unpack("<II", d[12:20])
    g = json.loads(d[20:20 + clen])
    o = 20 + clen
    blen, btype = struct.unpack("<II", d[o:o + 8])
    return g, d[o + 8:o + 8 + blen]

DT = {5126: "f4", 5123: "u2", 5121: "u1", 5125: "u4"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
def acc(g, b, i):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]
    n = NC[a["type"]]
    stride = bv.get("byteStride")
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    if stride and stride != np.dtype(DT[a["componentType"]]).itemsize * n:
        raw = np.frombuffer(b, dtype=np.uint8, count=stride * a["count"], offset=off)
        raw = raw.reshape(a["count"], stride)[:, :np.dtype(DT[a["componentType"]]).itemsize * n]
        return raw.copy().view(DT[a["componentType"]]).reshape(-1, n)
    return np.frombuffer(b, dtype=DT[a["componentType"]],
                         count=a["count"] * n, offset=off).reshape(-1, n).copy()

def sample(times, vals, t):
    if t <= times[0]: return vals[0]
    if t >= times[-1]: return vals[-1]
    i = int(np.searchsorted(times, t)) - 1
    f = (t - times[i]) / max(1e-9, times[i + 1] - times[i])
    a, c = vals[i].astype(np.float64), vals[i + 1].astype(np.float64)
    if len(a) == 4:  # quaternion slerp
        dot = float(np.dot(a, c))
        if dot < 0: c = -c; dot = -dot
        if dot > 0.9995:
            r = a + f * (c - a)
        else:
            th = np.arccos(np.clip(dot, -1, 1)); s = np.sin(th)
            r = (np.sin((1 - f) * th) * a + np.sin(f * th) * c) / s
        return r / np.linalg.norm(r)
    return a + f * (c - a)

def main():
    z = zipfile.ZipFile(SRC)
    for info in z.infolist():
        if info.filename.startswith("/") or ".." in info.filename.split("/"):
            raise ValueError("unsafe zip path " + info.filename)
    g, b = load(z, "anime_character_animations_finger_rigged.glb")
    prim = g["meshes"][0]["primitives"][0]
    pos = acc(g, b, prim["attributes"]["POSITION"]).astype(np.float32)
    nrm = acc(g, b, prim["attributes"]["NORMAL"]).astype(np.float32)
    uv = acc(g, b, prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
    joints = acc(g, b, prim["attributes"]["JOINTS_0"]).astype(np.uint8)
    weights = acc(g, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float32)
    idx = acc(g, b, prim["indices"])[:, 0].astype(np.uint16)
    skin = g["skins"][0]; joint_nodes = skin["joints"]
    names = [g["nodes"][j].get("name", "") for j in joint_nodes]
    node_to_joint = {node: i for i, node in enumerate(joint_nodes)}
    parent = [-1] * len(joint_nodes)
    for node_i, node in enumerate(g["nodes"]):
        for child in node.get("children", []):
            if child in node_to_joint and node_i in node_to_joint:
                parent[node_to_joint[child]] = node_to_joint[node_i]
    ibm = acc(g, b, skin["inverseBindMatrices"]).astype(np.float32)  # column-major rows
    bind_t = np.array([g["nodes"][j].get("translation", [0, 0, 0]) for j in joint_nodes], np.float32)
    bind_q = np.array([g["nodes"][j].get("rotation", [0, 0, 0, 1]) for j in joint_nodes], np.float32)
    # texture: base color only (normal/ORM dropped for mobile fragment cost)
    img = [i for i in g["images"] if i["name"].startswith("Color_")][0]
    bv = g["bufferViews"][img["bufferView"]]
    raw = b[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
    tex = Image.open(io.BytesIO(raw)).convert("RGB").resize((1024, 1024), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    tex.save(os.path.join(OUT, "girl-rigged.webp"), quality=82, method=6)

    clips_meta, clip_blobs = {}, []
    for clip, (fn, start, end) in CLIPS.items():
        cg, cb = load(z, fn)
        src = SRC_NAME.get(clip, clip)
        anim = [a for a in cg["animations"] if a["name"] == src][0]
        chans = {}
        dur = 0.0
        for ch in anim["channels"]:
            node = cg["nodes"][ch["target"]["node"]].get("name")
            if node not in names: continue
            s = anim["samplers"][ch["sampler"]]
            times = acc(cg, cb, s["input"])[:, 0].astype(np.float64)
            vals = acc(cg, cb, s["output"])
            chans[(names.index(node), ch["target"]["path"])] = (times, vals)
            dur = max(dur, float(times[-1]))
        end = dur if end is None else min(end, dur)
        frames = max(2, int(round((end - start) * FPS)) + 1)
        data = np.zeros((frames, len(names), 7), dtype=np.int16)
        hip = names.index("Hip")
        for fi in range(frames):
            t = start + (end - start) * fi / (frames - 1)
            for ji in range(len(names)):
                tr = sample(*chans[(ji, "translation")], t) if (ji, "translation") in chans else bind_t[ji]
                qt = sample(*chans[(ji, "rotation")], t) if (ji, "rotation") in chans else bind_q[ji]
                tr = np.array(tr, dtype=np.float64)
                if ji == hip:
                    tr[1] = 0.0  # strip forward root motion; game moves character
                data[fi, ji, :3] = np.clip(np.round(tr * 1000), -32767, 32767)
                data[fi, ji, 3:] = np.clip(np.round(np.array(qt) * 32767), -32767, 32767)
        clips_meta[clip] = {"frames": frames, "duration": round(end - start, 4)}
        clip_blobs.append(data.tobytes())
        print(clip, frames, "frames", round(end - start, 3), "s")

    sections = []
    def add(name, blob):
        sections.append((name, blob)); return blob
    add("pos", pos.tobytes())
    add("nrm", np.clip(np.round(nrm * 127), -127, 127).astype(np.int8).tobytes())
    add("uv", np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16).tobytes())
    add("joints", joints.tobytes())
    w = weights / np.maximum(1e-9, weights.sum(1, keepdims=True))
    add("weights", np.clip(np.round(w * 255), 0, 255).astype(np.uint8).tobytes())
    add("idx", idx.tobytes())
    add("ibm", ibm.tobytes())
    for (clip, _), blob in zip(CLIPS.items(), clip_blobs):
        add("clip_" + clip, blob)
    header = {"version": 1, "verts": int(len(pos)), "tris": int(len(idx) // 3),
              "joints": len(names), "names": names, "parent": parent,
              "bindT": bind_t.round(6).tolist(), "bindQ": bind_q.round(6).tolist(),
              "boundsMin": pos.min(0).round(4).tolist(), "boundsMax": pos.max(0).round(4).tolist(),
              "fps": FPS, "clips": clips_meta, "sections": {}}
    # two-pass header for offsets
    for _ in range(2):
        hj = json.dumps(header, separators=(",", ":")).encode()
        off = 12 + len(hj)
        for name, blob in sections:
            off = (off + 3) & ~3
            header["sections"][name] = [off, len(blob)]
            off += len(blob)
    hj = json.dumps(header, separators=(",", ":")).encode()
    out = bytearray(b"GVCH1\0\0\0" + struct.pack("<I", len(hj)) + hj)
    for name, blob in sections:
        while len(out) % 4: out.append(0)
        assert len(out) == header["sections"][name][0], (name, len(out), header["sections"][name])
        out += blob
    path = os.path.join(OUT, "girl-rigged.gvchar")
    open(path, "wb").write(out)
    print("verts", len(pos), "tris", len(idx) // 3, "joints", len(names))
    print(path, len(out), "texture", os.path.getsize(os.path.join(OUT, "girl-rigged.webp")))

if __name__ == "__main__":
    main()
