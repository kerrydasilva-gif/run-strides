import { sessions, listAll, json } from "../lib/util.mjs";

/* Public training calendar: upcoming session names, dates and places only. No steps, no member data. */
export default async () => {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" }); // YYYY-MM-DD
  const upcoming = (await listAll(sessions()))
    .filter((s) => s.date && s.date >= today)
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
    .slice(0, 8)
    .map((s) => ({ name: s.name, date: s.date, time: s.time, loc: s.loc }));
  return json({ sessions: upcoming }, 200, { "cache-control": "public, max-age=300" });
};

export const config = { path: "/api/sessions" };
