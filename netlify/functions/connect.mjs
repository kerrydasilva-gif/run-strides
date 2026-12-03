import { GROUPS, members, oauthStates, redirect, newId, siteUrl } from "../lib/util.mjs";
import { garminReady, newVerifier, authorizeUrl } from "../lib/garmin.mjs";
import { corosAuthorizeUrl } from "../lib/coros.mjs";

/* "Connect COROS" / "Connect Garmin": no sign-up form. A member record is made now and filled in when the watch brand sends them back. */
export default async (req) => {
  const watch = new URL(req.url).searchParams.get("watch");
  if (watch !== "coros" && watch !== "garmin") return redirect("/join.html");
  if (watch === "garmin" && !garminReady()) return redirect("/joined.html?status=garmin-soon");

  const member = { id: newId(), name: "", email: "", group: GROUPS[0], watch, createdAt: new Date().toISOString(), garmin: null, coros: null, pending: true };
  const state = newId(18);
  const verifier = newVerifier();
  await oauthStates().setJSON(state, { memberId: member.id, member, verifier, provider: watch, createdAt: Date.now() });

  try {
    const url = watch === "coros"
      ? await corosAuthorizeUrl({ verifier, state, redirectUri: `${siteUrl(req)}/api/coros/callback` })
      : authorizeUrl({ verifier, state, redirectUri: `${siteUrl(req)}/api/garmin/callback` });
    return redirect(url);
  } catch (e) {
    console.error(`${watch} connect start failed:`, e.message);
    return redirect("/joined.html?status=error");
  }
};

export const config = { path: "/api/connect" };
