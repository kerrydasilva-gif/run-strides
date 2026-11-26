import { members, sessions, listAll, json, readJson, isCoach, notCoach, siteUrl } from "../lib/util.mjs";
import { garminReady, freshToken, sendWorkout } from "../lib/garmin.mjs";
import { corosFreshToken, sendCorosWorkout } from "../lib/coros.mjs";

export default async (req) => {
  if (!isCoach(req)) return notCoach();
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const b = await readJson(req);
  const sStore = sessions();
  const session = b && (await sStore.get(String(b.id || ""), { type: "json" }));
  if (!session) return json({ error: "Save the session first." }, 404);
  if (!session.date) return json({ error: "Add a date so the session lands on the right day." }, 400);

  const mStore = members();
  const save = (m) => mStore.setJSON(m.id, m);
  const corosRedirect = `${siteUrl(req)}/api/coros/callback`;
  const result = { at: new Date().toISOString(), sent: [], failed: [], notConnected: [] };

  for (const m of await listAll(mStore)) {
    const jobs = [];
    if (m.coros && m.coros.accessToken) {
      jobs.push(["COROS", async () => sendCorosWorkout(await corosFreshToken(m, save, corosRedirect), session)]);
    }
    if (garminReady() && m.garmin && m.garmin.refreshToken) {
      jobs.push(["Garmin", async () => sendWorkout(await freshToken(m, save), session)]);
    }
    if (!jobs.length) { result.notConnected.push(m.name); continue; }
    for (const [label, run] of jobs) {
      try { await run(); result.sent.push(`${m.name} (${label})`); }
      catch (e) { console.error(`Send to ${m.id} via ${label} failed:`, e.message); result.failed.push(`${m.name} (${label}: ${e.message.slice(0, 120)})`); }
    }
  }

  if (!result.sent.length && !result.failed.length) {
    return json({ error: "No one has a watch connected yet." }, 400);
  }
  session.sends = [result, ...(session.sends || [])].slice(0, 10);
  await sStore.setJSON(session.id, session);
  return json({ result });
};

export const config = { path: "/api/coach/send" };
