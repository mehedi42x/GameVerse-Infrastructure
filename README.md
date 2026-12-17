# GameVerse Infrastructure

Cross-cutting infrastructure for the GameVerse repos: CI workflow and
action **templates**, the audit toolchain configuration, benchmarks,
operations/check scripts, system (e2e/performance/security) tests, and
deployment/staging/security runbooks. This repo deploys nothing by
itself and holds no secrets.

## Modules (use only what you need)

Each module is versioned separately (SemVer + `<module>/v<version>`
tag; `modules.json`, `docs/VERSIONING.md`).

| Module | Path | What it does |
|---|---|---|
| workflow-templates | `templates/workflows/` | Monorepo CI/APK/C++/Kotlin/security/audit workflows, as templates |
| action-templates | `templates/actions/` | Composite audit actions used by the templates |
| audit | `audit/` | Audit config, policies, schemas, scripts (generated reports excluded) |
| benchmarks | `benchmarks/` | Engine/memory/serialization/concurrency benchmarks |
| ops-scripts | `scripts/` | Build/check/load/proof scripts (monorepo-relative paths) |
| system-tests | `tests/` | e2e security, performance, FarmVerse compat contract tests |
| docs | `docs/` | Deployment, staging, auditor flow, security runbooks |

Workflow files live under `templates/` on purpose: copied verbatim
into `.github/workflows/` of this repo they would trigger against
source that lives in the product repos. Each product repo carries its
own adapted, least-privilege `ci.yml` (contents: read, no deploy, no
release publish); templates here are the reference to adapt from.
`templates/dependabot.yml` and `templates/CODEOWNERS` likewise.

## Validate

```sh
python3 tools/check_modules.py
python3 tools/check_infra.py
python3 -m compileall -q audit/scripts tools
for f in scripts/*.mjs; do node --check "$f"; done
```

## Status / honest limits

Extracted from the GameVerse monorepo (2026-12-17). `scripts/` and
`tests/` keep monorepo-relative imports: they run in a monorepo or
integration checkout with the product repos side by side, not from
this repo alone. The source auditor itself lives only in its separate
auditor repo; this repo holds its flow/runbook and audit tooling
config. Production deployment and secret-setting always need the
owner's explicit approval; never touch `zkl-*` Cloudflare resources.
