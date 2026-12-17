#!/usr/bin/env python3
"""Normalize SARIF results into the unified finding schema."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
def normalize_sarif(data):
    out = []
    for run in data.get("runs", []):
        tool = run.get("tool",{}).get("driver",{}).get("name","external")
        for r in run.get("results", []):
            loc = (r.get("locations") or [{}])[0].get("physicalLocation", {})
            out.append(A.finding(tool, r.get("ruleId","unknown"),
              (r.get("message") or {}).get("text","finding")[:160],
              r.get("level","warning"), "security",
              loc.get("artifactLocation",{}).get("uri",""),
              loc.get("region",{}).get("startLine",0)))
    return out
if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text())
    print(json.dumps(normalize_sarif(data), indent=2))
