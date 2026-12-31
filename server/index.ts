import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { RUNTIME_REQUEST_TIMEOUT_MS } from "./runtime-timeout.js";
import { projectsRouteAllowed, pairingBody } from "./projects-routes.js";
import { afterGoogle, finishGoogle, googleConfig, GOOGLE_STATE_TTL_MS, readStateCookie, sameString, startGoogle, stateCookie, usernameFor, type GoogleEnv, type GoogleMode } from "./google-oauth.js";
import { isRemoteDesktopView, remoteDesktopRouteAllowed, remoteRedirectAllowed, remoteViewBase, REMOTE_REQUEST_HEADERS, REMOTE_RESPONSE_HEADERS } from "./remote-desktop.js";

function initializeDatabase(): Database {
  const dbPath = resolve("./data/toolsmith-console.sqlite");
  mkdirSync(dirname(dbPath), { recursive: true });
  const previousUmask = process.umask(0o077);
  let database: Database;
  try {
    database = new Database(dbPath, { create: true });
  } finally {
    process.umask(previousUmask);
  }
  database.run("PRAGMA journal_mode = WAL");
  database.run("PRAGMA foreign_keys = ON");
  try {
    chmodSync(dirname(dbPath), 0o700);
    chmodSync(dbPath, 0o600);
    chmodSync(dbPath + "-wal", 0o600);
    chmodSync(dbPath + "-shm", 0o600);
  } catch {}
  database.run("CREATE TABLE IF NOT EXISTS instances (id TEXT PRIMARY KEY, name TEXT NOT NULL, base_url TEXT NOT NULL, credential TEXT, status TEXT NOT NULL DEFAULT 'unknown', version TEXT, last_seen_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
  database.run("CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)");
  database.run("CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL)");
  database.run("CREATE TABLE IF NOT EXISTS auth_recovery_challenges (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)");
  database.run("CREATE TABLE IF NOT EXISTS auth_recovery_attempts (ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_started_at INTEGER NOT NULL, blocked_until INTEGER NOT NULL DEFAULT 0)");
  migrateMultiUser(database);
  migrateConsoleMode(database);
  return database;
}
/**
 * Multi-user (same change as migrations/0003_multi_user.sql for D1): users get an
 * email, display name, avatar and role; Google identities and OAuth state get
 * their own tables; every instance has an owner. Instances that existed before
 * belong to the first account, which becomes the owner.
 */
/** Full or Server console mode, per instance (same change as migrations/0004_console_mode.sql for D1). */
function migrateConsoleMode(database: Database) {
  const columns = new Set((database.query("PRAGMA table_info(instances)").all() as { name: string }[]).map((c) => c.name));
  if (!columns.has("console_mode")) database.run("ALTER TABLE instances ADD COLUMN console_mode TEXT NOT NULL DEFAULT 'full'");
}

function migrateMultiUser(database: Database) {
  const columns = (table: string) => new Set((database.query(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  const users = columns("auth_users");
  if (!users.has("email")) database.run("ALTER TABLE auth_users ADD COLUMN email TEXT");
  if (!users.has("display_name")) database.run("ALTER TABLE auth_users ADD COLUMN display_name TEXT");
  if (!users.has("avatar_url")) database.run("ALTER TABLE auth_users ADD COLUMN avatar_url TEXT");
  if (!users.has("role")) database.run("ALTER TABLE auth_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  if (!columns("instances").has("owner_id")) database.run("ALTER TABLE instances ADD COLUMN owner_id TEXT REFERENCES auth_users(id) ON DELETE CASCADE");
  database.run("CREATE INDEX IF NOT EXISTS instances_owner_idx ON instances(owner_id, created_at)");
  database.run("CREATE TABLE IF NOT EXISTS auth_identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE, email TEXT, created_at TEXT NOT NULL, PRIMARY KEY (provider, subject))");
  database.run("CREATE UNIQUE INDEX IF NOT EXISTS auth_identities_user_idx ON auth_identities(provider, user_id)");
  database.run("CREATE TABLE IF NOT EXISTS auth_oauth_states (state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, mode TEXT NOT NULL, user_id TEXT, expires_at INTEGER NOT NULL)");
  const first = database.query("SELECT id FROM auth_users ORDER BY created_at LIMIT 1").get() as { id: string } | null;
  if (first) {
    if (!database.query("SELECT 1 FROM auth_users WHERE role='owner' LIMIT 1").get()) database.query("UPDATE auth_users SET role='owner' WHERE id=?").run(first.id);
    database.query("UPDATE instances SET owner_id=? WHERE owner_id IS NULL").run(first.id);
  }
}
let database: Database | undefined;
const db = new Proxy({} as Database, {
  get(_target, property) {
    database ??= initializeDatabase();
    const value = Reflect.get(database, property, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const recoveryWindowMs = 15 * 60 * 1000;
function recoveryIpKey(req: Request): string {
  const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
  return hashToken(ip);
}
function recoveryRateLimited(req: Request): boolean {
  const key = recoveryIpKey(req), now = Date.now();
  const row = db.query("SELECT attempts,window_started_at,blocked_until FROM auth_recovery_attempts WHERE ip_hash=?").get(key) as { attempts: number; window_started_at: number; blocked_until: number } | null;
  if (row?.blocked_until && row.blocked_until > now) return true;
  if (!row || now - row.window_started_at >= recoveryWindowMs) {
    db.query("INSERT INTO auth_recovery_attempts (ip_hash,attempts,window_started_at,blocked_until) VALUES (?,0,?,0) ON CONFLICT(ip_hash) DO UPDATE SET attempts=0,window_started_at=excluded.window_started_at,blocked_until=0").run(key, now);
    return false;
  }
  return row.attempts >= 5;
}
function recordRecoveryFailure(req: Request): void {
  const key = recoveryIpKey(req), now = Date.now();
  const row = db.query("SELECT attempts,window_started_at FROM auth_recovery_attempts WHERE ip_hash=?").get(key) as { attempts: number; window_started_at: number } | null;
  const expired = !row || now - row.window_started_at >= recoveryWindowMs;
  const attempts = expired ? 1 : row.attempts + 1;
  db.query("INSERT INTO auth_recovery_attempts (ip_hash,attempts,window_started_at,blocked_until) VALUES (?,?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET attempts=excluded.attempts,window_started_at=excluded.window_started_at,blocked_until=excluded.blocked_until").run(key, attempts, expired ? now : row.window_started_at, attempts >= 5 ? now + recoveryWindowMs : 0);
}
function recoveryTokenMatches(provided: string, configured: string): boolean {
  return timingSafeEqual(createHash("sha256").update(provided).digest(), createHash("sha256").update(configured).digest());
}
const cookieName = "toolsmith_console_session";
function requestUsesHttps(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin) {
    try { return new URL(origin).protocol === "https:"; } catch {}
  }
  return new URL(req.url).protocol === "https:";
}
function sessionToken(req: Request): string | null {
  const cookie = req.headers.get("cookie") ?? "";
  const part = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(cookieName + "="));
  return part ? decodeURIComponent(part.slice(cookieName.length + 1)) : null;
}
type SessionUser = { id: string; username: string; password_hash: string; email: string | null; display_name: string | null; avatar_url: string | null; role: string };
function currentUser(req: Request): SessionUser | null {
  const token = sessionToken(req);
  if (!token) return null;
  return db.query("SELECT u.id,u.username,u.password_hash,u.email,u.display_name,u.avatar_url,u.role FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").get(hashToken(token), Date.now()) as SessionUser | null;
}
function newSession(userId: string) {
  const token = randomUUID() + randomUUID();
  db.query("INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").run(hashToken(token), userId, Date.now() + 30 * 24 * 60 * 60 * 1000);
  return token;
}
const publicUser = (u: SessionUser | null) => u ? {
  username: u.username,
  displayName: u.display_name ?? u.username,
  email: u.email,
  avatarUrl: u.avatar_url,
  role: u.role,
  hasPassword: Boolean(u.password_hash),
  googleLinked: Boolean(db.query("SELECT 1 FROM auth_identities WHERE provider='google' AND user_id=?").get(u.id)),
} : null;
function sessionCookie(token: string, maxAge: number, secure: boolean) {
  return cookieName + "=" + encodeURIComponent(token) + "; Path=/control; HttpOnly; SameSite=Strict; Max-Age=" + maxAge + (secure ? "; Secure" : "");
}
function authSend(data: unknown, cookie: string, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store", "set-cookie": cookie } });
}

type Row = { id: string; name: string; base_url: string; status: string; version: string | null; last_seen_at: string | null; created_at: string; updated_at: string; console_mode?: string | null };
const consoleModeOf = (value: unknown): "full" | "server" => (value === "server" ? "server" : "full");
const publicInstance = (r: Row) => ({ id: r.id, name: r.name, baseUrl: r.base_url, status: r.status, ...(r.version ? { version: r.version } : {}), ...(r.last_seen_at ? { lastSeenAt: r.last_seen_at } : {}), createdAt: r.created_at, updatedAt: r.updated_at, consoleMode: consoleModeOf(r.console_mode) });
// Every instance query is scoped to its owner: users never see each other's instances.
const getRow = (id: string, ownerId: string) => db.query("SELECT id,name,base_url,status,version,last_seen_at,created_at,updated_at,console_mode FROM instances WHERE id = ? AND owner_id = ?").get(id, ownerId);
const listRows = (ownerId: string) => db.query("SELECT id,name,base_url,status,version,last_seen_at,created_at,updated_at,console_mode FROM instances WHERE owner_id = ? ORDER BY created_at DESC").all(ownerId);
const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (code: string, message: string, status = 400) => send({ error: { code, message } }, status);
const readJson = async (req: Request) => {
  try { return await req.json() as Record<string, unknown>; } catch { throw new Error("Request body must be valid JSON"); }
};
function validateBaseUrl(value: unknown): URL {
  if (typeof value !== "string" || !value.trim()) throw new Error("baseUrl is required");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("baseUrl must be a valid URL"); }
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS URLs are supported");
  if (url.username || url.password || url.search || url.hash) throw new Error("URL must not include credentials, query, or fragment");
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error("HTTPS is required except for loopback development instances");
  if (url.port && (!/^\d+$/.test(url.port) || Number(url.port) < 1 || Number(url.port) > 65535)) throw new Error("Invalid port");
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}
function safeName(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("name is required");
  const name = value.trim();
  if (name.length > 80) throw new Error("name must be 80 characters or fewer");
  return name;
}
async function checkHealth(id: string, ownerId: string) {
  const row = db.query("SELECT id,base_url,credential FROM instances WHERE id = ? AND owner_id = ?").get(id, ownerId) as { id: string; base_url: string; credential: string | null } | null;
  if (!row) return fail("NOT_FOUND", "Instance not found", 404);
  const checkedAt = new Date().toISOString(), started = performance.now();
  try {
    const url = validateBaseUrl(row.base_url);
    url.pathname = (url.pathname + "/api/dashboard").replace(/\/+/g, "/");
    const headers = new Headers({ accept: "application/json" });
    if (row.credential) headers.set("authorization", "Bearer " + row.credential);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(4000), redirect: "error" });
    if (!response.ok) throw new Error("Runtime returned HTTP " + response.status);
    db.query("UPDATE instances SET status='online', last_seen_at=?, updated_at=? WHERE id=?").run(checkedAt, checkedAt, id);
    return send({ status: "online", checkedAt, latencyMs: Math.round(performance.now() - started) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Health check failed";
    db.query("UPDATE instances SET status='offline', updated_at=? WHERE id=?").run(checkedAt, id);
    return send({ status: "offline", checkedAt, latencyMs: Math.round(performance.now() - started), error: message });
  }
}

async function testConnection(baseUrlValue: unknown, credentialValue: unknown) {
  const started = performance.now();
  const checkedAt = new Date().toISOString();
  try {
    const credential = typeof credentialValue === "string" ? credentialValue.trim() : "";
    if (!credential) throw new Error("Bearer token is required");
    if (credential.length > 4096) throw new Error("credential is too long");
    const url = validateBaseUrl(baseUrlValue);
    url.pathname = (url.pathname + "/api/dashboard").replace(/\/+/g, "/");
    const response = await fetch(url, {
      headers: { accept: "application/json", authorization: "Bearer " + credential },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Runtime returned HTTP " + response.status);
    if (!(response.headers.get("content-type") ?? "").includes("application/json")) throw new Error("Runtime did not return a JSON dashboard response");
    await response.json();
    return send({ status: "online", checkedAt, latencyMs: Math.round(performance.now() - started) });
  } catch (e) {
    return fail("CONNECTION_FAILED", e instanceof Error ? e.message : "Connection test failed", 502);
  }
}

function runtimeRouteAllowed(path: string, method: string): boolean {
  if (remoteDesktopRouteAllowed(path, method)) return true;
  if (projectsRouteAllowed(path, method)) return true;
  const exact: Record<string, string[]> = {
    "/api/root-commands": ["GET", "PUT"],
    "/api/root-commands/password": ["PUT"],
    "/api/dashboard": ["GET"],
    "/api/events": ["GET"],
    "/api/events/watch": ["POST"],
    "/api/tunnels": ["GET", "POST"],
    "/api/processes": ["GET"],
    "/api/processes/memory": ["GET"],
    "/api/processes/leftovers/stop": ["POST"],
    "/api/tunnels/status": ["GET"],
    "/api/tunnels/events": ["GET"],
    "/api/terminals": ["GET", "POST"],
    "/api/tools": ["GET"],
    "/api/upstream": ["GET", "POST"],
    "/api/logs": ["GET"],
    "/api/approvals": ["GET"],
    "/api/approvals/clear": ["POST"],
    "/api/credentials": ["GET", "POST"],
    "/api/shortcuts": ["GET", "POST"],
    "/api/profile": ["GET", "PUT"],
    "/api/workspace": ["GET", "DELETE"],
    "/api/workspace/state": ["GET"],
    "/api/workspace/pins": ["POST", "DELETE"],
    "/api/workspace/pins/order": ["PUT"],
    "/api/workspace/favorites": ["POST", "DELETE"],
    "/api/workspace/recents": ["POST", "DELETE"],
    "/api/workspace/prefs": ["PUT"],
    "/api/workspace/editor-session": ["GET", "PUT"],
    "/api/workspace/git-status": ["GET"],
    "/api/workspace/git-diff": ["GET"],
    "/api/workspace/file": ["GET", "PUT"],
    "/api/workspace/preview": ["GET"],
    "/api/workspace/download": ["GET"],
    "/api/workspace/stat": ["GET"],
    "/api/workspace/create": ["POST"],
    "/api/workspace/rename": ["POST"],
    "/api/workspace/duplicate": ["POST"],
    "/api/workspace/move": ["POST"],
  };
  if (exact[path]?.includes(method)) return true;
  // Server Mode (read-only monitoring), plus its list of custom log files.
  if (new RegExp("^/api/server/(overview|service|logs|logs/stream|ports|nginx/summary|schedule|disk|disk/folders|security/firewall|security/certificates|processes)$").test(path)) return method === "GET";
  if (path === "/api/server/log-files") return method === "GET" || method === "PUT";
  // Server Mode actions: a fixed list checked again by the runtime, off until enabled per instance.
  if (path === "/api/server/actions/settings") return method === "GET" || method === "PUT";
  if (path === "/api/server/actions/history" || path === "/api/server/actions/available") return method === "GET";
  if (path === "/api/server/actions/run") return method === "POST";
  if (path === "/api/server/processes/stop") return method === "POST";
  if (path === "/api/server/actions/docker-prune") return method === "GET" || method === "POST";
  if (new RegExp("^/api/terminals/[^/]+$").test(path)) return method === "DELETE";
  if (new RegExp("^/api/processes/[^/]+$").test(path)) return method === "DELETE";
  if (new RegExp("^/api/tunnels/[^/]+$").test(path)) return method === "GET";
  if (new RegExp("^/api/tunnels/[^/]+/logs$").test(path)) return method === "GET";
  if (new RegExp("^/api/tunnels/[^/]+/stop$").test(path)) return method === "POST" || method === "DELETE";
  if (new RegExp("^/api/tools/sections/(read_only|edit_delete|other)/permission$").test(path)) return method === "PATCH";
  if (new RegExp("^/api/tools/[^/]+$").test(path)) return method === "PATCH";
  if (new RegExp("^/api/upstream/[^/]+$").test(path)) return method === "GET" || method === "PATCH" || method === "DELETE";
  if (new RegExp("^/api/upstream/[^/]+/test$").test(path)) return method === "POST";
  if (new RegExp("^/api/upstream/[^/]+/reconnect$").test(path)) return method === "POST";
  if (new RegExp("^/api/upstream/[^/]+/tools/.+$").test(path)) return method === "PATCH";
  if (new RegExp("^/api/approvals/[^/]+/(approve|deny)$").test(path)) return method === "POST";
  if (/^\/api\/shortcuts\/[0-9a-f-]{36}$/.test(path)) return method === "PATCH" || method === "DELETE";
  if (new RegExp("^/api/credentials/[0-9a-f-]{36}$").test(path)) return method === "PATCH" || method === "DELETE";
  return false;
}

async function proxyRuntime(req: Request, instanceId: string, ownerId: string, path: string, incoming: URL) {
  const row = db.query("SELECT base_url,credential FROM instances WHERE id = ? AND owner_id = ?").get(instanceId, ownerId) as { base_url: string; credential: string | null } | null;
  if (!row) return fail("NOT_FOUND", "Instance not found", 404);
  if (!path.startsWith("/api/") || path.includes("\\") || /%2f|%5c/i.test(path) || path.split("/").includes(".."))
    return fail("INVALID_RUNTIME_PATH", "Invalid runtime path", 400);
  if (!runtimeRouteAllowed(path, req.method)) return fail("RUNTIME_ROUTE_NOT_ALLOWED", "This runtime route or method is not allowed", 403);
  try {
    const target = validateBaseUrl(row.base_url);
    target.pathname = (target.pathname + path).replace(/\/+/g, "/");
    target.search = incoming.search;
    const headers = new Headers();
    for (const key of ["accept", "content-type", "range", "if-none-match", "if-modified-since"]) {
      const value = req.headers.get(key);
      if (value) headers.set(key, value);
    }
    if (row.credential) headers.set("authorization", "Bearer " + row.credential);
    // Server actions are written to the runtime's history with who asked for them.
    if ((path.startsWith("/api/server/actions/") || path === "/api/server/processes/stop") && req.method !== "GET") {
      const actor = db.query("SELECT username, display_name FROM auth_users WHERE id = ?").get(ownerId) as { username: string; display_name: string | null } | null;
      if (actor) headers.set("x-toolsmith-actor-name", encodeURIComponent(actor.display_name || actor.username));
    }
    const remoteView = isRemoteDesktopView(path);
    const viewBase = remoteView ? remoteViewBase(incoming) : "";
    if (remoteView) {
      for (const key of REMOTE_REQUEST_HEADERS) {
        const value = req.headers.get(key);
        if (value) headers.set(key, value);
      }
      headers.set("x-toolsmith-base", viewBase);
    }
    const init: RequestInit = { method: req.method, headers, redirect: remoteView ? "manual" : "error" };
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (/^\/api\/projects\/[^/]+\/brain\/(preview|join)$/.test(path)) {
        const body = await pairingBody(req, path, async hubId => (getRow(hubId, ownerId) as Row | null)?.base_url);
        if (!body) return fail("INVALID_HUB", "Pilih hub terdaftar dengan alamat yang valid.", 400);
        init.body = body;
      } else {
        init.body = await req.arrayBuffer();
      }
    }
    // A live log stream ends with the browser tab, so the runtime stops its log
    // followers right away instead of holding one of its few stream slots.
    if (path === "/api/server/logs/stream") init.signal = req.signal;
    else if (path !== "/api/events" && path !== "/api/tunnels/events") init.signal = AbortSignal.timeout(RUNTIME_REQUEST_TIMEOUT_MS);
    const upstream = await fetch(target, init);
    if (remoteView && upstream.status >= 300 && upstream.status < 400 && !remoteRedirectAllowed(upstream.headers.get("location"), viewBase))
      return fail("RUNTIME_REDIRECT_BLOCKED", "The runtime endpoint returned a redirect outside the viewer.", 502);
    const responseHeaders = new Headers();
    for (const key of ["content-type", "cache-control", "content-disposition", "etag", "last-modified", "accept-ranges", "content-range", ...(remoteView ? [...REMOTE_RESPONSE_HEADERS, "location"] : [])]) {
      const value = upstream.headers.get(key);
      if (value) responseHeaders.set(key, value);
    }
    if (path === "/api/events" || path === "/api/tunnels/events" || path === "/api/server/logs/stream") {
      responseHeaders.set("content-type", "text/event-stream; charset=utf-8");
      responseHeaders.set("cache-control", "no-cache, no-store, must-revalidate");
      responseHeaders.set("connection", "keep-alive");
      responseHeaders.set("x-accel-buffering", "no");
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Runtime request failed";
    return fail("RUNTIME_UNAVAILABLE", message, 502);
  }
}


async function upgradeRuntimeSocket(platform: any, instanceId: string, ownerId: string, path: string, incoming: URL): Promise<Response> {
  const row = db.query("SELECT base_url,credential FROM instances WHERE id = ? AND owner_id = ?").get(instanceId, ownerId) as { base_url: string; credential: string | null } | null;
  if (!row) return fail("NOT_FOUND", "Instance not found", 404);
  if (path !== "/api/terminal/socket") {
    return fail("RUNTIME_WEBSOCKET_UNSUPPORTED", "WebSocket route is not allowed", 501);
  }
  let upstream: WebSocket | undefined;
  try {
    const target = validateBaseUrl(row.base_url);
    target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
    target.pathname = (target.pathname + path).replace(/\/+/g, "/");
    target.search = incoming.search;
    const BunWebSocket = WebSocket as unknown as new (
      url: string,
      options?: { headers?: Record<string, string> },
    ) => WebSocket;
    upstream = new BunWebSocket(
      target.toString(),
      row.credential ? { headers: { Authorization: `Bearer ${row.credential}` } } : undefined,
    );
    const data: any = {
      upstream,
      pending: [] as Array<string | ArrayBuffer | Blob>,
      pendingClient: [] as Array<string | ArrayBuffer | Blob>,
      clientReady: false,
      open(ws: any) {
        const state = ws.data as typeof data;
        state.client = ws;
        state.clientReady = true;
        for (const message of state.pending) ws.send(message);
        state.pending.length = 0;
      },
      message(ws: any, message: string | Buffer) {
        const state = ws.data as typeof data;
        if (state.upstream.readyState === WebSocket.OPEN) state.upstream.send(message);
        else state.pendingClient.push(message as string | ArrayBuffer | Blob);
      },
      close(ws: any) { try { (ws.data as typeof data).upstream.close(); } catch {} },
    };
    upstream.addEventListener("open", () => {
      for (const message of data.pendingClient) upstream?.send(message);
      data.pendingClient.length = 0;
    });
    upstream.addEventListener("message", (event) => {
      if (data.clientReady && data.client?.readyState === 1) data.client.send(event.data);
      else data.pending.push(event.data);
    });
    upstream.addEventListener("close", () => {
      if (data.clientReady && data.client?.readyState === 1) data.client.close();
    });
    upstream.addEventListener("error", () => {
      if (data.clientReady && data.client?.readyState === 1) {
        try { data.client.send(JSON.stringify({ type: "error", message: "Runtime WebSocket connection failed" })); } catch {}
        try { data.client.close(1011, "Runtime WebSocket connection failed"); } catch {}
      }
    });
    await new Promise<void>((resolve, reject) => {
      if (upstream?.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const timer = setTimeout(() => reject(new Error("Timed out connecting to runtime terminal")), 5000);
      upstream?.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      upstream?.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Runtime WebSocket connection failed")); }, { once: true });
    });
    const upgraded = Boolean(platform?.upgrade && platform.upgrade(data));
    if (!upgraded) {
      console.error("[terminal-ws] browser upgrade failed", { instanceId, hasPlatform: Boolean(platform), hasUpgrade: typeof platform?.upgrade === "function" });
      upstream.close();
      return fail("WEBSOCKET_UPGRADE_FAILED", "Unable to upgrade terminal connection", 400);
    }
    return new Response(null);
  } catch (error) {
    console.error("[terminal-ws] connection failed", { instanceId, error: error instanceof Error ? error.message : String(error) });
    try { upstream?.close(); } catch {}
    return fail("RUNTIME_UNAVAILABLE", error instanceof Error ? error.message : "Unable to connect terminal", 502);
  }
}


export async function handleControlRequest(req: Request, server?: any): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === "/healthz") return send({ status: "ok", service: "toolsmith-console" });
  if (!url.pathname.startsWith("/control/v1/")) return fail("NOT_FOUND", "Route not found", 404);
  try {
    if (url.pathname === "/control/v1/auth/status" && req.method === "GET") {
      const configured = (db.query("SELECT COUNT(*) AS count FROM auth_users").get() as { count: number }).count > 0;
      const user = currentUser(req);
      return send({ configured, authenticated: !!user, username: user?.username ?? null, user: publicUser(user), google: Boolean(googleConfig(process.env as GoogleEnv, url)) });
    }
    if (url.pathname === "/control/v1/auth/setup" && req.method === "POST") {
      if ((db.query("SELECT COUNT(*) AS count FROM auth_users").get() as { count: number }).count > 0) return fail("ALREADY_CONFIGURED", "An account has already been created", 409);
      const body = await readJson(req);
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!/^[a-z0-9._-]{3,64}$/.test(username)) return fail("INVALID_USERNAME", "Username must be 3–64 characters and use letters, numbers, dots, underscores, or hyphens");
      if (password.length < 8 || password.length > 1024) return fail("INVALID_PASSWORD", "Password must be between 8 and 1024 characters");
      const id = randomUUID();
      db.query("INSERT INTO auth_users (id,username,password_hash,created_at,role) VALUES (?,?,?,?,'owner')").run(id, username, await Bun.password.hash(password), new Date().toISOString());
      const token = newSession(id);
      return authSend({ authenticated: true, username }, sessionCookie(token, 30 * 24 * 60 * 60, requestUsesHttps(req)), 201);
    }
    if (url.pathname === "/control/v1/auth/login" && req.method === "POST") {
      const body = await readJson(req);
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      const user = db.query("SELECT id,username,password_hash FROM auth_users WHERE username = ?").get(username) as { id: string; username: string; password_hash: string } | null;
      // Accounts created with Google have no password until one is set in Settings.
      if (!user || !user.password_hash || !password || !(await Bun.password.verify(password, user.password_hash))) return fail("INVALID_CREDENTIALS", "Username or password is incorrect", 401);
      const token = newSession(user.id);
      return authSend({ authenticated: true, username: user.username }, sessionCookie(token, 30 * 24 * 60 * 60, requestUsesHttps(req)));
    }
    if (url.pathname === "/control/v1/auth/recovery/verify" && req.method === "POST") {
      if (recoveryRateLimited(req)) return fail("RECOVERY_RATE_LIMITED", "Terlalu banyak percobaan. Coba lagi dalam 15 menit.", 429);
      const configuredToken = process.env.TOOLSMITH_ADMIN_RECOVERY_TOKEN ?? "";
      if (configuredToken.length < 32) return fail("RECOVERY_UNAVAILABLE", "Pemulihan password belum dikonfigurasi dengan aman di server.", 503);
      const body = await readJson(req);
      const supplied = typeof body.token === "string" ? body.token : "";
      if (!supplied || supplied.length > 4096 || !recoveryTokenMatches(supplied, configuredToken)) {
        recordRecoveryFailure(req);
        return fail("INVALID_RECOVERY_TOKEN", "Recovery token tidak valid.", 401);
      }
      const now = Date.now();
      db.query("DELETE FROM auth_recovery_challenges WHERE expires_at <= ?").run(now);
      const challenge = randomUUID() + randomUUID();
      db.query("INSERT INTO auth_recovery_challenges (token_hash,expires_at) VALUES (?,?)").run(hashToken(challenge), now + 5 * 60 * 1000);
      db.query("DELETE FROM auth_recovery_attempts WHERE ip_hash=?").run(recoveryIpKey(req));
      return send({ verified: true, challenge, expiresIn: 300 });
    }
    if (url.pathname === "/control/v1/auth/recovery/reset" && req.method === "POST") {
      const body = await readJson(req);
      const challenge = typeof body.challenge === "string" ? body.challenge : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!challenge || challenge.length > 256) return fail("INVALID_RECOVERY_CHALLENGE", "Sesi pemulihan tidak valid atau sudah kedaluwarsa.", 401);
      if (password.length < 8 || password.length > 1024) return fail("INVALID_PASSWORD", "Password harus terdiri dari 8–1024 karakter.");
      const challengeHash = hashToken(challenge), now = Date.now();
      const valid = db.query("SELECT token_hash FROM auth_recovery_challenges WHERE token_hash=? AND expires_at>?").get(challengeHash, now) as { token_hash: string } | null;
      if (!valid) return fail("INVALID_RECOVERY_CHALLENGE", "Sesi pemulihan tidak valid atau sudah kedaluwarsa.", 401);
      // The server recovery token resets the owner account only.
      const user = db.query("SELECT id FROM auth_users ORDER BY role='owner' DESC, created_at LIMIT 1").get() as { id: string } | null;
      if (!user) return fail("NOT_CONFIGURED", "Akun administrator belum dibuat.", 409);
      const newHash = await Bun.password.hash(password);
      db.query("BEGIN IMMEDIATE").run();
      try {
        const consumed = db.query("DELETE FROM auth_recovery_challenges WHERE token_hash=? AND expires_at>?").run(challengeHash, now);
        if (!consumed.changes) throw new Error("Recovery challenge has already been used");
        db.query("UPDATE auth_users SET password_hash=? WHERE id=?").run(newHash, user.id);
        db.query("DELETE FROM auth_sessions WHERE user_id=?").run(user.id);
        db.query("COMMIT").run();
      } catch (error) {
        db.query("ROLLBACK").run();
        throw error;
      }
      return send({ reset: true, message: "Password berhasil diubah. Silakan masuk kembali." });
    }
    if (url.pathname === "/control/v1/auth/google/start" && req.method === "GET") {
      const mode: GoogleMode = url.searchParams.get("mode") === "link" ? "link" : "login";
      const config = googleConfig(process.env as GoogleEnv, url);
      if (!config) return Response.redirect(afterGoogle(url.origin, mode, "google_unavailable"), 302);
      const linkUser = mode === "link" ? currentUser(req) : null;
      if (mode === "link" && !linkUser) return Response.redirect(afterGoogle(url.origin, "login", "session_expired"), 302);
      const start = await startGoogle(config);
      const now = Date.now();
      db.query("DELETE FROM auth_oauth_states WHERE expires_at <= ?").run(now);
      db.query("INSERT INTO auth_oauth_states (state_hash,verifier,nonce,mode,user_id,expires_at) VALUES (?,?,?,?,?,?)").run(hashToken(start.state), start.verifier, start.nonce, mode, linkUser?.id ?? null, now + GOOGLE_STATE_TTL_MS);
      return new Response(null, { status: 302, headers: { location: start.url, "cache-control": "no-store", "set-cookie": stateCookie(start.state, GOOGLE_STATE_TTL_MS / 1000, requestUsesHttps(req) || config.redirectUri.startsWith("https:")) } });
    }
    if (url.pathname === "/control/v1/auth/google/callback" && req.method === "GET") {
      const config = googleConfig(process.env as GoogleEnv, url);
      const origin = config ? new URL(config.redirectUri).origin : url.origin;
      const secure = origin.startsWith("https:");
      const clearState = stateCookie("", 0, secure);
      const back = (mode: GoogleMode, error?: string, session?: string) => {
        const headers = new Headers({ location: afterGoogle(origin, mode, error), "cache-control": "no-store" });
        headers.append("set-cookie", clearState);
        if (session) headers.append("set-cookie", sessionCookie(session, 30 * 24 * 60 * 60, secure));
        return new Response(null, { status: 302, headers });
      };
      const state = url.searchParams.get("state") ?? "";
      const cookieState = readStateCookie(req) ?? "";
      if (!config) return back("login", "google_unavailable");
      if (!state || !cookieState || !sameString(state, cookieState)) return back("login", "invalid_state");
      const stateHash = hashToken(state);
      const row = db.query("SELECT verifier,nonce,mode,user_id FROM auth_oauth_states WHERE state_hash=? AND expires_at>?").get(stateHash, Date.now()) as { verifier: string; nonce: string; mode: GoogleMode; user_id: string | null } | null;
      db.query("DELETE FROM auth_oauth_states WHERE state_hash=?").run(stateHash);
      if (!row) return back("login", "invalid_state");
      const mode = row.mode === "link" ? "link" : "login";
      if (url.searchParams.get("error")) return back(mode, "cancelled");
      const code = url.searchParams.get("code") ?? "";
      if (!code || code.length > 2048) return back(mode, "invalid_request");
      let profile;
      try { profile = await finishGoogle(config, code, row.verifier, row.nonce); }
      catch (error) { return back(mode, error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : "google_failed"); }
      const linked = db.query("SELECT user_id FROM auth_identities WHERE provider='google' AND subject=?").get(profile.subject) as { user_id: string } | null;
      if (mode === "link") {
        if (!row.user_id || !db.query("SELECT 1 FROM auth_users WHERE id=?").get(row.user_id)) return back("login", "session_expired");
        if (linked && linked.user_id !== row.user_id) return back("link", "google_in_use");
        db.query("INSERT INTO auth_identities (provider,subject,user_id,email,created_at) VALUES ('google',?,?,?,?) ON CONFLICT(provider,user_id) DO UPDATE SET subject=excluded.subject,email=excluded.email").run(profile.subject, row.user_id, profile.email, new Date().toISOString());
        db.query("UPDATE auth_users SET email=COALESCE(email,?), display_name=COALESCE(display_name,?), avatar_url=? WHERE id=?").run(profile.email, profile.name, profile.picture, row.user_id);
        return back("link");
      }
      let userId = linked?.user_id ?? null;
      if (userId) {
        db.query("UPDATE auth_users SET email=?, avatar_url=COALESCE(?,avatar_url) WHERE id=?").run(profile.email, profile.picture, userId);
      } else {
        // Open sign-up: any verified Google account gets its own account (and sees only its own instances).
        const username = await usernameFor(profile.email, (name) => Boolean(db.query("SELECT 1 FROM auth_users WHERE username=?").get(name)));
        const first = (db.query("SELECT COUNT(*) AS count FROM auth_users").get() as { count: number }).count === 0;
        userId = randomUUID();
        const createdAt = new Date().toISOString();
        db.query("BEGIN IMMEDIATE").run();
        try {
          db.query("INSERT INTO auth_users (id,username,password_hash,created_at,email,display_name,avatar_url,role) VALUES (?,?,'',?,?,?,?,?)").run(userId, username, createdAt, profile.email, profile.name, profile.picture, first ? "owner" : "user");
          db.query("INSERT INTO auth_identities (provider,subject,user_id,email,created_at) VALUES ('google',?,?,?,?)").run(profile.subject, userId, profile.email, createdAt);
          db.query("COMMIT").run();
        } catch (error) { db.query("ROLLBACK").run(); throw error; }
      }
      return back("login", undefined, newSession(userId));
    }
    if (url.pathname === "/control/v1/auth/logout" && req.method === "POST") {
      const token = sessionToken(req);
      if (token) db.query("DELETE FROM auth_sessions WHERE token_hash = ?").run(hashToken(token));
      return authSend({ authenticated: false }, sessionCookie("", 0, requestUsesHttps(req)));
    }
    if (url.pathname === "/control/v1/account/password" && req.method === "POST") {
      const token = sessionToken(req);
      if (!token) return fail("UNAUTHENTICATED", "Please log in to continue", 401);
      const user = db.query("SELECT u.id,u.password_hash FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").get(hashToken(token), Date.now()) as { id: string; password_hash: string } | null;
      if (!user) return fail("UNAUTHENTICATED", "Please log in to continue", 401);
      const body = await readJson(req);
      const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      // An account created with Google has no password yet; it may set one without a current password.
      if (user.password_hash && (!currentPassword || !(await Bun.password.verify(currentPassword, user.password_hash)))) return fail("INVALID_CURRENT_PASSWORD", "Password saat ini tidak benar.", 400);
      if (newPassword.length < 8 || newPassword.length > 1024) return fail("INVALID_PASSWORD", "Password baru harus terdiri dari 8–1024 karakter.");
      if (currentPassword === newPassword) return fail("PASSWORD_UNCHANGED", "Password baru harus berbeda dari password saat ini.");
      const newHash = await Bun.password.hash(newPassword);
      const newToken = randomUUID() + randomUUID();
      db.query("BEGIN IMMEDIATE").run();
      try {
        db.query("UPDATE auth_users SET password_hash=? WHERE id=?").run(newHash, user.id);
        db.query("DELETE FROM auth_sessions WHERE user_id=?").run(user.id);
        db.query("INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").run(hashToken(newToken), user.id, Date.now() + 30 * 24 * 60 * 60 * 1000);
        db.query("COMMIT").run();
      } catch (error) {
        db.query("ROLLBACK").run();
        throw error;
      }
      return authSend({ changed: true, message: "Password berhasil diubah." }, sessionCookie(newToken, 30 * 24 * 60 * 60, requestUsesHttps(req)));
    }
    if (url.pathname === "/control/v1/account/password/recovery" && req.method === "POST") {
      const token = sessionToken(req);
      const user = token ? db.query("SELECT u.id,u.password_hash FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").get(hashToken(token), Date.now()) as { id: string; password_hash: string } | null : null;
      if (!user) return fail("UNAUTHENTICATED", "Please log in to continue", 401);
      const body = await readJson(req), challenge = typeof body.challenge === "string" ? body.challenge : "", current = typeof body.currentPassword === "string" ? body.currentPassword : "", next = typeof body.newPassword === "string" ? body.newPassword : "";
      if (!challenge || challenge.length > 256) return fail("INVALID_RECOVERY_CHALLENGE", "Sesi pemulihan tidak valid atau kedaluwarsa.", 401);
      if (!current || !(await Bun.password.verify(current, user.password_hash))) return fail("INVALID_CURRENT_PASSWORD", "Password lama tidak benar.", 400);
      if (next.length < 8 || next.length > 1024) return fail("INVALID_PASSWORD", "Password baru harus terdiri dari 8–1024 karakter.");
      if (current === next) return fail("PASSWORD_UNCHANGED", "Password baru harus berbeda dari password lama.");
      const challengeHash = hashToken(challenge), now = Date.now(), nextHash = await Bun.password.hash(next), nextToken = randomUUID() + randomUUID();
      db.query("BEGIN IMMEDIATE").run();
      try {
        const valid = db.query("DELETE FROM auth_recovery_challenges WHERE token_hash=? AND expires_at>?").run(challengeHash, now);
        if (!valid.changes) throw new Error("INVALID_RECOVERY_CHALLENGE");
        db.query("UPDATE auth_users SET password_hash=? WHERE id=?").run(nextHash, user.id);
        db.query("DELETE FROM auth_sessions WHERE user_id=?").run(user.id);
        db.query("INSERT INTO auth_sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").run(hashToken(nextToken), user.id, now + 2592000000);
        db.query("COMMIT").run();
      } catch (error) { db.query("ROLLBACK").run(); if (error instanceof Error && error.message === "INVALID_RECOVERY_CHALLENGE") return fail("INVALID_RECOVERY_CHALLENGE", "Sesi pemulihan tidak valid atau kedaluwarsa.", 401); throw error; }
      return authSend({ changed: true, message: "Password berhasil diubah." }, sessionCookie(nextToken, 2592000, requestUsesHttps(req)));
    }
    const user = url.pathname.startsWith("/control/v1/auth/") ? null : currentUser(req);
    if (!url.pathname.startsWith("/control/v1/auth/") && !user) return fail("UNAUTHENTICATED", "Please log in to continue", 401);
    const ownerId = user?.id ?? "";

    if (url.pathname === "/control/v1/account/google" && req.method === "DELETE") {
      // Keep at least one way in: unlinking needs a password on the account.
      if (!user?.password_hash) return fail("PASSWORD_REQUIRED", "Buat password dulu sebelum memutus akun Google.", 409);
      db.query("DELETE FROM auth_identities WHERE provider='google' AND user_id=?").run(ownerId);
      return send({ unlinked: true });
    }


    const runtimeMatch = url.pathname.match(/^\/control\/v1\/instances\/([^/]+)\/runtime(\/.*)$/);
    if (runtimeMatch && runtimeMatch[2] === "/api/terminal/socket" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      return await upgradeRuntimeSocket(server, decodeURIComponent(runtimeMatch[1]), ownerId, runtimeMatch[2], url);
    }
    if (runtimeMatch) return await proxyRuntime(req, decodeURIComponent(runtimeMatch[1]), ownerId, runtimeMatch[2], url);
    if (url.pathname === "/control/v1/instances" && req.method === "GET") return send({ instances: (listRows(ownerId) as Row[]).map(publicInstance) });
    if (url.pathname === "/control/v1/instances" && req.method === "POST") {
      const body = await readJson(req), name = safeName(body.name);
      const baseUrl = validateBaseUrl(body.baseUrl).toString().replace(/\/$/, "");
      const credential = typeof body.credential === "string" ? body.credential.trim() : "";
      if (!credential) throw new Error("credential is required");
      if (credential.length > 4096) throw new Error("credential is too long");
      const tested = await testConnection(baseUrl, credential);
      if (!tested.ok) return tested;
      const { checkedAt } = await tested.json() as { checkedAt: string };
      const id = randomUUID();
      db.query("INSERT INTO instances (id,name,base_url,credential,status,last_seen_at,created_at,updated_at,owner_id) VALUES (?,?,?,?,'online',?,?,?,?)").run(id, name, baseUrl, credential, checkedAt, checkedAt, checkedAt, ownerId);
      return send({ instance: publicInstance(getRow(id, ownerId) as Row) }, 201);
    }
    const modeMatch = url.pathname.match(/^\/control\/v1\/instances\/([^/]+)\/console-mode$/);
    if (modeMatch && req.method === "PUT") {
      const id = decodeURIComponent(modeMatch[1]!);
      const body = await readJson(req);
      if (body.mode !== "full" && body.mode !== "server") return fail("INVALID_MODE", "Mode must be full or server");
      const result = db.query("UPDATE instances SET console_mode=? WHERE id=? AND owner_id=?").run(body.mode, id, ownerId);
      if (!result.changes) return fail("NOT_FOUND", "Instance not found", 404);
      return send({ instance: publicInstance(getRow(id, ownerId) as Row) });
    }
    const match = url.pathname.match(/^\/control\/v1\/instances\/([^/]+)(?:\/(health-check))?$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (match[2] === "health-check" && req.method === "POST") return await checkHealth(id, ownerId);
      if (!match[2] && req.method === "GET") {
        const row = getRow(id, ownerId) as Row | null;
        return row ? send({ instance: publicInstance(row) }) : fail("NOT_FOUND", "Instance not found", 404);
      }
      if (!match[2] && req.method === "PATCH") {
        const old = db.query("SELECT * FROM instances WHERE id = ? AND owner_id = ?").get(id, ownerId) as { name: string; base_url: string; credential: string | null } | null;
        if (!old) return fail("NOT_FOUND", "Instance not found", 404);
        const body = await readJson(req), name = body.name === undefined ? old.name : safeName(body.name);
        const baseUrl = body.baseUrl === undefined ? old.base_url : validateBaseUrl(body.baseUrl).toString().replace(/\/$/, "");
        const credential = body.credential === undefined ? old.credential : (typeof body.credential === "string" && body.credential.trim() ? body.credential.trim() : null);
        const now = new Date().toISOString();
        db.query("UPDATE instances SET name=?,base_url=?,credential=?,status='unknown',version=NULL,updated_at=? WHERE id=? AND owner_id=?").run(name, baseUrl, credential, now, id, ownerId);
        return send({ instance: publicInstance(getRow(id, ownerId) as Row) });
      }
      if (!match[2] && req.method === "DELETE") {
        const result = db.query("DELETE FROM instances WHERE id = ? AND owner_id = ?").run(id, ownerId);
        return result.changes ? new Response(null, { status: 204 }) : fail("NOT_FOUND", "Instance not found", 404);
      }
    }
    return fail("METHOD_NOT_ALLOWED", "Unsupported route or method", 405);
  } catch (e) { return fail("INVALID_REQUEST", e instanceof Error ? e.message : "Request failed", 400); }
}
