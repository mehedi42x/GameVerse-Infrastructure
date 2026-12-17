# GameVerse Ecosystem Roadmap

Date: 2026-12-17. Companion: `ECOSYSTEM_AUDIT.md` (what exists today).
Goal: GameVerse as a professional gaming **ecosystem/brand**, not only an
engine or app. Five foundations: Engine, SDK, Runtime, Cloud, Developer
Experience. Standing rules that never change: app is an OS-like host that
knows no game concepts (all rules/formulas live in the game package);
Boy/Girl + movement/animation/controls are engine-controlled; one backend;
no inbuilt games; lobby size developer-chosen 1–50; proof before fix;
never claim complete unless implemented + tested; production deploy,
secrets, and real-money features need Mehedi's explicit approval.

## 1. Ecosystem structure

```
GameVerse Platform (brand + ecosystem)
├── GameVerse Engine        core runtime, renderer, physics, audio, sandbox
├── Android App             player experience (Kotlin UI + JNI + C++ runtime)
├── Website                 platform portal (account/discovery/download)
├── Developer Studio        game creation + publishing
├── Cloud Backend           one API: auth/games/packages/economy/rooms/voice
├── Game Marketplace        discovery + publishing + library
├── Admin Console           platform management + moderation
├── Developer SDK           C++ SDK, templates, package builder, tools
└── Auditor                 automated security/quality verification
```

## 2. Branding & identity plan

1. Logo suite (primary, icon, monochrome) + brand book from existing
   navy/violet identity; generated assets, no emoji-looking icons.
2. One design-token source (color, typography, spacing, radius) consumed by
   app, website, Studio, admin — same design language everywhere.
3. Own domain + official email — **owner decision/purchase**; then HTTPS
   App Links (assetlinks) replace `gameverse://` only links.
4. Developer documentation website (from repo docs, versioned per SDK).
5. Version naming: engine per-module SemVer + `<module>/v<x.y.z>` tags,
   whole-engine `v<x.y.z>`; app build stamp + versionCode; game package
   SemVer immutable; API versioned (see §8). Release policy: no release
   without tests + changelog + rollback path.
6. Trademark search/filing + Tripo3D character license check before any
   commercial release — **owner/legal decision**.

## 3. Repository split plan

Today: `Gameverse` (monorepo), `GameVerse-Engine`, `GameVerse-Auditor`.
Target, split **one repo at a time, only when its boundary is stable** —
splitting everything at once breaks the working publish/APK pipeline:

| Order | Repository | Contents | Split trigger |
|---|---|---|---|
| done | GameVerse-Engine | C++ engine + runtime modules | — |
| done | GameVerse-Auditor | audit workflows/tools | — |
| 1 | GameVerse-SDK | C++ SDK headers, templates, package builder CLI | SDK API frozen at 1.0 candidate |
| 2 | GameVerse-Docs | developer docs site source | docs site launch |
| 3 | GameVerse-Tools | profiler/debugger/converters/checkers | tools used by external devs |
| 4 | GameVerse-Android | Kotlin app consuming Engine by tag | native cut-over proven on phone |
| 5 | GameVerse-Web | website + Studio + admin | after Android split stabilizes |
| 6 | GameVerse-Backend | Workers/D1/R2/DO + migrations | API v1 policy live |
| 7 | GameVerse-Infrastructure | deployment config, staging, monitoring | staging resources created |

Rules for every repo: same SemVer + changelog policy, CI green required,
compatibility matrix (Engine × SDK × Runtime × Package × API) updated per
release, consumers pin by tag and upgrade deliberately, rollback = previous
tag. Games stay as published packages, never inbuilt in the app repo.

## 4. Developer ecosystem plan

- Official C++ SDK: grow safe subset toward fuller C++20 in the sandbox
  (long-term: restricted compile → WASM → sandboxed runtime → engine API
  bridge); capability API documented per version.
- Docs + API reference site, starter templates per genre (open-world,
  survival, fighting, shooting, racing, RPG fixtures already prove the
  runtime can host them package-only).
- Testing tools: in-Studio preview, headless simulation, device test
  checklist generator. Package builder: `.gvpkg` as the one publish format.
- Debugger/profiler: frame/FPS/memory/network panels fed by runtime
  diagnostics. Publishing dashboard: versions, auditor report, earnings.
