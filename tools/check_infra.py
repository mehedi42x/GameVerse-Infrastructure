#!/usr/bin/env python3
"""Stdlib sanity checks: templates present, no committed secret files,
audit config present. Does not execute workflows."""
import pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
errors = []
for rel in ["templates/workflows/ci.yml", "templates/dependabot.yml",
            "audit/config/audit-config.yml", "scripts/README.md",
            "tests/e2e/security.test.ts"]:
    if not (root / rel).exists(): errors.append(f"missing {rel}")
for p in root.rglob("*"):
    if p.is_file() and (p.name.startswith(".env") and p.name != ".env.example"
                        or p.suffix in {".pem", ".key", ".keystore", ".jks"}):
        errors.append(f"secret-like file committed: {p.relative_to(root)}")
wf = list((root / "templates/workflows").glob("*.yml"))
print("\n".join(errors) if errors else
      f"infra OK: {len(wf)} workflow templates, no secret files")
sys.exit(1 if errors else 0)
