#!/usr/bin/env python3

"""Detect project layout: C++ sources, CMake, workflows, wasm, deps."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
def detect(root="."):
    root = Path(root)
    return {"cpp_sources": len(list(A.iter_files(root/"native", {".cpp",".hpp",".h"}))),
      "cmake": str(root/"native/CMakeLists.txt"),
      "compile_commands_expected": "native/build/compile_commands.json (CMAKE_EXPORT_COMPILE_COMMANDS=ON)",
      "workflows": sorted(p.name for p in (root/".github/workflows").glob("*.yml")),
      "wasm_modules": [str(p) for p in A.iter_files(root, {".wasm"})],
      "fuzz_targets": sorted(p.name for p in (root/"native/fuzz").glob("*.cpp")),
      "node_lockfile": (root/"package-lock.json").exists()}
if __name__ == "__main__":
    print(json.dumps(detect(sys.argv[1] if len(sys.argv)>1 else "."), indent=2))
