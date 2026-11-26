import { members, sessions, listAll, json, readJson, isCoach, notCoach } from "../lib/util.mjs";
import { garminReady, freshToken, sendWorkout } from "../lib/garmin.mjs";

export default async (req) => {
  if (!isCoach(req)) return notCoach();
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!garminReady()) return json({ error: "Sending turns on once Garmin approves STRIDES and the keys are added in Netlify." }, 503);

  const b = await readJson(req);
  const sStore = sessions();
  const session = b && (await sStore.get(String(b.id || ""), { type: "json" }));
  if (!session) return json({ error: "Save the session first." }, 404);
  if (!session.date) return json({ error: "Add a date so the session lands on the right day." }, 400);

  const mStore = members();
  const save = (m) => mStore.setJSON(m.id, m);
  const targets = (await listAll(mStore)).filter((m) => m.group === session.group);
  const result = { at: new Date().toISOString(), sent: [], failed: [], notConnected: [] };

  for (const m of targets) {
    if (!m.garmin || !m.garmin.refreshToken) { result.notConnected.push(m.name); continue; }
    try {
      const token = await freshToken(m, save);
      await sendWorkout(token, session);
      result.sent.push(m.name);
    } catch (e) {
      console.error(`Send to ${m.id} failed:`, e.message);
      result.failed.push(m.name);
    }
  }

  session.sends = [result, ...(session.sends || [])].slice(0, 10);
  await sStore.setJSON(session.id, session);
  return json({ result });
};

export const config = { path: "/api/coach/send" };
