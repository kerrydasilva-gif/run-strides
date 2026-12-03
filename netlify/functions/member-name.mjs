import { members, json, readJson, clean, memberTokenOk } from "../lib/util.mjs";

/* Optional: right after connecting, a member can add their first name so the coaches know who's who. */
export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const b = await readJson(req);
  if (!b || !memberTokenOk(b.m, b.t)) return json({ error: "That link has expired. Your watch is still connected." }, 403);
  const name = clean(b.name, 60);
  if (!name) return json({ error: "Add your first name." }, 400);
  const store = members();
  const m = await store.get(String(b.m), { type: "json" });
  if (!m) return json({ error: "We couldn't find your connection. Try connecting again." }, 404);
  m.name = name;
  await store.setJSON(m.id, m);
  return json({ ok: true });
};

export const config = { path: "/api/member-name" };
