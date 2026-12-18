#!/usr/bin/env python3

"""Validate audit/config/*.yml parse + required keys. Exit 1 on error."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); import audit_lib as A
REQUIRED = {"audit-config.yml": ["project","cpp_standard","analyzers","modes"],
  "tool-versions.yml": ["tools"], "severity-policy.yml": ["severities"],
  "gate-policy.yml": ["gates"], "platform-matrix.yml": ["platforms"],
  "retention-policy.yml": ["retention"]}
def main(root="."):
    base = Path(root)/"audit/config"; errors = []
    for name, keys in REQUIRED.items():
        p = base/name
        if not p.exists(): errors.append(f"missing {name}"); continue
        try: cfg = A.load_yaml(p)
        except Exception as e: errors.append(f"{name}: {e}"); continue
        for k in keys:
            if k not in cfg: errors.append(f"{name}: missing key {k}")
    for p in sorted((Path(root)/"audit/policies").glob("*.yml")):
        try: A.load_yaml(p)
        except Exception as e: errors.append(f"{p.name}: {e}")
    print("\n".join(errors) if errors else "audit config OK")
    return 1 if errors else 0
if __name__ == "__main__": raise SystemExit(main(sys.argv[1] if len(sys.argv)>1 else "."))
