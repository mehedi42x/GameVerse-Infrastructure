#!/usr/bin/env python3
"""Verify sha256 of artifacts listed in a JSON manifest [{path,sha256}]."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    bad = []
    for item in json.loads(Path(sys.argv[1]).read_text()):
        actual = A.sha256_file(item["path"])
        if actual != item["sha256"]: bad.append(item["path"])
    print("MISMATCH: "+", ".join(bad) if bad else "artifacts OK")
    raise SystemExit(1 if bad else 0)
