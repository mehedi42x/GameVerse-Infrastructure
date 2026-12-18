/**
 * Cross-cutting security tests + logic end-to-end flow (Phase 8/9).
 *
 * This composes the real pure modules (shared-types, game-sdk,
 * game-package, queue-consumers, multiplayer tickets, chat safety, admin
 * service) with clearly-labeled in-memory fakes for storage. It is a LOGIC
 * E2E: it proves the rules connect correctly, but it is not a live
 * deployment test — no Cloudflare, D1, R2 or Android device is involved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateManifest, validateMovement, validateEmail, validateUsername,
  validatePassword, validateGameTitle, type GameManifest,
} from "../../../GameVerse-Backend/packages/shared-types/src/index.ts";
import {
  GameSdk, ProtectedOperationError, validateScript,
} from "../../../GameVerse-Backend/packages/game-sdk/src/index.ts";
import { buildPackage, parsePackage } from "../../../GameVerse-Backend/packages/game-package/src/index.ts";
import { transitionVersion } from "../../../GameVerse-Backend/backend/queue-consumers/src/index.ts";
import { signTicket, verifyTicket } from "../../../GameVerse-Backend/backend/multiplayer-worker/src/index.ts";
import { ChatSafetyService, escapeHtml } from "../../../GameVerse-Backend/backend/voice-service/src/chat-safety.ts";
import {
  AdminService, AuthorizationError,
  type Actor, type AdminStore, type AdminUser, type AuditEntry,
} from "../../../GameVerse-Backend/apps/admin/src/admin-service.ts";

/** Minimal in-memory AdminStore fake — tests only. */
class FakeAdminStore implements AdminStore {
  users = new Map<string, AdminUser>();
  sessions = new Map<string, number>();
  games = new Map<string, { id: string; developerId: string; title: string; status: never; currentVersionId: string | null; playCount: number }>();
  versions: { id: string; gameId: string; version: string; status: never }[] = [];
  audit: AuditEntry[] = [];
  async getUser(id: string) { return this.users.get(id) ?? null; }
  async countAdmins() { return [...this.users.values()].filter((u) => u.isAdmin).length; }
  async setUserSuspended(id: string, at: string | null) { this.users.get(id)!.suspendedAt = at; }
  async deleteUserSessions(id: string) { const n = this.sessions.get(id) ?? 0; this.sessions.set(id, 0); return n; }
  async setAdminRole(id: string, grant: boolean) { this.users.get(id)!.isAdmin = grant; }
  async listReports() { return []; }
  async getReport() { return null; }
  async setReportStatus() {}
  async addModerationAction() {}
  async getGame(id: string) { return this.games.get(id) ?? null; }
  async listVersions(gameId: string) { return this.versions.filter((v) => v.gameId === gameId); }
  async getVersion(id: string) { return this.versions.find((v) => v.id === id) ?? null; }
  async setVersionStatus(id: string, status: never) { this.versions.find((v) => v.id === id)!.status = status; }
  async setGameStatus(id: string, status: never, currentVersionId: string | null) {
    const g = this.games.get(id)!; g.status = status; g.currentVersionId = currentVersionId;
  }
  async addGamePublication() {}
  async getFeatureFlags() { return {}; }
  async setFeatureFlag() {}
  async addAudit(e: AuditEntry) { this.audit.push(e); }
  async listAudit() { return this.audit; }
  async getStatsRaw() {
    return { totalUsers: this.users.size, suspendedUsers: 0, developers: 0,
      gamesByStatus: {}, totalPlays: 0, reportsByStatus: {}, versionsInReview: 0 };
  }
}

const manifest = (over: Partial<GameManifest> = {}): GameManifest => ({
  formatVersion: 1, gameId: "game-e2e", developerId: "dev-e2e", version: "1.0.0",
  engineCompatibility: ">=0.1.0", entryScene: "scenes/main.json", maxPlayers: 20,
  gameMode: "adventure", permissions: ["spawn-object", "messages"],
  assets: ["scenes/main.json", "scripts/main.js"], ...over,
});

test("manifest rejects protected character/engine replacement", () => {
  assert.deepEqual(validateManifest(manifest()), []);
  for (const evil of ["character/boy.glb", "characters/girl.glb", "engine/core.js",
    "protected/controller.js", "../secret.json", "/etc/passwd"]) {
    assert.ok(validateManifest(manifest({ assets: [evil] })).length > 0, evil);
  }
  assert.ok(validateManifest(manifest({ maxPlayers: 51 })).length > 0);
});

