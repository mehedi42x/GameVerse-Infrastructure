/**
 * In-process room load SIMULATION (Phase 6).
 *
 * This drives the pure Room class with simulated players in one Node process.
 * It measures logic throughput and broadcast payload sizes only. It is NOT a
 * live Cloudflare load test: no network, no Durable Object, no real sockets.
 * The 50-player production claim remains UNPROVEN until a deployed load test
 * runs against Cloudflare (see README in this folder).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, type RoomConnection } from "../../../GameVerse-Backend/backend/room-durable-object/src/index.ts";
import { PLATFORM } from "../../../GameVerse-Backend/packages/shared-types/src/index.ts";

interface SimResult {
  players: number;
  ticks: number;
  inputsSent: number;
  broadcastsReceived: number;
  broadcastBytes: number;
  maxBroadcastBytes: number;
  wallMs: number;
  maxPlayerSpeed: number;
}

function simulate(playerCount: number, ticks = 60, tickMs = 50): SimResult {
  let broadcastsReceived = 0;
  let broadcastBytes = 0;
  let maxBroadcastBytes = 0;

  const room = new Room({ roomId: "load:main", gameId: "load-game", tickRate: 1000 / tickMs });
  const conns: RoomConnection[] = [];
  const starts = new Map<string, { x: number; z: number }>();

  for (let i = 1; i <= playerCount; i++) {
    const conn: RoomConnection = {
      id: `sim-${i}`,
      send(data: string) {
        if (data.includes('"type":"state"')) {
          broadcastsReceived += 1;
          broadcastBytes += data.length;
          maxBroadcastBytes = Math.max(maxBroadcastBytes, data.length);
        }
      },
      close() { /* simulated */ },
    };
    conns.push(conn);
    const result = room.join(
      { userId: `sim-user-${i}`, username: `Sim${i}`, characterType: i % 2 ? "boy" : "girl" },
      conn,
      0,
    );
    assert.equal(result.ok, true);
    const pos = room.getPlayer(`sim-user-${i}`)!.position;
    starts.set(`sim-user-${i}`, { x: pos.x, z: pos.z });
  }

  const startedAt = performance.now();
  let inputsSent = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    const nowMs = tick * tickMs;
    for (let i = 1; i <= playerCount; i++) {
      // Each player runs in a slowly rotating direction (worst case: every
      // player changes every tick, so every delta contains everyone).
      const yaw = i + tick / 200;
      room.handleMessage(conns[i - 1].id, JSON.stringify({
        type: "input",
        input: {
          seq: tick, moveX: 0.3, moveZ: 1, yaw,
          run: i % 2 === 0, jump: false, crouch: false, dtMs: tickMs,
        },
      }), nowMs);
      inputsSent += 1;
    }
    room.tick(nowMs);
  }
  const wallMs = performance.now() - startedAt;

  const simSeconds = (ticks * tickMs) / 1000;
  let maxPlayerSpeed = 0;
  for (const snap of room.snapshots()) {
    const start = starts.get(snap.userId)!;
    const travelled = Math.hypot(snap.position.x - start.x, snap.position.z - start.z);
    // Straight-line displacement <= path length; bound is a sanity ceiling.
    maxPlayerSpeed = Math.max(maxPlayerSpeed, travelled / simSeconds);
    assert.equal(room.violationsOf(snap.userId), 0, `${snap.userId} got violations`);
  }

  return {
    players: playerCount, ticks, inputsSent, broadcastsReceived,
    broadcastBytes, maxBroadcastBytes, wallMs, maxPlayerSpeed,
  };
}

test("room logic simulation: 10 / 25 / 50 players", () => {
  const results = [simulate(10), simulate(25), simulate(50)];
  for (const r of results) {
    const simSeconds = (r.ticks * 50) / 1000;
    console.log(
      `[sim] players=${r.players} ticks=${r.ticks} inputs=${r.inputsSent} ` +
      `inputs/sec=${(r.inputsSent / simSeconds).toFixed(0)} ` +
      `broadcasts=${r.broadcastsReceived} ` +
      `avgBroadcastBytes=${(r.broadcastBytes / Math.max(1, r.broadcastsReceived)).toFixed(0)} ` +
      `maxBroadcastBytes=${r.maxBroadcastBytes} ` +
      `totalBroadcastKB=${(r.broadcastBytes / 1024).toFixed(1)} ` +
      `wallMs=${r.wallMs.toFixed(1)} maxDisplacementSpeed=${r.maxPlayerSpeed.toFixed(2)}u/s`,
    );
    // Every player received a state broadcast on (nearly) every tick.
    assert.ok(r.broadcastsReceived >= r.players * r.ticks * 0.9);
    // Nobody exceeded the protected run speed.
    assert.ok(r.maxPlayerSpeed <= PLATFORM.maxRunSpeed + 0.01);
    // Delta payloads stay bounded (JSON; binary codec is far smaller).
    assert.ok(r.maxBroadcastBytes < 64 * 1024);
  }
});

test("51st simulated player is rejected at the platform cap", () => {
  const room = new Room({ roomId: "load:cap", gameId: "load-game" });
  const conn = (id: string): RoomConnection => ({ id, send() {}, close() {} });
  for (let i = 1; i <= PLATFORM.maxPlayersPerRoom; i++) {
    assert.equal(room.join(
      { userId: `u${i}`, username: `P${i}`, characterType: "boy" }, conn(`c${i}`), 0,
    ).ok, true);
  }
  const extra = room.join(
    { userId: "u51", username: "P51", characterType: "girl" }, conn("c51"), 0,
  );
  assert.deepEqual(extra, { ok: false, reason: "room_full" });
});
