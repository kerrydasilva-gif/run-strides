import { members, json, isCoach, notCoach, siteUrl } from "../lib/util.mjs";
import { corosFreshToken, corosListTools, toCorosCourse } from "../lib/coros.mjs";

/* Coach-only check: shows the workout tools COROS offers, using a connected member's account. */
export default async (req) => {
  if (!isCoach(req)) return notCoach();
  const store = members();
  const { blobs } = await store.list();
  let m = null;
  for (const b of blobs) { const x = await store.get(b.key, { type: "json" }); if (x && x.coros && x.coros.accessToken) { m = x; break; } }
  if (!m) return json({ error: "No member has COROS connected yet." }, 404);
  try {
    const token = await corosFreshToken(m, (x) => store.setJSON(x.id, x), `${siteUrl(req)}/api/coros/callback`);
    const tools = await corosListTools(token);
    const want = ["createScheduledWorkout", "createSingleWorkout", "scheduleWorkout", "queryUserInfo"];
    return json({ member: m.name, tools: tools.filter((t) => want.includes(t.name)), allToolNames: tools.map((t) => t.name), draftCourse: toCorosCourse({ name: "Test", items: [] }) });
  } catch (e) {
    return json({ error: e.message }, 502);
  }
};

export const config = { path: "/api/coach/coros-tools" };
