#!/usr/bin/env python3
"""Generate CycloneDX SBOM from package-lock.json."""

import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv)>1 else "."
    print(json.dumps(A.generate_sbom(root), indent=2))
