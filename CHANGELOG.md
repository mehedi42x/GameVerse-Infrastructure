# Changelog

Per-module entries; tag `<module>/v<version>` (see docs/VERSIONING.md).

## Unreleased
- scripts/tests now resolve sibling split repos
  (GameVerse-Backend/-Web, Gameverse/games) instead of monorepo-relative
  paths; legacy Capacitor-era checks documented as not native proof.
  FarmVerse compat checker/test updated to current scene shape.
  README cutover status corrected.

## v0.1.0 — 2026-12-17 (initial extraction)
- workflow-templates/v0.1.0, action-templates/v0.1.0 — monorepo
  workflows/actions kept as templates (not live in this repo).
- audit/v0.1.0 — config/policies/schemas/scripts; generated reports
  and audit.db excluded.
- benchmarks/v0.1.0, ops-scripts/v0.1.0, system-tests/v0.1.0.
- CI: manifest/infra checks + Python/Node syntax; deploys nothing.
  Extracted locally; not published.
