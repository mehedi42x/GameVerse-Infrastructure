#!/usr/bin/env node
/**
 * GameVerse room load simulation / WebSocket load driver. No dependencies.
 *
 * Default (local) mode drives the real RoomCore logic from
 * backend/api-worker/src/room.ts in this process: N simulated players join
 * one room, send movement at 20 Hz (the platform move rate), and the room
 * produces interest-managed snapshots at 20 Hz. It reports accepted /
 * rejected moves, snapshot counts and bytes, and wall-clock time.
 *
 * This is a LOGIC SIMULATION, not a production load test: no network, no
 * Cloudflare Durable Object, no real sockets, no auth, no D1. It cannot
 * prove the 50-players-per-room production claim. See README.md.
 *
 * Optional --ws-url mode connects real WebSocket clients to a deployed
 * room endpoint (see README for the auth/lobby prerequisites). Only run
 * that against a deployment you own and are authorised to load-test.
 *
 * Usage:
 *   node scripts/load/room-load.mjs [--players 2,10,25,50] [--seconds 5]
 *   node scripts/load/room-load.mjs --players 2 --seconds 1   # dry run
 *   node scripts/load/room-load.mjs --ws-url 'wss://HOST/api/games/<id>/room/ws?lobbyId=<id>' \
 *       --tokens-file tokens.txt --players 10 --seconds 10 [--join-lobby]
 *
 * Requires Node >= 22.6 for TypeScript type-stripping of room.ts in local
 * mode (developed on Node 24). WS mode needs a global WebSocket (Node 22+).
 */
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const MOVE_HZ = 20;
const SNAPSHOT_HZ = 20;

function parseArgs(argv) {
  const args = { players: [2, 10, 25, 50], seconds: 5, wsUrl: null,
    tokensFile: null, joinLobby: false, spread: 40 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--players") {
      args.players = next().split(",").map((s) => Number(s.trim()));
    } else if (a === "--seconds") args.seconds = Number(next());
    else if (a === "--spread") args.spread = Number(next());
    else if (a === "--ws-url") args.wsUrl = next();
    else if (a === "--tokens-file") args.tokensFile = next();
    else if (a === "--join-lobby") args.joinLobby = true;
    else if (a === "--help" || a === "-h") { printHelp(); process.exit(0); }
    else throw new Error(`Unknown argument: ${a} (try --help)`);
  }
  for (const n of args.players) {
    if (!Number.isInteger(n) || n < 1 || n > 50) {
      throw new Error(`--players values must be integers in 1..50, got ${n}`);
    }
  }
  if (!Number.isFinite(args.seconds) || args.seconds <= 0 || args.seconds > 600) {
    throw new Error("--seconds must be in (0, 600]");
  }
  if (!Number.isFinite(args.spread) || args.spread < 0) {
    throw new Error("--spread must be >= 0");
  }
  return args;
}

function printHelp() {
  console.log(`room-load.mjs — GameVerse room load simulation (no dependencies)

Local simulation (default): drives RoomCore from backend/api-worker/src/room.ts
  node scripts/load/room-load.mjs [--players 2,10,25,50] [--seconds 5] [--spread 40]

Real WebSocket mode (authorised deployments only; see scripts/load/README.md):
  node scripts/load/room-load.mjs --ws-url 'wss://HOST/api/games/<gameId>/room/ws?lobbyId=<lobbyId>' \\
      --tokens-file tokens.txt --players 10 --seconds 10 [--join-lobby]

Options:
  --players <list>   Comma-separated player counts, each 1..50 (default 2,10,25,50)
  --seconds <n>      Simulated/real duration per run (default 5, max 600)
  --spread <units>   Spawn spread; larger = more interest-management culling (default 40)
  --ws-url <url>     Room WebSocket URL; switches to real-socket mode
  --tokens-file <f>  One session token per line (WS mode; or GV_LOAD_TOKENS=a,b,c)
  --join-lobby       WS mode: POST lobby/join for each token before connecting
  --help             This text`);
}

/** Deterministic pseudo-random in [0,1) so runs are reproducible. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

async function loadRoomCore() {
  try {
    return await import(new URL(
      "../../../GameVerse-Backend/backend/api-worker/src/room.ts", import.meta.url));
  } catch (e) {
    throw new Error(
      "Could not import backend/api-worker/src/room.ts. Local mode needs " +
      `Node >= 22.6 (TypeScript type-stripping); you have ${process.version}. ` +
      `Original error: ${e.message}`);
  }
}

/**
 * One local simulation run. Simulated time advances in fixed 50 ms steps
 * (20 Hz); movement stays within the protected sprint speed so a healthy
 * room accepts (nearly) every move — rejections here mean a logic or
 * protocol problem, not simulated cheating.
 */
