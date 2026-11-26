import { GROUPS, members, oauthStates, listAll, json, readJson, newId, clean, siteUrl } from "../lib/util.mjs";
import { garminReady, newVerifier, authorizeUrl } from "../lib/garmin.mjs";
import { corosAuthorizeUrl } from "../lib/coros.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const body = await readJson(req);
  if (!body) return json({ error: "Something went wrong. Please try again." }, 400);
  if (body.website) return json({ redirect: "/joined.html?status=pending" }); // spam trap

  const name = clean(body.name, 80);
  const email = clean(body.email, 120).toLowerCase();
  const group = GROUPS[0];
  const watch = ["garmin", "coros", "none"].includes(body.watch) ? body.watch : "garmin";
  if (!name) return json({ error: "Please add your name." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Please add a valid email address." }, 400);
  if (body.agree !== true) return json({ error: "Please agree to the privacy policy to join." }, 400);

  const store = members();
  const existing = (await listAll(store)).find((m) => m.email === email);

  const member = existing
    ? { ...existing, name, group, watch }
    : { id: newId(), name, email, group, watch, createdAt: new Date().toISOString(), garmin: null, coros: null };
  await store.setJSON(member.id, member);

  if (watch === "none") return json({ redirect: "/joined.html?status=listed" });

  const state = newId(18);
  const verifier = newVerifier();

  if (watch === "coros") {
    await oauthStates().setJSON(state, { memberId: member.id, verifier, provider: "coros", createdAt: Date.now() });
    try {
      const url = await corosAuthorizeUrl({ verifier, state, redirectUri: `${siteUrl(req)}/api/coros/callback` });
      return json({ redirect: url });
    } catch (e) {
      console.error("COROS connect start failed:", e.message);
      return json({ redirect: "/joined.html?status=error" });
    }
  }

  if (!garminReady()) return json({ redirect: "/joined.html?status=pending" });
  await oauthStates().setJSON(state, { memberId: member.id, verifier, provider: "garmin", createdAt: Date.now() });
  const redirectUri = `${siteUrl(req)}/api/garmin/callback`;
  return json({ redirect: authorizeUrl({ verifier, state, redirectUri }) });
};

export const config = { path: "/api/join" };
