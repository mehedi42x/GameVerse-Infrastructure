# GameVerse Deployment

Nothing is deployed yet. This is the runbook for when Cloudflare access is provided.

## Prerequisites (owner-provided)
- Cloudflare account with Pages, Workers, D1, R2, Queues, Realtime SFU enabled
- Email provider for verification/password reset (Phase 1 remainder)
- Turnstile site/secret keys
- Android signing keystore (Phase 9 release build) — never commit it

## Environments
Development, staging and production use **separate** D1 databases, R2 buckets
and secrets. Never point staging at production data.

## Steps
1. `npm install && npm run typecheck && npm test && npm run build:website`
2. Create D1: `npx wrangler d1 create gameverse` (+ staging), put ids in
   `backend/api-worker/wrangler.toml`.
3. Apply migrations: `npx wrangler d1 migrations apply gameverse --remote`
   then seed categories from `database/seed/seed.sql`.
4. Create R2 bucket `gameverse-packages`, queue for package processing (Phase 4).
5. Set Worker secrets (`wrangler secret put ...`), set `ALLOWED_ORIGIN` to the
   website origin, deploy API: `npm --workspace @gameverse/api-worker run deploy`.
6. Deploy website to Pages with `VITE_API_URL` set to the API origin.
7. Verify: `/api/health`, register/login, create draft, discovery list.
8. Rollback: redeploy the previous Worker/Pages version; D1 migrations are
   additive — write a new migration instead of editing applied ones.
