# tests/e2e — Security & logic end-to-end tests (Phase 8/9)

`security.test.ts` composes the real pure modules — shared-types validation,
game-sdk, game-package, queue-consumers state machine, multiplayer room
tickets, chat safety, admin service — with clearly-labeled in-memory fakes
for storage.

Covered: manifest protected-path rejection, script validator blocks, SDK
protected operations denied, movement teleport rejection, chat HTML
escaping + profanity/link filtering, package tamper (hash) rejection,
join-ticket tamper/expiry, admin authorization matrix + audit + session
revocation, and a logic flow: register-shaped validation -> developer ->
draft -> build/validate package -> publish state machine -> admin approve ->
discovery shows only published -> room ticket -> legal movement accepted.

Sibling layout required (imports resolve to `../GameVerse-Backend/...`;
see `../../scripts/README.md`).
Run: `node --test tests/e2e/security.test.ts`
Typecheck: `tsc -p tests/e2e/tsconfig.json`

## Honest limits
This is a **logic E2E, not a live deployment test**: no Cloudflare Workers,
D1, R2, Durable Objects, WebRTC/SFU, browser, or Android device is involved.
Live integration/E2E (website register -> publish -> Android play ->
multiplayer/voice), performance/load tests (10/25/50 players), and device
testing remain pending until staging infrastructure and an APK exist.