function simulateLocal({ RoomCore, encodeMove, decodeMove }, playerCount,
    seconds, spread) {
  const room = new RoomCore(playerCount);
  const rand = rng(0x9e3779b9 ^ playerCount);
  const players = [];
  const t0 = 1_700_000_000_000; // fixed epoch: deterministic rate windows
  for (let i = 0; i < playerCount; i++) {
    const id = `sim-${i}`;
    const x = (rand() - 0.5) * spread;
    const z = (rand() - 0.5) * spread;
    const member = room.join(id, `Sim${i}`, i % 2 ? "girl" : "boy", x, 0, z, t0);
    if (!member) throw new Error(`join failed for ${id} (capacity ${playerCount})`);
    players.push({ id, x, z, heading: rand() * Math.PI * 2, seq: 0 });
  }

  const ticks = Math.max(1, Math.round(seconds * SNAPSHOT_HZ));
  const dtMs = 1000 / MOVE_HZ;
  const speed = 5.5; // under sprint 6, above walk 4.2
  let movesSent = 0;
  let codecErrors = 0;
  const started = performance.now();
  for (let tick = 1; tick <= ticks; tick++) {
    const now = t0 + tick * dtMs;
    for (const p of players) {
      p.heading += (rand() - 0.5) * 0.2;
      p.x += Math.sin(p.heading) * speed * (dtMs / 1000);
      p.z += Math.cos(p.heading) * speed * (dtMs / 1000);
      p.seq += 1;
      // Round-trip through the binary codec, as the real client/server do.
      const decoded = decodeMove(encodeMove(
        { seq: p.seq, x: p.x, y: 0, z: p.z, rot: p.heading, state: 1 }));
      if (!decoded) { codecErrors += 1; continue; }
      room.applyMove(p.id, decoded, now);
      movesSent += 1;
    }
    room.advanceTick();
    for (const p of players) room.snapshotFor(p.id);
  }
  const wallMs = performance.now() - started;
  const { stats } = room;
  return {
    mode: "local-simulation",
    players: playerCount,
    simSeconds: ticks / SNAPSHOT_HZ,
    ticks,
    movesSent,
    movesAccepted: stats.movesAccepted,
    movesRejected: stats.movesRejected,
    corrections: stats.corrections,
    codecErrors,
    snapshotsSent: stats.snapshotsSent,
    snapshotBytes: stats.snapshotBytes,
    avgSnapshotBytes: stats.snapshotsSent
      ? Math.round(stats.snapshotBytes / stats.snapshotsSent) : 0,
    snapshotBytesPerSecondPerPlayer: Math.round(
      stats.snapshotBytes / (ticks / SNAPSHOT_HZ) / playerCount),
    wallMs: Math.round(wallMs * 10) / 10,
    movesPerWallSecond: Math.round(movesSent / (wallMs / 1000)),
  };
}

function loadTokens(args, needed) {
  let tokens = [];
  if (args.tokensFile) {
    tokens = readFileSync(args.tokensFile, "utf8")
      .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } else if (process.env.GV_LOAD_TOKENS) {
    tokens = process.env.GV_LOAD_TOKENS.split(",").map((s) => s.trim())
      .filter(Boolean);
  }
  if (tokens.length < needed) {
    throw new Error(
      `WS mode needs ${needed} distinct session tokens (one account per ` +
      `player; duplicate connections replace each other), got ${tokens.length}. ` +
      "Use --tokens-file or GV_LOAD_TOKENS. Tokens are never printed.");
  }
  return tokens.slice(0, needed);
}

/** Optional lobby join so the WS endpoint accepts each account. */
async function joinLobby(wsUrl, token) {
  const u = new URL(wsUrl);
  const m = /^\/api\/games\/([^/]+)\/room\/ws$/.exec(u.pathname);
  if (!m) throw new Error("--join-lobby needs a /api/games/<id>/room/ws URL");
  const lobbyId = u.searchParams.get("lobbyId") ?? "";
  const httpBase = `${u.protocol === "wss:" ? "https:" : "http:"}//${u.host}`;
  const res = await fetch(`${httpBase}/api/games/${m[1]}/lobby/join`, {
    method: "POST",
    headers: { "content-type": "application/json",
      authorization: `Bearer ${token}` },
    body: JSON.stringify(lobbyId ? { lobbyId } : {}),
  });
  if (!res.ok) {
    throw new Error(`lobby/join failed (HTTP ${res.status}): ` +
      (await res.text()).slice(0, 200));
  }
}

/**
 * Real-socket mode. Each player is a distinct authenticated account that
 * must already be a member of the target lobby (or pass --join-lobby).
 * The session token rides the `token` query parameter, which the backend
 * allows only on the room WS route — treat the URL as a secret and do not
 * log it. Movement uses the same 24-byte binary protocol v1 as room.ts.
 */
