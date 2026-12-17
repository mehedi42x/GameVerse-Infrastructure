#!/usr/bin/env python3
"""Build compact protected Boy asset from owner-supplied lowpoly GLB.

Source: workspace/rigging/boy_character_lowpoly/boy_character_lowpoly_rigged.glb
(GLB 2.0, Tripo3D mesh, locally built 52-joint Mixamo-style finger rig,
9,502 verts / 14,765 tris, T-pose facing +X, Y-up, height ~0.998
centered at origin, no license file supplied; full-body audit: seam
gap 0 in 38 poses + 48 walk phases, see RIG_NOTES.md beside source).

Identical joint names/hierarchy, bind space and conventions to the new
Girl, so this reuses scripts/build-girl-lowpoly.py unchanged: clips
retargeted offline from the previous Girl asset (71 joints,
idle/walk/run/sit/prone/crawl; jump pose-blends at runtime), feet
shifted to y=0, base color 4096 -> 1024 webp (normal/ORM dropped).
Output: boy-rigged.bin/.gvchar + boy-rigged.webp.
"""
import os, runpy, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser(
    "~/workspace/rigging/boy_character_lowpoly/boy_character_lowpoly_rigged.glb")
CLIPSRC = sys.argv[2] if len(sys.argv) > 2 else os.path.expanduser(
    "~/workspace/rigging/character_lowpoly/old-girl-71j-clips.bin")

sys.argv = [os.path.join(HERE, "build-girl-lowpoly.py"), SRC, CLIPSRC, "boy-rigged"]
runpy.run_path(sys.argv[0], run_name="__main__")
