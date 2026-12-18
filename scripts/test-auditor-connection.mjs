#!/usr/bin/env node
/**
 * Auditor connection test — verifies GitHub App (or legacy token) auth
 * against the GameVerse-Auditor repo WITHOUT dispatching anything,
 * unless --dispatch-test is given explicitly.
 *
 * Env (same names as the Worker; see backend/api-worker/src/auditor.ts
 * AUDITOR_ENV_VARS). Secret VALUES are never printed.
 *   GitHub App:  GITHUB_AUDITOR_APP_ID, GITHUB_AUDITOR_INSTALLATION_ID,
 *                GITHUB_AUDITOR_APP_PRIVATE_KEY (PEM, \n escapes ok)
 *   Legacy:      GITHUB_AUDITOR_TOKEN
 *   Required:    AUDITOR_CALLBACK_SECRET (presence checked only)
 *   Optional:    GITHUB_AUDITOR_REPO (default mehedi42x/GameVerse-Auditor)
 *                GITHUB_AUDITOR_WORKFLOW (default audit-source.yml)
 *                GITHUB_AUDITOR_REF (default main)
 *                AUDITOR_POLICY_VERSION (default 1)
 *                AUDITOR_CALLBACK_URL / AUDITOR_API_BASE_URL
 *                  (if set, GET <base>/api/developer/audit/status)
 *   --dispatch-test additionally needs AUDITOR_TEST_SOURCE_URL and
 *   AUDITOR_CALLBACK_URL; it dispatches a real workflow run with
 *   job_id/submission_id "connection-test-<timestamp>".
 *
 * Usage: node scripts/test-auditor-connection.mjs [--dispatch-test]
 * Exit: 0 ok, 2 config missing/partial, 1 check failed.
 */
import { createSign } from "node:crypto";

const env = process.env;
const repo = env.GITHUB_AUDITOR_REPO?.trim()
  || "mehedi42x/GameVerse-Auditor";
const workflow = env.GITHUB_AUDITOR_WORKFLOW?.trim() || "audit-source.yml";
const ref = env.GITHUB_AUDITOR_REF?.trim() || "main";
const policyVersion = env.AUDITOR_POLICY_VERSION?.trim() || "1";
const dispatchTest = process.argv.includes("--dispatch-test");

const present = (name) =>
  typeof env[name] === "string" && env[name].trim().length > 0;
const fail = (code, msg) => { console.error(`FAIL: ${msg}`); process.exit(code); };
const ok = (msg) => console.log(`ok: ${msg}`);

const appVars = ["GITHUB_AUDITOR_APP_ID", "GITHUB_AUDITOR_INSTALLATION_ID",
  "GITHUB_AUDITOR_APP_PRIVATE_KEY"];
const appSet = appVars.filter(present);
let authMethod = null;
if (appSet.length === appVars.length) authMethod = "github_app";
else if (appSet.length > 0) {
  fail(2, "GitHub App auth partially configured; missing: "
    + appVars.filter((n) => !present(n)).join(", "));
} else if (present("GITHUB_AUDITOR_TOKEN")) authMethod = "token";
else {
  fail(2, "no GitHub auth configured; set the GitHub App trio ("
    + appVars.join(", ") + ") or GITHUB_AUDITOR_TOKEN");
}
if (!present("AUDITOR_CALLBACK_SECRET")) {
  fail(2, "AUDITOR_CALLBACK_SECRET is not set (must match the "
    + "GameVerse-Auditor repo Actions secret of the same name)");
}
ok(`config present (auth=${authMethod}, repo=${repo}, `
  + `workflow=${workflow}, ref=${ref}, policy_version=${policyVersion})`);

const b64url = (input) => Buffer.from(input).toString("base64url");

function appJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    iat: now - 60, exp: now + 540,
    iss: env.GITHUB_AUDITOR_APP_ID.trim(),
  }));
  const signingInput = `${header}.${payload}`;
  const pem = env.GITHUB_AUDITOR_APP_PRIVATE_KEY.replace(/\\n/g, "\n");
  let signature;
  try {
    signature = createSign("RSA-SHA256").update(signingInput)
      .sign(pem, "base64url");
  } catch {
    fail(1, "GITHUB_AUDITOR_APP_PRIVATE_KEY could not sign as an RSA "
      + "private key (expected the PEM GitHub issued for the App)");
  }
  return `${signingInput}.${signature}`;
}

