# tests/performance

In-process room load **simulation** (`room-load.test.ts`; imports
resolve to the sibling `../GameVerse-Backend/...`, see
`../../scripts/README.md`). Run: `node --test tests/performance/room-load.test.ts`.

What it does: drives the pure `Room` class with 10 / 25 / 50 simulated
players at 20 ticks/sec for 60 ticks, every player moving every tick (worst
case for delta size), and reports inputs/sec, broadcast counts, payload
sizes and wall time. It also asserts nobody exceeds protected speeds, nobody
accrues violations, and the 51st player is rejected.

What it is **not**: a live Cloudflare load test. There is no network, no
Durable Object, no real WebSocket, no Android client. **The 50-player
production claim remains unproven** until a deployed load test runs against
Cloudflare with real connections (Phase 9), measuring latency, CPU, memory,
bandwidth, reconnect behaviour and voice subscription counts.
