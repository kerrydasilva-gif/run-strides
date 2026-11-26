import { members, json, isCoach, notCoach } from "../lib/util.mjs";
import { freshToken, deregister, garminReady } from "../lib/garmin.mjs";

/* Removes a member and revokes STRIDES' Garmin access for them. */
export default async (req) => {
  if (!isCoach(req)) return notCoach();
  if (req.method !== "DELETE") return json({ error: "Use DELETE." }, 405);
  const id = new URL(req.url).searchParams.get("id") || "";
  const store = members();
  const m = await store.get(id, { type: "json" });
  if (!m) return json({ ok: true });
  if (garminReady() && m.garmin && m.garmin.refreshToken) {
    try { await deregister(await freshToken(m, (x) => store.setJSON(x.id, x))); }
    catch (e) { console.error("Garmin deregistration failed:", e.message); }
  }
  await store.delete(id);
  return json({ ok: true });
};

export const config = { path: "/api/coach/member" };
