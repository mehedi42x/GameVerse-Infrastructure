# scripts

Build/check/load/proof scripts for the split GameVerse repos. They run
from this repo in a **sibling layout** — clone the repos side by side:

```
workspace/
  GameVerse-Infrastructure/   <- this repo; run scripts from here
  GameVerse-Backend/          <- backend/, packages/, apps/admin/
  GameVerse-Web/              <- apps/website/ (Studio)
  Gameverse/                  <- games/ (published game packages)
```

Path resolution (no monorepo checkout needed):

| Script reference | Resolves to |
|---|---|
| `../GameVerse-Backend/backend/...`, `../GameVerse-Backend/packages/...` | Backend split repo |
| `../GameVerse-Web/apps/website/...` | Web split repo |
| `../Gameverse/games/...` | Game packages in the main repo |
| `../Gameverse/apps/android/www/...` | **Legacy** Capacitor-era shell (see below) |

Examples:

```sh
node scripts/convert-gvpkg.mjs --all --out-dir /tmp/gvpkg
node scripts/check-farmverse-compat.mjs
node scripts/load/room-load.mjs --players 2 --seconds 1
node --test tests/e2e/security.test.ts tests/performance/room-load.test.ts tests/farmverse-compat.test.ts
```

## Legacy Capacitor-era checks — honest limits

Many `check-*.mjs` / `character-*.mjs` / `perf-*.mjs` scripts and the
character/icon builders read or write
`../Gameverse/apps/android/www/index.html` and its assets. That was the
old Capacitor/WebGL app, deleted from GameVerse-Android on 2026-12-18;
the shipping app is the Kotlin/NDK/Vulkan native app. These scripts are
kept as save-format / asset / regression references for the legacy
shell only — **they are not proof for the native app**, and several
will fail against current game versions until ported to the native
sources or retired. Do not quote them as native verification.

Game-specific generators (`generate-farmverse.mjs`,
`generate-parkour*.mjs`, `generate-egg-heist.mjs`) write into
`../Gameverse/games/...`; run them only when intentionally regenerating
a game package, then re-audit/republish through Studio — never publish
directly from here. Nothing in this folder deploys or touches
production; deployment and secret-setting need the owner's explicit
approval.
