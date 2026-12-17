# Compatibility — GameVerse Infrastructure

- Templates assume the monorepo layout (`apps/`, `backend/`,
  `packages/`, `engine/`, `native/`, `games/`). Product repos preserve
  those relative paths, so a template usually needs only trigger/path
  and permission trimming when adopted — always reduce to
  `contents: read` unless a release job is explicitly approved.
- `scripts/` and `tests/` import product source by relative path;
  run them in a monorepo/integration checkout. Pin the product repo
  versions under test in the run record.
- Audit tool versions are pinned in `audit/config/tool-versions.yml`;
  bumping a tool is a minor bump here and must re-baseline findings.
- Staging/production runbooks (`docs/GAMEVERSE_STAGING.md`,
  `docs/deployment.md`) are the contract for GameVerse-Backend
  deploys: staging first, separate D1/R2, owner approval for
  production, `zkl-*` resources never touched.