async function gh(path, token, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "GameVerse-Auditor-Connection-Test",
      authorization: `Bearer ${token}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  return res;
}

let accessToken;
if (authMethod === "github_app") {
  const installationId = env.GITHUB_AUDITOR_INSTALLATION_ID.trim();
  const res = await gh(
    `/app/installations/${installationId}/access_tokens`, appJwt(), {
      method: "POST",
      body: JSON.stringify({
        repositories: [repo.split("/")[1]],
        permissions: { actions: "write" },
      }),
    });
  if (!res.ok) {
    fail(1, `installation token exchange answered ${res.status} `
      + "(check app id, installation id, private key, and that the "
      + "App is installed on the auditor repo with Actions: write)");
  }
  const data = await res.json().catch(() => null);
  if (!data?.token) fail(1, "installation token response had no token");
  accessToken = data.token;
  ok(`GitHub App JWT accepted; installation token issued`
    + (data.expires_at ? ` (expires ${data.expires_at})` : ""));
} else {
  accessToken = env.GITHUB_AUDITOR_TOKEN.trim();
  ok("legacy GITHUB_AUDITOR_TOKEN present (value not shown)");
}

const repoRes = await gh(`/repos/${repo}`, accessToken);
if (!repoRes.ok) {
  fail(1, `GET /repos/${repo} answered ${repoRes.status} `
    + "(token cannot see the auditor repo)");
}
ok(`auditor repo reachable: ${repo}`);

const wfRes = await gh(
  `/repos/${repo}/actions/workflows/${workflow}`, accessToken);
if (!wfRes.ok) {
  fail(1, `workflow ${workflow} lookup answered ${wfRes.status} `
    + "(upload audit/workflows/audit-source.yml to the auditor repo "
    + "as .github/workflows/audit-source.yml)");
}
const wf = await wfRes.json().catch(() => null);
ok(`workflow found: ${workflow}`
  + (wf?.state ? ` (state=${wf.state})` : ""));

const apiBase = (env.AUDITOR_API_BASE_URL?.trim()
  || (env.AUDITOR_CALLBACK_URL?.trim()
    ? new URL(env.AUDITOR_CALLBACK_URL.trim()).origin : ""));
if (apiBase) {
  try {
    const res = await fetch(`${apiBase}/api/developer/audit/status`);
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      ok(`backend audit status: enabled=${data.enabled} `
        + `authMethod=${data.authMethod ?? "n/a"}`);
      if (!data.enabled) {
        console.error("warn: backend reports auditor disabled; check "
          + "Worker secrets/vars match this environment");
      }
    } else {
      console.error(`warn: backend status check answered ${res.status}`);
    }
  } catch {
    console.error("warn: backend status check could not connect");
  }
}

if (dispatchTest) {
  if (!present("AUDITOR_TEST_SOURCE_URL")
    || !present("AUDITOR_CALLBACK_URL")) {
    fail(2, "--dispatch-test needs AUDITOR_TEST_SOURCE_URL and "
      + "AUDITOR_CALLBACK_URL");
  }
  const jobId = `connection-test-${Date.now()}`;
  const res = await gh(
    `/repos/${repo}/actions/workflows/${workflow}/dispatches`,
    accessToken, {
      method: "POST",
      body: JSON.stringify({
        ref,
        inputs: {
          source_url: env.AUDITOR_TEST_SOURCE_URL.trim(),
          job_id: jobId,
          submission_id: jobId,
          audit_job_id: jobId,
          source_object_key: "",
          source_sha256: "",
          policy_version: policyVersion,
          callback_url: env.AUDITOR_CALLBACK_URL.trim(),
        },
      }),
    });
  if (!res.ok) {
    fail(1, `workflow dispatch answered ${res.status} (check the `
      + "workflow declares all inputs: source_url, job_id, "
      + "submission_id, audit_job_id, source_object_key, "
      + "source_sha256, policy_version, callback_url)");
  }
  ok(`test workflow dispatched (job_id=${jobId}); watch the auditor `
    + "repo Actions tab and the backend audit report");
} else {
  ok("no dispatch performed (pass --dispatch-test to run one)");
}
console.log("auditor connection test passed");
