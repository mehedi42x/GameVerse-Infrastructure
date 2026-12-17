#!/usr/bin/env python3
"""Regenerate HTML+Markdown reports from report.json."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    p = Path(sys.argv[1]); report = json.loads(p.read_text())
    p.with_suffix(".html").write_text(A.to_html(report["run"], report["findings"], report["gates"]))
    p.with_suffix(".md").write_text(A.to_markdown(report["run"], report["findings"], report["gates"]))
    print("wrote", p.with_suffix(".html"), p.with_suffix(".md"))
