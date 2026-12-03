import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

export const GROUPS = ["All members"];

export const members = () => getStore({ name: "members", consistency: "strong" });
export const sessions = () => getStore({ name: "sessions", consistency: "strong" });
export const oauthStates = () => getStore({ name: "oauth-states", consistency: "strong" });

export function siteUrl(req) {
  // Netlify sets URL to the site's main address (https://runstrides.ca once the domain is live).
  return (process.env.SITE_URL || process.env.URL || new URL(req.url).origin).replace(/\/$/, "");
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers }
  });
}

export function redirect(location, headers = {}) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", ...headers } });
}

export async function readJson(req) {
  try { return await req.json(); } catch { return null; }
}

export function newId(bytes = 12) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function clean(value, max = 120) {
  return String(value ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
}

export async function listAll(store) {
  const { blobs } = await store.list();
  const out = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return out.filter(Boolean);
}

/* ---------- coach login (one shared password, signed cookie) ---------- */

const COOKIE = "strides_coach";
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is not set (needs 16+ characters).");
  return s;
}

function sign(value) {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

/* Short proof that a browser just connected this member, so it can add a first name. */
export function memberToken(id) {
  return sign("member:" + id).slice(0, 24);
}
export function memberTokenOk(id, token) {
  let expected;
  try { expected = memberToken(String(id || "")); } catch { return false; }
  const t = String(token || "");
  return t.length === expected.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(expected));
}

export function passwordMatches(given) {
  const real = process.env.COACH_PASSWORD;
  if (!real) return false;
  const a = crypto.createHash("sha256").update(String(given ?? "")).digest();
  const b = crypto.createHash("sha256").update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

export function coachCookie() {
  const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE);
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}

export function clearCoachCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function isCoach(req) {
  const raw = req.headers.get("cookie") || "";
  const match = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!match) return false;
  const [exp, sig] = match.slice(COOKIE.length + 1).split(".");
  if (!exp || !sig) return false;
  let expected;
  try { expected = sign(exp); } catch { return false; }
  const ok = sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  return ok && Number(exp) > Date.now() / 1000;
}

export function notCoach() {
  return json({ error: "Please log in again." }, 401);
}

/* Members as the coach page sees them: never includes Garmin tokens. */
export function publicMember(m) {
  return {
    id: m.id, name: m.name || "", email: m.email || "", group: m.group, createdAt: m.createdAt,
    garminConnected: Boolean(m.garmin && m.garmin.refreshToken),
    garminConnectedAt: m.garmin ? m.garmin.connectedAt : null,
    corosConnected: Boolean(m.coros && m.coros.accessToken),
    watch: m.watch || "garmin"
  };
}
