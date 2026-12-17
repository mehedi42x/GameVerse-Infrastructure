# GameVerse Auditor Flow (separate repo)

Developer-submitted source is audited in a **separate GitHub repo**,
`mehedi42x/GameVerse-Auditor`, never in the main `mehedi42x/Gameverse` repo.
The workflow downloads an untrusted archive and builds untrusted CMake/C++
code, so it must run somewhere with no production secrets and a
read-only token. The only secret in the auditor repo is
`AUDITOR_CALLBACK_SECRET`, and it is injected only into the final callback
step, after all untrusted code has finished running.

## Files

In the main repo these are **source only** — the workflow is deliberately
NOT in the main repo's `.github/workflows/`:

| Main repo (source) | Auditor repo (uploaded as) | Required? |
|---|---|---|
| `audit/workflows/audit-source.yml` | `.github/workflows/audit-source.yml` | yes |
| `audit/scripts/audit-source.py` | `audit/scripts/audit-source.py` (or `scripts/audit-source.py`) | yes |
| `audit/scripts/run-audit.py` + `audit/scripts/audit_lib.py` | same paths | optional — if present, used as the custom scanner; else built-in rules in `audit-source.py` run |
| `audit/yara/rules/gameverse.yar` | same path | optional — else a fallback ruleset is generated |
| `audit/tests/test_audit_source.py` | anywhere | optional (self-test) |

`audit-source.py` is Python 3.10+ **stdlib only** and self-contained, so
the auditor repo works with just the workflow + that one script.

## Setup (one time, manual)

1. Create repo `mehedi42x/GameVerse-Auditor` (private recommended).
2. Upload the files above at the stated paths.
3. Repo Settings → Secrets and variables → Actions: add
   `AUDITOR_CALLBACK_SECRET` with the same value the GameVerse backend
   expects in the `x-auditor-secret` header. Without it the callback is
   honestly skipped and the report is only a workflow artifact.
4. Keep the auditor repo free of any other secrets, deploy keys, or
   write-capable tokens. Do not add `pull_request_target` workflows.

## Studio submission (website)

GameVerse Studio (`apps/website/src/studio.tsx`, audit panel under the
code editor) offers two ways to submit source for the selected game.
Both are owner + developer only, use the normal session token, and hit
the same endpoint:

```http
POST /api/developer/games/:id/audit/submit
{ "sourceUrl": "https://github.com/owner/repo/archive/refs/heads/main.zip" }
```
```http
POST /api/developer/games/:id/audit/submit
{ "archiveBase64": "<base64 of the raw .zip/.tar.gz bytes>",
  "archiveName": "source.zip" }
```

- **URL submit** (existing): https only, host allowlist `github.com` /
  `codeload.github.com` / `raw.githubusercontent.com`, enforced in the
  client and again on the backend (`validateAuditSourceUrl`).
- **Archive upload** (Studio client): file input accepts `.zip` and
  `.tar.gz` only, capped at **10 MB on the client** before base64
  encoding; the client also checks magic bytes (zip `PK\x03\x04` /
  `PK\x05\x06`, gzip `\x1f\x8b`) so a renamed file is rejected before
  upload. The client cap is UX only — the backend re-validates decoded
  size (10 MiB), strict base64, magic bytes and extension agreement
  (`decodeAuditArchive`), stores the archive in private R2 (PACKAGES,
  migration 0021), and hands the workflow a backend download URL with a
  short-lived HMAC token as `source_url` — never a public/signed R2
  URL, and the R2 key is never exposed in API views. The workflow
  itself still only ever downloads an https archive (50 MB cap there).
  Job/report views expose `sourceKind`, `sourceName`, `sourceFormat`,
  `sourceSizeBytes`, `sourceSha256`, `hasArchive`.
- **Honest disabled state**: while `GITHUB_AUDITOR_TOKEN` /
  `AUDITOR_CALLBACK_SECRET` are unset, responses carry
  `enabled: false` and jobs are `queued_disabled`. Studio shows a
  warning banner and per-job wording that the submission was recorded
  but **not audited** — never a pass. `GET /api/developer/audit/status`
  and the reports list both expose `enabled`.
- **Progress UI**: stages (Submitted → Queued → Auditor running →
  Report) are derived only from the job status
  (`queued_disabled|queued|dispatched|dispatch_failed|running|
  completed|failed`) plus the `tools[]` array from the callback; there
  is no live per-stage feed, so tool detail appears when the callback
  lands. Studio polls the reports list every 15 s while a job is
  queued/dispatched/running and stops at a terminal status.
- **Report detail**: severity-count chips (report `severityCounts` when
  sent, else counted from `findings[]`), per-tool status chips
  (completed/skipped/failed + finding counts + reason), and a findings
  list (severity, title, `file_path:start_line`, tool/rule, detail).
  All values render as plain text, never HTML. Skipped/failed tools are
  called out as "not a full pass" when no verdict is present; a
  completed audit with zero findings is worded as "nothing blocking
  found", not "safe".

