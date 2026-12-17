#!/usr/bin/env python3
"""Validate modules.json: SemVer, existing paths/deps, no cycles, and
umbrella version matches package.json when present. Stdlib only."""
import json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
manifest = json.loads((root / "modules.json").read_text())
mods = {m["name"]: m for m in manifest["modules"]}
errors = []
for m in manifest["modules"]:
    if not re.fullmatch(r"\d+\.\d+\.\d+", m["version"]):
        errors.append(f"{m['name']}: bad semver {m['version']}")
    for d in m["dependsOn"]:
        if d not in mods: errors.append(f"{m['name']}: unknown dependency {d}")
    if not (root / m["path"]).exists():
        errors.append(f"{m['name']}: path {m['path']} does not exist")
pkg = root / "package.json"
if pkg.exists():
    v = json.loads(pkg.read_text()).get("version")
    if v != manifest["version"]:
        errors.append(f"package.json version {v} != modules.json {manifest['version']}")
visiting, done = set(), set()
def visit(n):
    if n in done: return
    if n in visiting: errors.append(f"dependency cycle at {n}"); return
    visiting.add(n)
    for d in mods[n]["dependsOn"]:
        if d in mods: visit(d)
    visiting.discard(n); done.add(n)
for n in mods: visit(n)
print("\n".join(errors) if errors else
      f"modules OK: {len(mods)} modules, {manifest['repo']} {manifest['version']}")
sys.exit(1 if errors else 0)
