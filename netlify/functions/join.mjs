import { GROUPS, members, oauthStates, listAll, json, readJson, newId, clean, siteUrl } from "../lib/util.mjs";
import { garminReady, newVerifier, authorizeUrl } from "../lib/garmin.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const body = await readJson(req);
  if (!body) return json({ error: "Something went wrong. Please try again." }, 400);
  if (body.website) return json({ redirect: "/joined.html?status=pending" }); // spam trap

  const name = clean(body.name, 80);
  const email = clean(body.email, 120).toLowerCase();
  const group = GROUPS.includes(body.group) ? body.group : GROUPS[0];
  if (!name) return json({ error: "Please add your name." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Please add a valid email address." }, 400);
  if (body.agree !== true) return json({ error: "Please agree to the privacy policy to join." }, 400);

  const store = members();
  const existing = (await listAll(store)).find((m) => m.email === email);

  const member = existing
    ? { ...existing, name, group }
    : { id: newId(), name, email, group, createdAt: new Date().toISOString(), garmin: null };
  await store.setJSON(member.id, member);

  if (!garminReady()) return json({ redirect: "/joined.html?status=pending" });

  const state = newId(18);
  const verifier = newVerifier();
  await oauthStates().setJSON(state, { memberId: member.id, verifier, createdAt: Date.now() });
  const redirectUri = `${siteUrl(req)}/api/garmin/callback`;
  return json({ redirect: authorizeUrl({ verifier, state, redirectUri }) });
};

export const config = { path: "/api/join" };
