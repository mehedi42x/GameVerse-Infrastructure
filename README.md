# GameVerse Infrastructure

Cross-cutting infrastructure for the GameVerse repos: CI workflow and
action **templates**, the audit toolchain configuration, benchmarks,
operations/check scripts, system (e2e/performance/security) tests, and
deployment/staging/security runbooks. This repo deploys nothing by
itself and holds no secrets.


> **Source of truth (cutover done):** the split `GameVerse-*` repos are
> the source for their areas; deploy sources were repointed to them
> (verified 2026-12-17). The main `Gameverse` repo holds only
> docs/games/packages/scripts (pre-split tree at tag `monorepo-final`)
> and is not the live runtime or shipping source. Local edits in this
> checkout are not uploaded or deployed until the owner approves a
> publish; production deployment always needs that explicit approval.

## Modules (use only what you need)

Each module is versioned separately (SemVer + `<module>/v<version>`
tag; `modules.json`, `docs/VERSIONING.md`).

| Module | Path | What it does |
|---|---|---|
| workflow-templates | `templates/workflows/` | CI/APK/C++/Kotlin/security/audit workflows, as templates |
| action-templates | `templates/actions/` | Composite audit actions used by the templates |
| audit | `audit/` | Audit config, policies, schemas, scripts (generated reports excluded) |
| benchmarks | `benchmarks/` | Engine/memory/serialization/concurrency benchmarks |
| ops-scripts | `scripts/` | Build/check/load/proof scripts (sibling split-repo layout, see `scripts/README.md`) |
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

Extracted from the GameVerse monorepo (2026-12-17); cutover is done
and this split repo is the infrastructure source (see banner above).
`scripts/` and `tests/` resolve the sibling split repos
(`../GameVerse-Backend`, `../GameVerse-Web`, `../Gameverse/games`) —
clone the repos side by side; see `scripts/README.md` for the layout
and for the legacy Capacitor-era checks, which target the deleted
`apps/android/www` shell and are not proof for the native app. The source auditor itself lives only in its separate
auditor repo; this repo holds its flow/runbook and audit tooling
config. Production deployment and secret-setting always need the
owner's explicit approval; never touch `zkl-*` Cloudflare resources.