test("script validator blocks dangerous capabilities", () => {
  assert.equal(validateScript('game.showMessage("hi")').ok, true);
  for (const evil of [
    'eval("1+1")', 'fetch("https://evil.example")', 'new Function("return 1")()',
    'import x from "y"', 'require("fs")', 'process.exit()',
    'globalThis.game = null', 'const x = {}.constructor',
    'game.setCharacterSpeed(99); // character/boy.glb',
  ]) {
    assert.equal(validateScript(evil).ok, false, evil);
  }
});

test("SDK protected operations are always denied", () => {
  const sdk = new GameSdk(["spawn-object", "messages"]);
  assert.throws(() => sdk.setCharacterModel({}), ProtectedOperationError);
  assert.throws(() => sdk.setCharacterRig({}), ProtectedOperationError);
  assert.throws(() => sdk.setCharacterSpeed(99), ProtectedOperationError);
  assert.throws(() => sdk.setCharacterAnimation({}), ProtectedOperationError);
  assert.throws(() => new GameSdk(["character.speed"]), ProtectedOperationError);
  assert.throws(() => sdk.spawnObject({ kind: "boy" as never, position: { x: 0, y: 0, z: 0 } }),
    ProtectedOperationError);
});

test("server movement validation rejects teleport, accepts legal movement", () => {
  const a = { x: 0, y: 0, z: 0 };
  assert.equal(validateMovement(a, { x: 4, y: 0, z: 0 }, 1, "walk").ok, true);
  assert.equal(validateMovement(a, { x: 100, y: 0, z: 0 }, 1, "run").reason, "teleport");
  assert.equal(validateMovement(a, { x: 0, y: 0, z: 0 }, 0, "idle").ok, false);
});

test("chat: HTML is escaped and profanity/personal info are filtered", () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  const chat = new ChatSafetyService();
  const xss = chat.evaluate({ userId: "u1", text: "<img src=x onerror=alert(1)>" });
  assert.ok(!xss.html.includes("<img"));
  const profane = chat.evaluate({ userId: "u2", text: "you are a bitch" });
  assert.equal(profane.flags.profanity, true);
  assert.ok(!profane.text.toLowerCase().includes("bitch"));
  const restricted = chat.evaluate({
    userId: "u3", text: "visit www.evil.example", mode: "restricted",
  });
  assert.equal(restricted.allowed, false);
});

test("package tampering is detected by hash verification", async () => {
  const built = await buildPackage(new Map([
    ["scenes/main.json", JSON.stringify({ name: "main" })],
    ["scripts/main.js", 'game.showMessage("hello")'],
  ]), manifest());
  const good = await parsePackage(built.bytes);
  assert.equal(good.ok, true, JSON.stringify(good.report));

  // Tamper: swap file content inside the container without fixing hashes.
  const text = new TextDecoder().decode(built.bytes);
  const container = JSON.parse(text) as { files: { path: string; contentBase64: string }[] };
  container.files[0].contentBase64 = btoa('{"name":"hacked"}');
  const tampered = await parsePackage(JSON.stringify(container));
  assert.equal(tampered.ok, false);
  assert.ok(tampered.report.errors.length > 0);

  // A package carrying a protected asset cannot even be built.
  await assert.rejects(() => buildPackage(new Map([
    ["scenes/main.json", "{}"], ["character/boy.glb", "fake"],
  ]), manifest({ assets: ["scenes/main.json", "character/boy.glb"] })));
});

test("room join ticket: tamper and expiry are rejected", async () => {
  const secret = "test-secret-at-least-16-chars";
  const token = await signTicket({
    userId: "u1", username: "mehedi", characterType: "boy",
    gameId: "game-e2e", roomId: "room-1",
  }, secret, 1_000, 60);
  assert.equal((await verifyTicket(token, secret, 1_030)).ok, true);
  assert.deepEqual(await verifyTicket(token, secret, 2_000),
    { ok: false, reason: "expired" });
  const [body, sig] = token.split(".");
  const forgedBody = btoa(JSON.stringify({
    userId: "admin", username: "admin", characterType: "boy",
    gameId: "game-e2e", roomId: "room-1", iat: 1_000, exp: 9_999, nonce: "x",
  })).replace(/=/g, "");
  assert.deepEqual(await verifyTicket(`${forgedBody}.${sig}`, secret, 1_030),
    { ok: false, reason: "bad_signature" });
  assert.equal((await verifyTicket(token, "wrong-secret-wrong-secret", 1_030)).ok, false);
  assert.ok(body.length > 0);
});

