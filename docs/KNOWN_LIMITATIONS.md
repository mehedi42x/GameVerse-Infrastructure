# Known Limitations

Honest status as of Phase 1. See TASKS.md for the full checklist.

- Only Phase 1 foundation exists: monorepo, shared validation, D1 schema,
  auth/profile/game-draft API, website shell. Everything else (engine,
  editor, publishing pipeline, Android app, multiplayer, voice, admin) is
  **not implemented yet**; those folders contain README status notes only.
- No Cloudflare resources exist yet, so nothing is deployed and there is no
  live website/API URL. `wrangler.toml` contains a placeholder D1 id.
- Email verification and password reset need an email provider; the
  forgot-password page says so instead of pretending to work.
- No APK exists. The build environment has no Java/Android SDK yet, and a
  release build additionally needs the owner's signing credentials.
- Boy/Girl 3D models, rigs and animations do not exist yet (Phase 2). No
  placeholder assets are claimed as final.
- 50 players/room is a target, not a tested claim (Phase 6 load tests).
- Password hashing is PBKDF2-HMAC-SHA256 because Argon2id is not available in
  Cloudflare Workers; format is versioned for future migration.
