import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

/*
  COROS: "Build on COROS MCP" (self-serve, no application). Each member signs in to
  COROS with OAuth 2.0 and STRIDES writes workouts to their own calendar through the
  COROS MCP server. Standard MCP authorization: discovery, dynamic client registration,
  PKCE. Everything COROS-specific lives in this file.
*/

const MCP_URL = process.env.COROS_MCP_URL || "https://mcp.coros.com/mcp";
const PROTOCOL = "2025-06-18";
const cfg = () => getStore({ name: "coros-config", consistency: "strong" });

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`COROS discovery ${new URL(url).pathname} failed (${res.status})`);
  return res.json();
}

/* Finds COROS's sign-in server from the MCP server's published metadata (cached). */
async function authServer() {
  const store = cfg();
  const cached = await store.get("auth-server", { type: "json" });
  if (cached && Date.now() - cached.at < 24 * 3600 * 1000) return cached.meta;
  const u = new URL(MCP_URL);
  let resourceMeta = null;
  for (const path of [`/.well-known/oauth-protected-resource${u.pathname}`, "/.well-known/oauth-protected-resource"]) {
    try { resourceMeta = await getJson(u.origin + path); break; } catch { /* try next */ }
  }
  const issuer = (resourceMeta && resourceMeta.authorization_servers && resourceMeta.authorization_servers[0]) || u.origin;
  const iu = new URL(issuer);
  const suffix = iu.pathname === "/" ? "" : iu.pathname;
  let meta = null;
  for (const path of [`/.well-known/oauth-authorization-server${suffix}`, `/.well-known/openid-configuration${suffix}`, `${suffix}/.well-known/openid-configuration`]) {
    try { meta = await getJson(iu.origin + path); break; } catch { /* try next */ }
  }
  if (!meta || !meta.authorization_endpoint || !meta.token_endpoint) throw new Error("Couldn't find COROS's sign-in server");
  await store.setJSON("auth-server", { at: Date.now(), meta });
  return meta;
}

/* Registers STRIDES with COROS once per redirect address (dynamic client registration). */
async function client(redirectUri) {
  if (process.env.COROS_CLIENT_ID) {
    return { client_id: process.env.COROS_CLIENT_ID, client_secret: process.env.COROS_CLIENT_SECRET || undefined };
  }
  const store = cfg();
  const key = "client-" + crypto.createHash("sha256").update(redirectUri).digest("hex").slice(0, 16);
  const saved = await store.get(key, { type: "json" });
  if (saved) return saved;
  const meta = await authServer();
  if (!meta.registration_endpoint) throw new Error("COROS needs a client ID for STRIDES (no self-registration offered)");
  const res = await fetch(meta.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: "STRIDES",
      client_uri: new URL(redirectUri).origin,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none"
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.client_id) throw new Error(`COROS client registration failed (${res.status})`);
  const c = { client_id: data.client_id, client_secret: data.client_secret };
  await store.setJSON(key, c);
  return c;
}

export function corosReady() { return true; }

export async function corosAuthorizeUrl({ verifier, state, redirectUri }) {
  const meta = await authServer();
  const c = await client(redirectUri);
  const p = new URLSearchParams({
    response_type: "code",
    client_id: c.client_id,
    redirect_uri: redirectUri,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    resource: MCP_URL
  });
  if (Array.isArray(meta.scopes_supported) && meta.scopes_supported.length) p.set("scope", meta.scopes_supported.join(" "));
  return `${meta.authorization_endpoint}?${p}`;
}

async function token(params, redirectUri) {
  const meta = await authServer();
  const c = await client(redirectUri);
  const body = new URLSearchParams({ client_id: c.client_id, resource: MCP_URL, ...params });
  if (c.client_secret) body.set("client_secret", c.client_secret);
  const res = await fetch(meta.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.access_token) throw new Error(`COROS token request failed (${res.status})`);
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token || params.refresh_token || null,
    expiresAt: Date.now() + (Number(d.expires_in || 3600) - 120) * 1000
  };
}

export function corosExchange({ code, verifier, redirectUri }) {
  return token({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri }, redirectUri);
}

export async function corosFreshToken(member, save, redirectUri) {
  const c = member.coros;
  if (!c || !c.accessToken) throw new Error("Not connected to COROS");
  if (c.expiresAt > Date.now()) return c.accessToken;
  if (!c.refreshToken) throw new Error("COROS connection expired");
  const t = await token({ grant_type: "refresh_token", refresh_token: c.refreshToken }, redirectUri);
  member.coros = { ...c, ...t };
  await save(member);
  return t.accessToken;
}

/* ---------- minimal MCP client (streamable HTTP) ---------- */

function parseBody(text, contentType) {
  if ((contentType || "").includes("text/event-stream")) {
    const msgs = text.split(/\n\n+/).map((chunk) => chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join(""))
      .filter(Boolean).map((d) => { try { return JSON.parse(d); } catch { return null; } }).filter(Boolean);
    return msgs.find((m) => m.result || m.error) || msgs[msgs.length - 1] || null;
  }
  try { return JSON.parse(text); } catch { return null; }
}

async function rpc(accessToken, sessionId, payload) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${accessToken}`,
    "mcp-protocol-version": PROTOCOL
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;
  const res = await fetch(MCP_URL, { method: "POST", headers, body: JSON.stringify(payload) });
  const text = await res.text();
  if (res.status === 401) throw new Error("COROS connection expired");
  if (!res.ok && res.status !== 202) throw new Error(`COROS MCP ${payload.method} failed (${res.status})`);
  return { msg: parseBody(text, res.headers.get("content-type")), sessionId: res.headers.get("mcp-session-id") || sessionId };
}

async function openSession(accessToken) {
  const init = await rpc(accessToken, null, {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "STRIDES", version: "1.0" } }
  });
  await rpc(accessToken, init.sessionId, { jsonrpc: "2.0", method: "notifications/initialized" });
  return init.sessionId;
}

export async function corosCallTool(accessToken, name, args) {
  const sid = await openSession(accessToken);
  const { msg } = await rpc(accessToken, sid, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } });
  if (!msg) throw new Error(`COROS ${name}: empty reply`);
  if (msg.error) throw new Error(`COROS ${name}: ${msg.error.message || "error"}`);
  if (msg.result && msg.result.isError) {
    const t = (msg.result.content || []).map((c) => c.text).filter(Boolean).join(" ").slice(0, 300);
    throw new Error(`COROS ${name}: ${t || "refused"}`);
  }
  return msg.result;
}

export async function corosListTools(accessToken) {
  const sid = await openSession(accessToken);
  const { msg } = await rpc(accessToken, sid, { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} });
  return (msg && msg.result && msg.result.tools) || [];
}

/* ---------- STRIDES session → COROS workout ---------- */
export { toCorosCourse } from "./coros-course.mjs";
import { toCorosCourse } from "./coros-course.mjs";

export async function sendCorosWorkout(accessToken, session) {
  if (!session.date) throw new Error("Session needs a date");
  return corosCallTool(accessToken, "createScheduledWorkout", {
    date: session.date.replace(/-/g, ""),
    course: toCorosCourse(session)
  });
}
