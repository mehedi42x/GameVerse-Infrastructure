#!/usr/bin/env python3
"""Collect analyzer outputs (SARIF/JSON) from a directory into one JSON."""

import json, sys
from pathlib import Path
def collect(d):
    out = []
    for p in sorted(Path(d).rglob("*")):
        if p.suffix in (".sarif", ".json") and p.stat().st_size < 20_000_000:
            try: out.append({"file": str(p), "data": json.loads(p.read_text())})
            except ValueError: out.append({"file": str(p), "error": "malformed JSON/SARIF"})
    return out
if __name__ == "__main__":
    print(json.dumps(collect(sys.argv[1] if len(sys.argv)>1 else "audit/reports"), indent=2)[:8000])
