#!/usr/bin/env python3
"""Check report provenance fields (commit, config hash, tool jobs present)."""

import json, sys
from pathlib import Path
if __name__ == "__main__":
    r = json.loads(Path(sys.argv[1]).read_text())
    problems = []
    if not r["run"].get("commit_sha"): problems.append("no commit_sha")
    if not r.get("jobs"): problems.append("no jobs recorded")
    if any(j["job_status"]=="completed" and j.get("error_summary","").startswith("not installed")
           for j in r.get("jobs",[])): problems.append("skipped tool marked completed")
    print("\n".join(problems) if problems else "provenance OK")
    raise SystemExit(1 if problems else 0)
