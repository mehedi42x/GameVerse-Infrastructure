# GameVerse Test Report

Local verification on 2026-12-15 (Node 24). Reproduce with:

```bash
npm install
npm test
npm run typecheck
npm run build:website
```

## Results

- **168 tests, 168 pass, 0 fail** across Phases 1–8:
  shared-types/auth 8 · engine 27 · developer studio/SDK/UI 30 ·
  package/asset/upload/queue 35 · runtime/Android 14 ·
  networking/room/multiplayer/load-simulation 22 · voice/chat-safety 17 ·
  admin/security/logic-E2E 15
- Typecheck: all 18 tsconfig projects clean.
- Website production build: succeeds (Vite).
- D1 migrations 0001–0003 apply cleanly to SQLite (27+ tables incl. economy),
  seed categories load.
- API Worker `wrangler deploy --dry-run`: bundles successfully.
- Multiplayer load **simulation** (in-process logic, not live Cloudflare):
  50 players, 1,000 inputs/sec, zero movement violations, max speed within
  the protected run cap, 51st player rejected.

## Not yet tested (honest gaps)

- Live Cloudflare deployment (Pages/Workers/D1/R2/Queues/Durable Objects/SFU)
- Real 50-player network load test, real WebRTC voice
- Android APK on a real device (no JDK/Android SDK in build environment)
- Boy/Girl 3D models/rigs/animation clips (do not exist yet)
- Real-money payments/payouts (no provider configured; needs owner approval)
