import { members, sessions, listAll, json, isCoach, notCoach, publicMember, GROUPS } from "../lib/util.mjs";
import { garminReady } from "../lib/garmin.mjs";

export default async (req) => {
  if (!isCoach(req)) return notCoach();
  const [m, s] = await Promise.all([listAll(members()), listAll(sessions())]);
  m.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  s.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return json({ members: m.map(publicMember), sessions: s, groups: GROUPS, garminReady: garminReady(), corosReady: true });
};

export const config = { path: "/api/coach/data" };
