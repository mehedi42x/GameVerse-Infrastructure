# Room load scripts

`room-load.mjs` — dependency-free Node script for exercising GameVerse
room multiplayer at 2 / 10 / 25 / 50 players. Two modes:

## 1. Local simulation (default)

```sh
node scripts/load/room-load.mjs                        # 2,10,25,50 players, 5 s each
node scripts/load/room-load.mjs --players 2 --seconds 1  # quick dry run
node scripts/load/room-load.mjs --players 50 --seconds 30 --spread 200
```

Drives the real `RoomCore` from `../GameVerse-Backend/backend/api-worker/src/room.ts`
(sibling split-repo layout, see `../README.md`) in one
Node process: simulated players join one room, move at 20 Hz under the
protected sprint speed (through the real 24-byte binary codec), and the
room builds interest-managed snapshots at 20 Hz. Output is one JSON line
per player count: moves sent/accepted/rejected, corrections, snapshot
count/bytes, average snapshot size, bytes/s/player, wall time.

Requires Node >= 22.6 (TypeScript type-stripping imports `room.ts`
directly; developed on Node 24). No packages to install.

### Honest limits — read before quoting numbers

- **This is a logic simulation, not a production load test.** There is no
  network, no Cloudflare Durable Object, no WebSocket framing, no auth,
  no D1, no TLS, and no second machine. Wall-clock throughput reflects
  this one Node process on this one CPU.
- It therefore **cannot prove** the 50-players-per-room production claim,
  real latency, DO CPU/memory limits, hibernation behaviour, or
  bandwidth costs. It only shows the room logic and snapshot sizes scale
  as expected and that legal movement is not rejected.
- Simulated players move smoothly at constant speed from a fixed spawn
  spread (`--spread`). Real players cluster, idle, chat, join/leave, and
  use lossy mobile networks; snapshot sizes and rejection rates will
  differ.
- Simulated time is stepped deterministically, so "seconds" are
  simulated seconds, not elapsed time.

## 2. Real WebSocket mode (authorised deployments only)

```sh
node scripts/load/room-load.mjs \
  --ws-url 'wss://<api-host>/api/games/<gameId>/room/ws?lobbyId=<lobbyId>' \
  --tokens-file tokens.txt --players 10 --seconds 10 --join-lobby
```

Prerequisites, all enforced by the backend:

- One **distinct account session token per player** (duplicate
  connections for one user replace each other). Tokens come from
  `--tokens-file` (one per line) or `GV_LOAD_TOKENS=a,b,c`; they are
  never printed. The token is sent as the `token` query parameter, which
  the backend accepts only on the room WS route — treat the resulting
  URL as a secret.
- Each account must be a member of the target lobby. `--join-lobby`
  POSTs `/api/games/<gameId>/lobby/join` for each token first; without
  it, join the lobby some other way beforehand.
- The game must be published and its lobby capacity must fit the player
  count (developer-set, 1–50).

Each client sends binary movement at 20 Hz and a ping every second, and
reports welcomes, snapshots/bytes received, corrections, pongs, and
errors. The script exits non-zero if any client fails to be welcomed or
errors occur.

**Only run this against a deployment you own and are authorised to
load-test.** Fifty clients from one machine still is not a realistic
production test (single source IP, no geographic spread, no mobile
network conditions, Cloudflare rate limits may apply) — treat results
as a smoke test of the deployed path, not a capacity certification.

## Interpreting results

- `movesRejected > 0` in local mode with legal-speed movement means a
  logic/protocol regression — investigate before trusting anything else.
- `avgSnapshotBytes` / `snapshotBytesPerSecondPerPlayer` estimate the
  downstream cost of interest-managed snapshots at a given spawn spread;
  clustering players (`--spread 0`) is the worst case.
- Compare runs on the same machine/Node version only.
