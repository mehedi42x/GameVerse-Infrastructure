#!/usr/bin/env python3
"""Evaluate gates from report.json; exit 1 on blocking FAIL."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    report = json.loads(Path(sys.argv[1]).read_text())
    gates, overall = A.evaluate_gates(report["findings"], report.get("jobs"))
    print(json.dumps({"overall": overall, "gates": gates}, indent=2))
    raise SystemExit(1 if overall == "FAIL" else 0)