- SDK compatibility: package declares `runtime`/`sdk` ranges; Studio and
  backend reject out-of-range publishes with a clear message.

## 5. Publishing pipeline (target)

Developer Upload → Automated Verification (scene/package validation,
malware scan, auditor tools) → Security & Compatibility Testing (sandbox
limits, runtime/SDK range, performance budget) → Admin Approval (new gate;
owner games may fast-track but still logged) → Official Game Library →
Published (immutable version, rollback available). Each step writes an
audit record the developer can see in Studio.

## 6. Security & user protection plan

Keep: hashed auth, MFA, rate limits, sandbox, scan-on-publish, block/report.
Add in order: package signature enforcement (Ed25519 public-key pinning in
app), auditor gate/callback fix, email verification + captcha (provider =
owner decision), automated content moderation queue, anti-cheat framework
(server validation expansion, risk actions with appeal), parental controls,
backup/restore drills for D1+R2, privacy/data-export/delete flows.

## 7. UX, infrastructure, monetization

UX: download queue UI, app update manager, parental controls, push
notifications (provider decision), search/category polish — clean,
icon-led gameplay screens stay unchanged.
Infrastructure: staging environment, monitoring + alerts, crash reporting,
automatic backups, API versioning, disaster-recovery runbook, TURN/SFU
decision for voice at scale, green CI across all workflows.
Monetization (only with owner approval + verified provider): real-money
GV purchases, developer payouts with KYC/tax, subscriptions, refund
management, fraud detection. Until then purchases/payouts stay disabled;
no silent platform commission ever.

## 8. Long-term compatibility policy

- Runtime: old game packages keep running; breaking runtime changes bump
  major and ship a migration note + converter.
- SDK: backward compatible within a major; deprecations announced one
  minor ahead, removed only at major.
- Package: format version in header; app accepts current + previous major.
- API: `/api/v1` style versioning; old version supported ≥ 6 months after
  successor, with deprecation headers.
- Saves: save schema versioned; migrations read old, write new, never lose
  player data; legacy aliases kept until usage is zero.
- Cloud: migrations forward-only with rollback plan; no production data
  deletion without explicit owner approval.

## 9. Phases — sequential tasks

Work one task at a time, in order; each ends with proof (tests/numbers/
phone checklist) before the next starts.

### Phase 1 — foundations (urgent)

1. **Engine architecture stable**: finish Engine repo upload + tag
   `v0.1.0`, CI green, module tags for all 17 modules.
2. **Android runtime integration**: native APK from CI → Mehedi phone test
   (Vulkan scene, input, audio, background/foreground) → wire package
   scene loading, characters, HUD, voice into native host → cut-over only
   after phone proof + owner approval.
3. **Game package specification**: `.gvpkg` as publish format end-to-end
   (Studio build → backend store → app load), signature enforcement.
4. **Developer SDK**: SDK repo split, docs + API reference, templates,
   compatibility ranges enforced.
5. **Cloud publishing pipeline**: auditor gate/callback fix, admin approval
   gate, developer-visible verification report.
6. Publish Egg Heist on the generic runtime; close pending phone tests
   (area-stream, traps, timed wave, button glow, FarmVerse state).

### Phase 2 — platform

7. Developer portal polish (Studio glitches, debugger/profiler panels).
8. Security verification hardening (email/captcha, moderation, anti-cheat).
9. Marketplace (categories, featured, reviews, download manager).
10. User account system completion (domain/email, App Links, parental
    controls, push).
11. Branding pack + docs website + trademark/license checks.
12. Infrastructure: staging, monitoring, crash reporting, backups/DR.

### Phase 3 — scale

13. Multiplayer infrastructure (TURN/SFU, 10/25/50-player load tests,
    two-phone verification suite).
14. Social system completion (friends/party/gifts hardening).
15. Monetization (provider, purchases, payouts, subscriptions, refunds,
    fraud) — owner approval gate.
16. Developer revenue sharing live + public compatibility matrix.

## 10. Decisions only Mehedi can make

Domain + official email purchase; trademark filing; Tripo license outcome;
payment/payout provider + enabling real money; release signing credentials;
email/captcha/push providers; native cut-over approval; deleting deprecated
economy Worker; admin-approval strictness for his own games.