## Trigger

The backend (or a human) dispatches the workflow:

```http
POST https://api.github.com/repos/mehedi42x/GameVerse-Auditor/actions/workflows/audit-source.yml/dispatches
{ "ref": "main",
  "inputs": { "source_url": "https://…/source.zip?sig=…",
              "job_id": "<gameverse audit job id>",
              "callback_url": "https://…/api/audit/callback" } }
```

Inputs: `source_url` (required, https archive), `job_id` (required),
`callback_url` (optional; empty = artifact only). Inputs are passed to
steps via `env:`, never interpolated into shell, and URLs are never
echoed — signed-URL query strings are stripped before anything is logged
or written to a report.

## Pipeline

Job timeout 60 min, `permissions: contents: read`, checkout with
`persist-credentials: false`, one run per `job_id` (concurrency group,
no cancel-in-progress).

1. **Download + safe extract** (`audit-source.py download-extract`)
   - https only, including redirects; no embedded credentials.
   - 50 MB cap enforced while streaming (not just `Content-Length`).
   - zip/tar(.gz/.bz2/.xz) members are all validated **before** anything
     is extracted. Rejected: `..` traversal, absolute/drive paths,
     backslash paths, symlinks/hardlinks, device/fifo members, encrypted
     zip members, duplicate paths, executable extensions
     (exe/dll/so/dylib/apk/aab/ipa/sh/bat/cmd/ps1/com/msi/deb/rpm/elf/bin/
     jar/dex), executable or setuid/setgid permission bits, members
     > 50 MB, > 10,000 members, > 200 MB total extracted.
   - If anything is rejected, **nothing is extracted**, every rejection
     becomes a critical finding, and the verdict is `FAIL`.
2. **Install tools** — apt: cppcheck, clang-tidy, clamav (+freshclam),
   yara, cmake, ninja, build-essential. Pinned release binaries with
   checksum verification against the release checksums file: gitleaks
   8.24.3, osv-scanner 2.2.3, trivy 0.65.0. Pins live in the workflow env
   vars; review/update them regularly and verify on the first real run —
   if a pin or asset name is wrong, that install step fails visibly and
   the tool is recorded `skipped`, never passed.
3. **Scanners** — each step is `continue-on-error`, has its own timeout,
   and records `completed` / `skipped` / `failed` (+ exit code, version,
   reason) via `audit-source.py record-tool`. Exit codes that mean
   "findings" are accepted as completed (gitleaks 1, osv-scanner 1,
   clamav 1, run-audit.py 1, clang-tidy 1 = compile errors); osv-scanner
   128 = no dependency manifests → `skipped`. A missing binary is
   `skipped`, a crash/no-output is `failed`.
   - custom: `run-audit.py` if present in the auditor repo, else the
     built-in rules (secrets, unsafe C/C++, CMake, shell-pipe, workflow
     triggers). Note run-audit.py's C++ rules scan `native/` + `games/`
     layouts; generic layouts are covered by cppcheck/clang-tidy.
   - cppcheck (XML), clang-tidy (bugprone/clang-analyzer/performance/
     portability, no compilation database, first 100 C/C++ files),
     gitleaks (`--no-git --redact`), osv-scanner, trivy
     (vuln+secret+misconfig), clamav, yara.
4. **Build** — if a `CMakeLists.txt` exists (max depth 3): cmake + ninja
   configure/build with timeouts. This executes untrusted CMake/compiler
   code on the ephemeral runner (the reason for the separate repo).
   Built binaries and tests are **never executed** (no ctest).
   No CMakeLists → `skipped`; build error → `failed`.
5. **Report** — `report.json`, `report.md`, `report.sarif` generated from
   normalized findings (deduplicated by fingerprint, severity counts,
   per-tool status table). Secret values from gitleaks/trivy/built-in
   scans are never copied into findings. `report.md` also goes to the
   workflow step summary.
6. **Callback** — POSTs the report payload (below) to `callback_url`
   with header `x-auditor-secret: $AUDITOR_CALLBACK_SECRET`.
   Empty `callback_url` or unset secret → honest `skipped` (exit 0,
   reason logged). Non-https callback → refused. A failed POST fails
   the step visibly; the artifact upload still runs.
7. **Artifact** — `audit-report` (30 days): report files +
   `callback-status.json` + per-tool `*.status.json`. Raw tool outputs
   are deliberately **not** uploaded: raw gitleaks/trivy JSON can contain
   secret values.

## Verdict

- `FAIL` — archive rejected/download failed, or any critical/high finding.
- `INCOMPLETE` — no blocking finding, but at least one tool/build was
  `skipped` or `failed`. This is **not** a pass; the backend must not
  publish on `INCOMPLETE` without a human decision or a re-run.