async function runWs(args, playerCount) {
  if (typeof WebSocket === "undefined") {
    throw new Error(`No global WebSocket in ${process.version}; use Node 22+`);
  }
  const { encodeMove, encodePing, MSG_PING } = await loadRoomCore();
  const tokens = loadTokens(args, playerCount);
  if (args.joinLobby) {
    for (const token of tokens) await joinLobby(args.wsUrl, token);
  }
  const rand = rng(0x51ab ^ playerCount);
  const clients = [];
  const started = performance.now();
  await Promise.all(tokens.map((token, i) => new Promise((resolve, reject) => {
    const u = new URL(args.wsUrl);
    u.searchParams.set("token", token);
    const ws = new WebSocket(u);
    ws.binaryType = "arraybuffer";
    const c = { ws, i, x: (rand() - 0.5) * args.spread,
      z: (rand() - 0.5) * args.spread, heading: rand() * Math.PI * 2,
      seq: 0, sent: 0, snapshots: 0, snapshotBytes: 0, jsonMessages: 0,
      corrections: 0, pongs: 0, errors: 0, welcomed: false, timer: null };
    clients.push(c);
    const timeout = setTimeout(
      () => reject(new Error(`player ${i}: connect timeout (10s)`)), 10_000);
    ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); });
    ws.addEventListener("error", () => {
      c.errors += 1;
      clearTimeout(timeout);
      reject(new Error(`player ${i}: WebSocket error (auth/lobby/URL?)`));
    });
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data === "string") {
        c.jsonMessages += 1;
        try {
          const data = JSON.parse(ev.data);
          if (data.type === "welcome") c.welcomed = true;
          if (data.type === "correction") c.corrections += 1;
        } catch { /* non-JSON text: count only */ }
      } else {
        const buf = ev.data instanceof ArrayBuffer ? ev.data
          : new Uint8Array(ev.data).buffer;
        const type = buf.byteLength ? new DataView(buf).getUint8(0) : 0;
        if (type === 4) c.pongs += 1; // MSG_PONG
        else { c.snapshots += 1; c.snapshotBytes += buf.byteLength; }
      }
    });
  })));

  const dtMs = 1000 / MOVE_HZ;
  for (const c of clients) {
    c.timer = setInterval(() => {
      if (c.ws.readyState !== WebSocket.OPEN) return;
      c.heading += (rand() - 0.5) * 0.2;
      c.x += Math.sin(c.heading) * 5.5 * (dtMs / 1000);
      c.z += Math.cos(c.heading) * 5.5 * (dtMs / 1000);
      c.seq += 1;
      c.ws.send(encodeMove({ seq: c.seq, x: c.x, y: 0, z: c.z,
        rot: c.heading, state: 1 }));
      c.sent += 1;
      if (c.seq % MOVE_HZ === 0) {
        c.ws.send(encodePing(MSG_PING, c.seq, performance.now()));
      }
    }, dtMs);
  }
  await new Promise((r) => setTimeout(r, args.seconds * 1000));
  for (const c of clients) {
    clearInterval(c.timer);
    try { c.ws.close(1000, "load test done"); } catch { /* already closed */ }
  }
  const sum = (k) => clients.reduce((n, c) => n + c[k], 0);
  return {
    mode: "websocket",
    players: playerCount,
    seconds: args.seconds,
    welcomed: clients.filter((c) => c.welcomed).length,
    movesSent: sum("sent"),
    snapshotsReceived: sum("snapshots"),
    snapshotBytes: sum("snapshotBytes"),
    avgSnapshotBytes: sum("snapshots")
      ? Math.round(sum("snapshotBytes") / sum("snapshots")) : 0,
    corrections: sum("corrections"),
    pongs: sum("pongs"),
    jsonMessages: sum("jsonMessages"),
    errors: sum("errors"),
    wallMs: Math.round(performance.now() - started),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const results = [];
  if (args.wsUrl) {
    console.log("Mode: real WebSocket clients. Only load-test deployments " +
      "you own / are authorised to test.");
    for (const n of args.players) results.push(await runWs(args, n));
  } else {
    console.log("Mode: LOCAL RoomCore simulation (no network, no Durable " +
      "Object) — logic throughput only, NOT a production capacity proof.");
    const core = await loadRoomCore();
    for (const n of args.players) {
      results.push(simulateLocal(core, n, args.seconds, args.spread));
    }
  }
  for (const r of results) console.log(JSON.stringify(r));
  const failed = results.some((r) =>
    (r.movesRejected ?? 0) > 0 || (r.codecErrors ?? 0) > 0 ||
    (r.errors ?? 0) > 0 ||
    (r.mode === "websocket" && r.welcomed !== r.players));
  if (failed) {
    console.error("WARNING: rejections/errors/welcome failures present — " +
      "investigate before trusting these numbers.");
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`room-load: ${e.message}`);
  process.exitCode = 1;
});
