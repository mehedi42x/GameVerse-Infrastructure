#!/usr/bin/env python3
"""Compare report.json findings against baseline manifest."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    report = json.loads(Path(sys.argv[1]).read_text())
    base = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv)>2 else {}
    findings, fixed = A.compare_baseline(report["findings"],
        base.get("fingerprints", []), full_audit=len(sys.argv)>3)
    print(json.dumps({"new": [f["fingerprint"] for f in findings if f["status"]=="new"],
      "existing": sum(1 for f in findings if f["status"]=="existing"),
      "fixed": fixed}, indent=2))
