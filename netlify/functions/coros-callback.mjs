import { members, oauthStates, redirect, siteUrl, memberToken } from "../lib/util.mjs";
import { corosExchange } from "../lib/coros.mjs";

export default async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return redirect("/joined.html?status=cancelled");

  const states = oauthStates();
  const saved = await states.get(state, { type: "json" });
  await states.delete(state);
  if (!saved || saved.provider !== "coros" || Date.now() - saved.createdAt > 30 * 60 * 1000) return redirect("/joined.html?status=expired");

  const store = members();
  const member = (await store.get(saved.memberId, { type: "json" })) || saved.member;
  if (!member) return redirect("/joined.html?status=error");
  delete member.pending;

  try {
    const tokens = await corosExchange({ code, verifier: saved.verifier, redirectUri: `${siteUrl(req)}/api/coros/callback` });
    member.coros = { ...tokens, connectedAt: new Date().toISOString() };
    await store.setJSON(member.id, member);
    return redirect(`/joined.html?status=connected&watch=coros&m=${member.id}&t=${memberToken(member.id)}`);
  } catch (e) {
    console.error("COROS connect failed:", e.message);
    return redirect("/joined.html?status=error");
  }
};

export const config = { path: "/api/coros/callback" };
