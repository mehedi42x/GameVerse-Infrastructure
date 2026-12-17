# GameVerse staging environment

Status: **config + runbook only. No staging resources have been created
and no staging deploy has been done.** The owner runs the steps below
when ready. Nothing here touches production, and the existing
Cloudflare `zkl-*` resources must never be touched.

Staging is a separate Worker (`gameverse-api-staging`) with its own D1
database and R2 bucket, so test accounts/games/saves can never mix with
production data. Config lives in `backend/api-worker/wrangler.toml`
under `[env.staging]`; bindings are not inherited between Wrangler
environments, which is why staging redeclares vars and (commented, with
TODO placeholders) its D1/R2/Durable Object bindings.

## 1. Create staging resources (owner, one time)

From `backend/api-worker/` with Wrangler logged in to the GameVerse
Cloudflare account:

```sh
wrangler d1 create gameverse-staging
wrangler r2 bucket create gameverse-packages-staging
```

`d1 create` prints a `database_id`. Do **not** reuse the production
database (`gameverse`) or bucket (`gameverse-packages`).

## 2. Fill in `wrangler.toml` `[env.staging]`

- Replace `ALLOWED_ORIGIN = "https://staging.example.com"` with the real
  staging website origin.
- Uncomment `[[env.staging.d1_databases]]` and paste the staging
  `database_id` over `TODO_OWNER_STAGING_D1_ID`.
- Uncomment `[[env.staging.r2_buckets]]`.
- Uncomment the Durable Object binding + migration so staging rooms are
  separate from production rooms.
- Keep `EMAIL_ENABLED` / `CAPTCHA_ENABLED` at `"false"` unless staging
  is deliberately testing email/captcha with real provider config.

Do not deploy `--env staging` before the bindings are uncommented —
the Worker would have no `DB` binding.

## 3. Apply migrations to the staging database only

```sh
cd backend/api-worker
wrangler d1 migrations apply DB --env staging --remote
```

This applies `database/migrations/*.sql` (through the latest, e.g.
`0018_farm_daily_decorations.sql`) to `gameverse-staging` only. The
`--env staging` flag is what keeps this off production — double-check
it before pressing enter. Migrations are additive; never edit an
already-applied migration file.

## 4. Secrets (only if enabling email/captcha on staging)

Secrets are per environment and never committed:

```sh
wrangler secret put EMAIL_API_KEY --env staging        # if EMAIL_ENABLED="true"
wrangler secret put CAPTCHA_SECRET_KEY --env staging   # if CAPTCHA_ENABLED="true"
```

Email also needs vars `EMAIL_PROVIDER`, `EMAIL_API_URL` (https endpoint
accepting `POST {from,to,subject,text}` with a Bearer key) and
`EMAIL_FROM` in `[env.staging.vars]`. See
`backend/api-worker/src/email-captcha.ts`.

## 5. Deploy staging

```sh
cd backend/api-worker
wrangler deploy --env staging
```

This deploys only `gameverse-api-staging`. A plain `wrangler deploy`
(no `--env`) is production — do not run it as part of staging work.

## 6. Smoke tests (staging URL from the deploy output)

```sh
BASE=https://gameverse-api-staging.<account>.workers.dev

curl "$BASE/api/health"
# {"ok":true,"service":"gameverse-api",...}

curl "$BASE/api/auth/email-captcha/status"
# {"ok":true,"email":{"enabled":false,"provider":null},
#  "captcha":{"enabled":false,"provider":null}}   (unless deliberately enabled)

# Register a throwaway staging-only account, then check /api/me,
# developer enablement, game create/deploy/publish, package download,
# farm state/daily-tasks, and asset upload/download with that account.
curl -X POST "$BASE/api/auth/register" -H 'content-type: application/json' \
  -d '{"email":"staging-test@example.com","username":"StagingTest","password":"<staging-only-password>"}'
```

Checklist:

- [ ] `/api/health` ok; email/captcha status honest (`enabled:false`
      unless configured).
- [ ] Register/login work; login does not require captcha.
- [ ] Create + deploy + publish a test game; package manifest/download
      work; asset upload + `assetRefs` deploy + asset download verify
      (`x-content-sha256` matches the bytes).
- [ ] Farm: state loads, plant/water, `GET .../farm/daily-tasks`,
      decoration buy/place via `POST .../farm/action`.
- [ ] Confirm the staging D1 has only staging test data and production
      was not written to.

## 7. Rollback / teardown

- Bad staging deploy: `wrangler rollback --env staging`, or redeploy a
  known-good commit with `wrangler deploy --env staging`.
- Staging data is disposable: it can be wiped by deleting and
  recreating `gameverse-staging` / `gameverse-packages-staging` and
  re-running steps 3–5. Never do this to production resources.

## Honest limits

- No staging deploy, migration, or smoke test has been run yet — this
  document is the runbook for the owner to do it.
- Email/captcha stay disabled until the owner configures a real
  provider; the generic email HTTP shape may need adapting to the
  chosen provider's API.
- Payments remain disabled everywhere until the owner explicitly
  approves a verified provider.
