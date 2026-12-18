#!/usr/bin/env python3
"""Validate a GameVerse repo's modular versioning contract.

Usage: check_modules.py [repo-root]   (default: this repo)
Checks modules.json: SemVer per module, deps exist, no cycles,
every module path exists, and the umbrella version matches
package.json when both are present. Exit 1 on any error. Stdlib only.

Canonical copy: GameVerse-Tools/tools/check_modules.py. The generic
copies in GameVerse-Android/-Backend/-Docs/-Infrastructure/-Web are
kept byte-identical; edit here and re-sync. GameVerse-SDK and
GameVerse-Engine intentionally carry repo-specific supersets (CMake /
header version checks) instead.
"""
import json, pathlib, re, sys
root = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent
manifest = json.loads((root / "modules.json").read_text(encoding="utf-8"))
mods = {m["name"]: m for m in manifest["modules"]}
errors = []
if len(mods) != len(manifest["modules"]):
    errors.append("duplicate module name")
for m in manifest["modules"]:
    if not re.fullmatch(r"\d+\.\d+\.\d+", m["version"]):
        errors.append(f"{m['name']}: bad semver {m['version']}")
    for d in m["dependsOn"]:
        if d not in mods: errors.append(f"{m['name']}: unknown dependency {d}")
    if not (root / m["path"]).exists():
        errors.append(f"{m['name']}: path {m['path']} does not exist")
pkg = root / "package.json"
if pkg.exists() and manifest.get("version"):
    v = json.loads(pkg.read_text(encoding="utf-8")).get("version")
    if v != manifest["version"]:
        errors.append(f"package.json version {v} != modules.json {manifest['version']}")
visiting, done = set(), set()
def visit(name):
    if name in done: return
    if name in visiting: errors.append(f"dependency cycle at {name}"); return
    visiting.add(name)
    for d in mods[name]["dependsOn"]:
        if d in mods: visit(d)
    visiting.discard(name); done.add(name)
for n in mods: visit(n)
print("\n".join(errors) if errors else
      f"modules OK: {len(mods)} modules, tags like {next(iter(mods))}/v{next(iter(mods.values()))['version']}")
sys.exit(1 if errors else 0)