test("admin authorization: non-admin denied, moderator subset, audit + session revoke", async () => {
  const store = new FakeAdminStore();
  const mk = (id: string, roles: AdminUser["roles"]): AdminUser => ({
    id, username: id, email: `${id}@example.com`, roles,
    isAdmin: roles.includes("admin"), developerEnabled: false,
    suspendedAt: null, createdAt: "2026-01-01T00:00:00Z",
  });
  store.users.set("root", mk("root", ["admin"]));
  store.users.set("mod", mk("mod", ["moderator"]));
  store.users.set("bad", mk("bad", ["player"]));
  store.sessions.set("bad", 2);
  const svc = new AdminService(store);
  const player: Actor = { id: "bad", username: "bad", roles: ["player"] };
  const mod: Actor = { id: "mod", username: "mod", roles: ["moderator"] };

  await assert.rejects(() => svc.suspendUser(player, "mod"), AuthorizationError);
  await assert.rejects(() => svc.setFeatureFlag(player, "voice_enabled", false), AuthorizationError);
  await assert.rejects(() => svc.setFeatureFlag(mod, "voice_enabled", false), AuthorizationError);
  await assert.rejects(() => svc.setAdminRole(mod, "bad", true), AuthorizationError);

  const { sessionsRevoked } = await svc.suspendUser(mod, "bad", "abuse");
  assert.equal(sessionsRevoked, 2);
  assert.equal(store.sessions.get("bad"), 0);
  assert.equal(store.audit.length, 1);
  assert.equal(store.audit[0].action, "user.suspend");
  assert.equal(store.audit[0].actorId, "mod");
});

test("logic E2E: register -> developer -> draft -> package -> publish -> discovery -> room -> movement", async () => {
  // 1. Registration-shaped validation (same validators the API Worker uses).
  assert.equal(validateEmail("dev@example.com"), null);
  assert.equal(validateUsername("Dev_One"), null);
  assert.equal(validatePassword("Str0ngPassw0rd"), null);
  assert.equal(validateGameTitle("Sky Obby"), null);

  // 2. One account: player + developer permission, Boy character selected.
  const store = new FakeAdminStore();
  const dev: AdminUser = {
    id: "dev-e2e", username: "Dev_One", email: "dev@example.com",
    roles: ["player", "developer"], isAdmin: false, developerEnabled: true,
    suspendedAt: null, createdAt: "2026-01-01T00:00:00Z",
  };
  const root: AdminUser = { ...dev, id: "root", username: "root", roles: ["admin"], isAdmin: true };
  store.users.set(dev.id, dev); store.users.set(root.id, root);

  // 3. Draft game + version, package built and validated.
  store.games.set("game-e2e", {
    id: "game-e2e", developerId: dev.id, title: "Sky Obby",
    status: "draft" as never, currentVersionId: null, playCount: 0,
  });
  store.games.set("game-hidden", {
    id: "game-hidden", developerId: dev.id, title: "Secret",
    status: "draft" as never, currentVersionId: null, playCount: 0,
  });
  const built = await buildPackage(new Map([
    ["scenes/main.json", JSON.stringify({ name: "main", spawn: [0, 1, 0] })],
    ["scripts/main.js", 'game.showMessage("Welcome!")'],
  ]), manifest());
  assert.equal((await parsePackage(built.bytes)).ok, true);

  // 4. Upload pipeline state machine: draft -> processing -> in_review.
  let status = transitionVersion("draft", "submit");
  status = transitionVersion(status, "validation_passed");
  assert.equal(status, "in_review");
  store.versions.push({ id: "ver-e2e", gameId: "game-e2e", version: "1.0.0", status: status as never });
  store.games.get("game-e2e")!.status = "in_review" as never;

  // 5. Admin approves -> published; discovery shows only published games.
  const svc = new AdminService(store);
  const admin: Actor = { id: "root", username: "root", roles: ["admin"], isAdmin: true };
  await svc.approveVersion(admin, "ver-e2e");
  const discovery = [...store.games.values()].filter((g) => g.status === ("published" as never));
  assert.deepEqual(discovery.map((g) => g.id), ["game-e2e"]);
  assert.equal(store.audit.at(-1)?.action, "game.version_approved");

  // 6. Player gets a room ticket and moves legally; teleport is rejected.
  const secret = "e2e-secret-at-least-16-chars";
  const ticket = await signTicket({
    userId: dev.id, username: dev.username, characterType: "boy",
    gameId: "game-e2e", roomId: "room-e2e",
  }, secret, 5_000, 60);
  const check = await verifyTicket(ticket, secret, 5_010);
  assert.equal(check.ok, true);
  assert.equal(validateMovement({ x: 0, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }, 1, "walk").ok, true);
  assert.equal(validateMovement({ x: 0, y: 1, z: 0 }, { x: 60, y: 1, z: 0 }, 1, "run").ok, false);
});
