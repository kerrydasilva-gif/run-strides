import { json, readJson, passwordMatches, coachCookie, clearCoachCookie } from "../lib/util.mjs";

export default async (req) => {
  if (req.method === "DELETE") return json({ ok: true }, 200, { "set-cookie": clearCoachCookie() });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const body = await readJson(req);
  await new Promise((r) => setTimeout(r, 400)); // slows down password guessing
  if (!process.env.COACH_PASSWORD || !process.env.SESSION_SECRET) {
    return json({ error: "The coach password isn't set up yet in Netlify." }, 503);
  }
  if (!passwordMatches(body && body.password)) return json({ error: "That password isn't right." }, 401);
  return json({ ok: true }, 200, { "set-cookie": coachCookie() });
};

export const config = { path: "/api/coach/login" };
