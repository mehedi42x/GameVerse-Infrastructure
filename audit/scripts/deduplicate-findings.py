#!/usr/bin/env python3
"""Dedupe findings JSON (list) by fingerprint, keeping evidence."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    data = json.loads(Path(sys.argv[1]).read_text())
    items = data["findings"] if isinstance(data, dict) else data
    print(json.dumps(A.dedupe(items), indent=2))
