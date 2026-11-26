import crypto from "node:crypto";

/*
  Garmin Connect Developer Program: OAuth 2.0 with PKCE, plus the Training API.

  OAuth endpoints come from Garmin's OAuth2 PKCE specification.
  The Training API paths and workout JSON fields below follow Garmin's Training API
  document as publicly described. Once STRIDES is approved, check them against the
  Training API PDF in the developer portal and adjust here if anything differs.
  Everything Garmin-specific lives in this one file.
*/

const AUTHORIZE_URL = "https://connect.garmin.com/oauth2Confirm";
const TOKEN_URL = "https://connectapi.garmin.com/di-oauth2-service/oauth/token";
const API = "https://apis.garmin.com";
const WORKOUT_URL = `${API}/training-api/workout`;
const SCHEDULE_URL = `${API}/training-api/schedule`;

export function garminReady() {
  return Boolean(process.env.GARMIN_CLIENT_ID && process.env.GARMIN_CLIENT_SECRET);
}

export function newVerifier() {
  return crypto.randomBytes(48).toString("base64url"); // 64 characters, within Garmin's 43–128
}

export function authorizeUrl({ verifier, state, redirectUri }) {
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const p = new URLSearchParams({
    response_type: "code",
    client_id: process.env.GARMIN_CLIENT_ID,
    code_challenge: challenge,
    code_challenge_method: "S256",
    redirect_uri: redirectUri,
    state
  });
  return `${AUTHORIZE_URL}?${p}`;
}

async function tokenRequest(params) {
  const body = new URLSearchParams({
    client_id: process.env.GARMIN_CLIENT_ID,
    client_secret: process.env.GARMIN_CLIENT_SECRET,
    ...params
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Garmin token request failed (${res.status})`);
  return toTokens(data);
}

function toTokens(d) {
  const now = Date.now();
  return {
    accessToken: d.access_token,
    refreshToken: d.refresh_token,
    // Garmin recommends refreshing at least 600 seconds before expiry.
    expiresAt: now + (Number(d.expires_in || 86400) - 600) * 1000,
    refreshExpiresAt: now + Number(d.refresh_token_expires_in || 7776000) * 1000
  };
}

export function exchangeCode({ code, verifier, redirectUri }) {
  return tokenRequest({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri });
}

export function refreshTokens(refreshToken) {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
}

async function api(method, url, accessToken, body) {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${accessToken}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Garmin ${method} ${new URL(url).pathname} failed (${res.status})`);
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text }; }
}

export async function garminUserId(accessToken) {
  const d = await api("GET", `${API}/wellness-api/rest/user/id`, accessToken);
  return d.userId;
}

export async function deregister(accessToken) {
  return api("DELETE", `${API}/wellness-api/rest/user/registration`, accessToken);
}

/* Returns a valid access token for a member, refreshing (and saving) when needed. */
export async function freshToken(member, save) {
  const g = member.garmin;
  if (!g || !g.refreshToken) throw new Error("Not connected to Garmin");
  if (g.accessToken && g.expiresAt > Date.now()) return g.accessToken;
  const t = await refreshTokens(g.refreshToken);
  member.garmin = { ...g, ...t };
  await save(member);
  return t.accessToken;
}

/* ---------- STRIDES session → Garmin workout ---------- */

const EFFORT_RPE = {
  "Easy": "3–4", "Steady": "5–6", "Half marathon": "6–7", "Threshold": "7",
  "10K": "7–8", "5K": "8", "3K": "9", "Mile": "9–10"
};
const INTENSITY = { warmup: "WARMUP", interval: "INTERVAL", stride: "INTERVAL", recovery: "RECOVERY", rest: "REST", cooldown: "COOLDOWN" };

export function stepCue(st) {
  if (st.type === "stride") return "Stride · quick, relaxed";
  if (st.type === "rest") return "Rest";
  if (st.type === "recovery") return `${st.effort} recovery`;
  const base = `${st.effort} effort · RPE ${EFFORT_RPE[st.effort] || ""}`;
  if (st.type === "warmup") return `Warm-up · ${base}`;
  if (st.type === "cooldown") return `Cool-down · ${base}`;
  return base;
}

export function toGarminWorkout(session) {
  let order = 0;
  const one = (st) => {
    const step = {
      type: "WorkoutStep",
      stepOrder: ++order,
      intensity: INTENSITY[st.type] || "ACTIVE",
      description: stepCue(st).slice(0, 100),
      targetType: "OPEN"
    };
    if (st.mode === "time") { step.durationType = "TIME"; step.durationValue = Number(st.value) || 0; }
    else if (st.mode === "lap") { step.durationType = "OPEN"; }
    else { step.durationType = "DISTANCE"; step.durationValue = Number(st.value) || 0; step.durationValueType = "METER"; }
    return step;
  };
  const steps = (session.items || []).map((it) => {
    if (it.kind !== "repeat") return one(it);
    const rep = {
      type: "WorkoutRepeatStep",
      stepOrder: ++order,
      repeatType: "REPEAT_UNTIL_STEPS_CMPLT",
      repeatValue: Number(it.count) || 1,
      steps: []
    };
    rep.steps = (it.steps || []).map(one);
    return rep;
  });
  return {
    workoutName: `STRIDES - ${session.name || "Session"}`.slice(0, 80),
    description: `${session.notes ? session.notes + " " : ""}United through effort.`.slice(0, 500),
    sport: "RUNNING",
    steps
  };
}

export async function sendWorkout(accessToken, session) {
  const created = await api("POST", WORKOUT_URL, accessToken, toGarminWorkout(session));
  const workoutId = created.workoutId ?? created.id;
  if (!workoutId) throw new Error("Garmin did not return a workout ID");
  if (session.date) await api("POST", SCHEDULE_URL, accessToken, { workoutId, date: session.date });
  return workoutId;
}
