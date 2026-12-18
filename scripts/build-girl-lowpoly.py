#!/usr/bin/env python3
"""Build compact protected Girl asset from owner-supplied lowpoly GLB.

Source: workspace/rigging/character_lowpoly/character_lowpoly_rigged.glb
(GLB 2.0, Tripo3D mesh, locally built 52-joint Mixamo-style finger rig
v3, 10,108 verts / 15,222 tris, T-pose facing +X, Y-up, height ~0.998
centered at origin, no license file supplied).

Clips are retargeted offline from the previous Girl asset (71 joints,
idle/walk/run/sit/prone/crawl; jump pose-blends at runtime, same as
before). Both models share the same normalized bind space (height 1.0,
near-identical joint world positions), so each old joint's world-space
rotation delta from bind is applied to the mapped new joint's bind
world rotation, then converted back to local space. Hip translation
delta is carried over (root motion already stripped in source clips).
Finger joints map 1:1, so fingers keep the clips' natural pose.

The runtime model space has feet at y=0 (old Girl/Boy bounds y 0..1,
scaled x1.85 in game); the source mesh is centered (y -0.499..0.499),
so positions and the root joint are shifted up by -boundsMin.y and
inverse bind matrices adjusted (IBM' = IBM * T(-shift)) to match.

No code from the supplied file is executed; GLB JSON/binary accessors
are parsed only. Output: girl-rigged.bin/.gvchar + girl-rigged.webp
(base color 4096 -> 1024 webp, same treatment as Boy/old Girl;
normal/ORM dropped for mobile fragment cost).
"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(
    "~/workspace/rigging/character_lowpoly/character_lowpoly_rigged.glb")
CLIPSRC = sys.argv[2] if len(sys.argv) > 2 else os.path.expanduser(
    "~/workspace/rigging/character_lowpoly/old-girl-71j-clips.bin")
# Output asset prefix; Boy build reuses this exact pipeline with
# "boy-rigged" (same 52 joint names, same clip source/conventions).
PREFIX = sys.argv[3] if len(sys.argv) > 3 else "girl-rigged"
ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "../Gameverse/apps/android/www/assets")

# New Girl joint -> previous Girl joint (unmapped keep bind pose).
# Spine maps to Spine01 so its world delta includes Waist+Spine01.
MAP = {
    "Hips": "Hip", "Spine": "Spine01", "Chest": "Spine02",
    "Neck": "NeckTwist01", "Head": "Head",
}
for side_n, side_o in (("Left", "L"), ("Right", "R")):
    MAP[f"{side_n}Shoulder"] = f"{side_o}_Clavicle"
    MAP[f"{side_n}Arm"] = f"{side_o}_Upperarm"
    MAP[f"{side_n}ForeArm"] = f"{side_o}_Forearm"
    MAP[f"{side_n}Hand"] = f"{side_o}_Hand"
    for finger in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
        for k in (1, 2, 3):
            MAP[f"{side_n}Hand{finger}{k}"] = f"{side_o}_{finger}{k}"
    MAP[f"{side_n}UpLeg"] = f"{side_o}_Thigh"
    MAP[f"{side_n}Leg"] = f"{side_o}_Calf"
    MAP[f"{side_n}Foot"] = f"{side_o}_Foot"
    MAP[f"{side_n}ToeBase"] = f"{side_o}_ToeBase"

DT = {5126: "f4", 5123: "u2", 5121: "u1", 5125: "u4"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

def acc(g, b, i):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]
    n = NC[a["type"]]; stride = bv.get("byteStride")
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    if stride and stride != np.dtype(DT[a["componentType"]]).itemsize * n:
        raw = np.frombuffer(b, dtype=np.uint8, count=stride * a["count"], offset=off)
        raw = raw.reshape(a["count"], stride)[:, :np.dtype(DT[a["componentType"]]).itemsize * n]
        return raw.copy().view(DT[a["componentType"]]).reshape(-1, n)
    return np.frombuffer(b, dtype=DT[a["componentType"]],
                         count=a["count"] * n, offset=off).reshape(-1, n).copy()

def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([
        aw*bx + ax*bw + ay*bz - az*by,
        aw*by - ax*bz + ay*bw + az*bx,
        aw*bz + ax*by - ay*bx + az*bw,
        aw*bw - ax*bx - ay*by - az*bz])

def qinv(q):
    r = q.copy(); r[:3] *= -1
    return r / max(1e-12, np.dot(q, q))

def qnorm(q):
    return q / max(1e-12, np.linalg.norm(q))

def world_quats(parent, local_q):
    w = [None] * len(parent)
    for i in range(len(parent)):
        w[i] = local_q[i] if parent[i] < 0 else qnorm(qmul(w[parent[i]], local_q[i]))
    return w

def main():
    d = open(SRC, "rb").read()
    if d[:4] != b"glTF":
        raise ValueError("not a GLB")
    clen, _ = struct.unpack("<II", d[12:20])
    g = json.loads(d[20:20 + clen])
    o = 20 + clen
    blen, _ = struct.unpack("<II", d[o:o + 8])
    b = d[o + 8:o + 8 + blen]
    prim = g["meshes"][0]["primitives"][0]
    pos = acc(g, b, prim["attributes"]["POSITION"]).astype(np.float32)
    nrm = acc(g, b, prim["attributes"]["NORMAL"]).astype(np.float32)
    uv = acc(g, b, prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
    joints = acc(g, b, prim["attributes"]["JOINTS_0"]).astype(np.uint8)
    weights = acc(g, b, prim["attributes"]["WEIGHTS_0"]).astype(np.float32)
    idx = acc(g, b, prim["indices"])[:, 0].astype(np.uint16)
    assert len(pos) < 65536, "uint16 index overflow"
    skin = g["skins"][0]; joint_nodes = skin["joints"]
    names = [g["nodes"][j].get("name", "") for j in joint_nodes]
    node_to_joint = {node: i for i, node in enumerate(joint_nodes)}
    parent = [-1] * len(joint_nodes)
    for node_i, node in enumerate(g["nodes"]):
        for child in node.get("children", []):
            if child in node_to_joint and node_i in node_to_joint:
                parent[node_to_joint[child]] = node_to_joint[node_i]
    ibm = acc(g, b, skin["inverseBindMatrices"]).astype(np.float64)
    bind_t = np.array([g["nodes"][j].get("translation", [0, 0, 0])
                       for j in joint_nodes], np.float64)
    bind_q = np.array([g["nodes"][j].get("rotation", [0, 0, 0, 1])
                       for j in joint_nodes], np.float64)
    bind_q = np.array([qnorm(q) for q in bind_q])
    new_world_bind = world_quats(parent, bind_q)

    # Feet to y=0 to match runtime model space (old Girl/Boy y 0..1).
    shift = float(-pos[:, 1].min())
    pos = pos.copy(); pos[:, 1] += shift
    roots = [i for i in range(len(names)) if parent[i] < 0]
    assert len(roots) == 1 and names[roots[0]] == "Hips", roots
    bind_t[roots[0], 1] += shift
    # IBM' = IBM * T(-shift); accessor MAT4 is column-major flat.
    t_inv = np.eye(4); t_inv[1, 3] = -shift
    ibm_m = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)  # to row-major matrices
    ibm_m = ibm_m @ t_inv
    ibm = ibm_m.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32)
    print("y shift", round(shift, 6), "bounds y", float(pos[:, 1].min()),
          float(pos[:, 1].max()))

    # base-color texture only (normal/ORM dropped, same as Boy)
    img = [i for i in g["images"] if i["name"].startswith("Color_")][0]
    bv = g["bufferViews"][img["bufferView"]]
    raw = b[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
    tex = Image.open(io.BytesIO(raw)).convert("RGB")
    print("texture source", tex.size, len(raw), "bytes")
    tex = tex.resize((1024, 1024), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    tex.save(os.path.join(OUT, PREFIX + ".webp"), quality=82, method=6)

    # Previous Girl clips (quantized int16: t*1000, q*32767, 71 joints)
    gd = open(CLIPSRC, "rb").read()
    ghl = struct.unpack("<I", gd[8:12])[0]
    gh = json.loads(gd[12:12 + ghl])
    assert gh["joints"] == 71, "clip source must be previous 71-joint Girl"
    g_names, g_parent = gh["names"], gh["parent"]
    g_bind_t = np.array(gh["bindT"], np.float64)
    g_bind_q = np.array([qnorm(q) for q in np.array(gh["bindQ"], np.float64)])
    old_world_bind = world_quats(g_parent, g_bind_q)
    old_hip = g_names.index("Hip")

    clips_meta, clip_blobs = {}, []
    for clip, meta in gh["clips"].items():
        off, ln = gh["sections"]["clip_" + clip]
        src = np.frombuffer(gd, dtype=np.int16, count=ln // 2,
                            offset=off).reshape(meta["frames"], len(g_names), 7)
        data = np.zeros((meta["frames"], len(names), 7), dtype=np.int16)
        for fi in range(meta["frames"]):
            g_t = src[fi, :, :3].astype(np.float64) / 1000.0
            g_q = np.array([qnorm(q) for q in src[fi, :, 3:].astype(np.float64) / 32767.0])
            g_world = world_quats(g_parent, g_q)
            new_world = [None] * len(names)
            for ji, name in enumerate(names):
                gname = MAP.get(name)
                if gname is None or gname not in g_names:
                    new_world[ji] = new_world_bind[ji]
                else:
                    gi = g_names.index(gname)
                    delta = qmul(g_world[gi], qinv(old_world_bind[gi]))
                    new_world[ji] = qnorm(qmul(delta, new_world_bind[ji]))
            for ji, name in enumerate(names):
                if parent[ji] < 0:
                    local_q = new_world[ji]
                else:
                    local_q = qnorm(qmul(qinv(new_world[parent[ji]]), new_world[ji]))
                tr = bind_t[ji].copy()
                if name == "Hips":
                    tr = tr + (g_t[old_hip] - g_bind_t[old_hip])
                data[fi, ji, :3] = np.clip(np.round(tr * 1000), -32767, 32767)
                data[fi, ji, 3:] = np.clip(np.round(local_q * 32767), -32767, 32767)
        clips_meta[clip] = {"frames": meta["frames"], "duration": meta["duration"]}
        clip_blobs.append(data.tobytes())
        print(clip, meta["frames"], "frames retargeted")

    sections = []
    def add(name, blob):
        sections.append((name, blob))
    add("pos", pos.tobytes())
    add("nrm", np.clip(np.round(nrm * 127), -127, 127).astype(np.int8).tobytes())
    add("uv", np.clip(np.round(uv * 65535), 0, 65535).astype(np.uint16).tobytes())
    add("joints", joints.tobytes())
    w = weights / np.maximum(1e-9, weights.sum(1, keepdims=True))
    add("weights", np.clip(np.round(w * 255), 0, 255).astype(np.uint8).tobytes())
    add("idx", idx.tobytes())
    add("ibm", ibm.tobytes())
    for (clip, _), blob in zip(gh["clips"].items(), clip_blobs):
        add("clip_" + clip, blob)
    header = {"version": 1, "verts": int(len(pos)), "tris": int(len(idx) // 3),
              "joints": len(names), "names": names, "parent": parent,
              "bindT": bind_t.round(6).tolist(), "bindQ": bind_q.round(6).tolist(),
              "boundsMin": pos.min(0).round(4).tolist(),
              "boundsMax": pos.max(0).round(4).tolist(),
              "handJoint": names.index("RightHand"),
              "fps": gh.get("fps", 15), "clips": clips_meta, "sections": {}}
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
        while len(out) % 4:
            out.append(0)
        assert len(out) == header["sections"][name][0]
        out += blob
    for fn in (PREFIX + ".gvchar", PREFIX + ".bin"):
        open(os.path.join(OUT, fn), "wb").write(out)
    print("verts", len(pos), "tris", len(idx) // 3, "joints", len(names))
    print(PREFIX + ".bin", len(out),
          "texture", os.path.getsize(os.path.join(OUT, PREFIX + ".webp")))

if __name__ == "__main__":
    main()
