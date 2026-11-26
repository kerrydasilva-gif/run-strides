import { sessions, json, readJson, isCoach, notCoach, newId, clean, GROUPS } from "../lib/util.mjs";

function cleanStep(st) {
  const types = ["warmup", "interval", "stride", "recovery", "rest", "cooldown"];
  const modes = ["distance", "time", "lap"];
  return {
    id: clean(st.id, 20) || newId(6), kind: "step",
    type: types.includes(st.type) ? st.type : "interval",
    mode: modes.includes(st.mode) ? st.mode : "distance",
    value: Math.max(0, Math.min(100000, Number(st.value) || 0)),
    effort: clean(st.effort, 30) || "Easy"
  };
}

export default async (req) => {
  if (!isCoach(req)) return notCoach();
  const store = sessions();
  const url = new URL(req.url);

  if (req.method === "DELETE") {
    const id = url.searchParams.get("id");
    if (id) await store.delete(id);
    return json({ ok: true });
  }
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const b = await readJson(req);
  if (!b) return json({ error: "Couldn't read that session." }, 400);
  const id = clean(b.id, 30) || newId();
  const existing = await store.get(id, { type: "json" });
  const session = {
    id,
    name: clean(b.name, 60) || "Untitled session",
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : "",
    time: /^\d{2}:\d{2}$/.test(b.time || "") ? b.time : "",
    loc: clean(b.loc, 80),
    group: GROUPS.includes(b.group) ? b.group : GROUPS[0],
    notes: clean(b.notes, 300),
    items: (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((it) =>
      it && it.kind === "repeat"
        ? { id: clean(it.id, 20) || newId(6), kind: "repeat", count: Math.max(1, Math.min(50, Number(it.count) || 1)),
            steps: (Array.isArray(it.steps) ? it.steps : []).slice(0, 10).map(cleanStep) }
        : cleanStep(it || {})),
    sends: existing ? existing.sends || [] : [],
    updatedAt: new Date().toISOString()
  };
  await store.setJSON(id, session);
  return json({ session });
};

export const config = { path: "/api/coach/session" };
