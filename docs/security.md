# GameVerse Security

Implemented in Phase 1:
- Passwords hashed with PBKDF2-HMAC-SHA256 (210k iterations, per-user salt,
  versioned format). Argon2id is unavailable in the Workers runtime; the
  versioned format allows migration if that changes. Plain-text passwords are
  never stored or logged.
- Sessions are opaque random tokens; only SHA-256 hashes are stored in D1.
  Website cookie is HttpOnly + SameSite=Lax (+ Secure on HTTPS).
- Login rate limiting via `login_attempts` (10 failures / 15 min per email).
- Input validation shared between client and server (`packages/shared-types`);
  server re-validates everything and derives identity from the session.
- Suspended accounts cannot log in. Public discovery returns published games only.
- Game manifest validation rejects protected character/engine asset paths,
  path traversal, and player counts above the room cap.
- Chat messages are length-capped in schema and validation; clients must render
  them as text, never HTML.

Rules for later phases:
- Secrets only in Worker secrets / CI secrets. Never commit `.dev.vars`, tokens,
  SFU secrets, or signing keys. `.gitignore` covers env files and APK/AAB.
- Developer scripts run sandboxed with capability APIs; never in a privileged Worker.
- Server-authoritative movement/chat/voice-subscription decisions.
- Uploads: type/size limits, async validation, immutable R2 objects, publish
  only after validation passes.
- Child safety: stricter communication defaults for younger users, block/report,
  moderation queue, audit logs (Phases 7–8).