- `PASS` — every recorded tool completed and no critical/high finding.
  Medium/low/info findings may still exist and are listed.

## Callback payload

```json
{
  "job_id": "…", "verdict": "PASS|FAIL|INCOMPLETE",
  "generated_at": "…", "severity_counts": {"critical": 0, "high": 0, "…": 0},
  "finding_count": 0,
  "archive": {"status": "extracted|rejected|failed", "format": "zip",
              "files": 0, "archive_sha256": "…", "rejected": []},
  "tools": [{"name": "cppcheck", "status": "completed|skipped|failed",
             "exit_code": 0, "reason": "", "version": "", "finding_count": 0}],
  "findings": [{"tool": "…", "rule_id": "…", "title": "…",
                "severity": "…", "category": "…", "file_path": "…",
                "start_line": 0, "fingerprint": "…"}],
  "report": { "…full report.json…" }
}
```

Backend verifies the callback (HMAC `x-auditor-signature` +
`x-auditor-timestamp` when present, else legacy `x-auditor-secret`,
constant-time compare, replay nonce/fingerprint claims), matches
`job_id` to an audit job, and treats the payload as untrusted input
(finding titles/paths come from developer source). Terminal jobs are
immutable: a late callback with a different status is ignored, so a
completed PASS can never be downgraded after the fact.

## Publish gate (migration 0022)

The auditor is no longer advisory for new versions:

1. Developer deploys a version (`in_review`), then submits source for
   audit **bound to that version** (`versionId` in the submit body;
   Studio has a version selector). The backend snapshots the version
   content hash (SHA-256 of stored `scene_json`) on the audit job.
   Unbound submissions stay advisory and cannot publish anything.
2. The callback verdict is persisted (`audit_reports.verdict`) and
   server-recomputed: PASS is downgraded to FAIL with critical/high
   findings, to INCOMPLETE with skipped/failed tools, and running
   callbacks carry no verdict.
3. `POST /api/developer/games/:id/publish` for a never-published
   version requires a completed PASS audit bound to that version +
   hash (else `409 audit_pass_required`) and only queues a
   `publish_reviews` row (`202 pending_admin_approval`) — it does not
   publish. Re-requests return the same pending review.
4. Admin queue: `GET /api/admin/publish-reviews`, detail with the
   audit report, `POST .../:id/approve` (re-validates game/version
   state, content hash, bound PASS audit, C scan and asset refs, then
   publishes atomically) and `POST .../:id/reject` with a note the
   developer reads via `GET /api/developer/games/:id/publish-reviews`
   and a notification. Admins can also read any audit job/report via
   `GET /api/admin/audit-jobs[/:jobId]`; developers read only their own.
5. Versions already published/superseded (approved through the gate
   or live before it) keep owner republish/rollback with hash
   re-check. Admin takedown/restore is unchanged.
6. Rollout: apply migration 0022 **before** deploying the Worker with
   the gate. Without it, new-version publish requests fail closed
   (`503`, nothing published) and version-bound audit submits are
   refused; already-published games keep serving. An admin who is
   also the developer can approve their own game (the platform owner
   is both); the approval is audit-logged as self-approval.

## Local use / tests

```bash
python3 audit/tests/test_audit_source.py          # 24 unit tests
python3 audit/scripts/audit-source.py audit-local --root <dir> --out-dir <out>
# audit-local runs built-in rules only; external tools are recorded
# skipped, so its verdict is INCOMPLETE (or FAIL), never a fake PASS.
```

## Honest limitations

- Archive upload needs migration 0021 applied and the PACKAGES R2
  binding live; until then the backend cannot store archives and Studio
  surfaces the server rejection as "nothing was queued" — it does not
  fake a queued job. The Studio client cap (10 MB, .zip/.tar.gz only)
  is stricter than the backend decoder, which also recognises
  tar/tar.bz2/tar.xz magic bytes.
- Not yet run on GitHub: pinned binary versions/asset names, apt package
  names, freshclam, and each tool's CLI flags are as documented upstream
  but must be verified on the first real dispatch. Failures degrade to
  `skipped`/`failed` + `INCOMPLETE`, not silent passes.
- Actions are tag-pinned (`actions/checkout@v4`, `setup-python@v5`,
  `upload-artifact@v4`, matching the main repo), not SHA-pinned yet.
- Checksum files come from the same GitHub release as the binaries
  (integrity against corruption, not a separate trust root).
- clang-tidy runs without a compilation database, so results are partial
  for projects needing include paths/defines.
- YARA/custom rules are heuristics — a match is not proof of malice.
- No dynamic analysis: binaries/tests from the archive are never run.
- A `PASS` means "these tools found nothing blocking", not "safe".
