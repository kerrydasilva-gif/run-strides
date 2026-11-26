/*
  STRIDES session → COROS "course", matching the schema of COROS MCP's
  createScheduledWorkout tool.

  COROS sections have no per-step text, so the effort cues go in the course description
  (the athlete sees it on the workout), and each step carries a COROS pace zone that
  matches its STRIDES effort. Zones come from each runner's own threshold pace, so the
  same session scales to every member.
*/
const RPE = { "Easy": "3–4", "Steady": "5–6", "Half marathon": "6–7", "Threshold": "7", "10K": "7–8", "5K": "8", "3K": "9", "Mile": "9–10" };
const ZONE = { "Easy": 2, "Steady": 3, "Half marathon": 3, "Threshold": 4, "10K": 4, "5K": 5, "3K": 6, "Mile": 6 };
const RECOVERY_ZONE = { "Jog": 1, "Float": 2 }; // Walk: no target

const SECTION_TYPE = { warmup: 1, interval: 2, stride: 2, recovery: 3, rest: 3, cooldown: 4 };

function fmtDist(m) { m = Number(m) || 0; return m >= 1000 ? `${Math.round(m / 100) / 10} km` : `${m}m`; }
function fmtTime(s) { s = Number(s) || 0; return s < 60 ? `${s} sec` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`; }
function amount(st) { return st.mode === "time" ? fmtTime(st.value) : st.mode === "lap" ? "until you press lap" : fmtDist(st.value); }

function line(st) {
  if (st.type === "rest") return `rest ${amount(st)}`;
  if (st.type === "recovery") return `${amount(st)} ${String(st.effort).toLowerCase()}`;
  if (st.type === "stride") return `${fmtDist(st.value)} strides, quick and relaxed`;
  const lead = st.type === "warmup" ? "Warm-up " : st.type === "cooldown" ? "Cool-down " : "";
  return `${lead}${amount(st)} at ${st.effort} effort (RPE ${RPE[st.effort] || ""})`;
}

function section(st, inSet) {
  let type = SECTION_TYPE[st.type] || 2;
  if (inSet && (type === 1 || type === 4)) type = 2; // COROS sets only take training/recovery
  const s = { sectionType: type };
  if (st.mode === "lap" && st.type !== "stride") { s.targetType = 4; }
  else if (st.mode === "time") { s.targetType = 2; s.targetValue = Math.max(1, Math.round(Number(st.value) || 0)); }
  else { s.targetType = 1; s.targetValue = Math.max(1, Math.round(Number(st.value) || 0)); }

  let zone = null;
  if (st.type === "stride") zone = 5;
  else if (st.type === "recovery") zone = RECOVERY_ZONE[st.effort] || null;
  else if (st.type !== "rest") zone = ZONE[st.effort] || null;
  if (zone) { s.intensityType = 2; s.sectionIntensity = zone; }
  return s;
}

export function corosDescription(session) {
  const parts = (session.items || []).map((it) =>
    it.kind === "repeat" ? `${it.count} × ${(it.steps || []).map(line).join(", then ")}` : line(it));
  const text = [
    session.notes || "",
    parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(". ") + ".",
    "Each step's pace zone comes from your own threshold pace. Run the effort, not the number.",
    "United through effort."
  ].filter(Boolean).join(" ");
  return text.slice(0, 1000);
}

export function toCorosCourse(session) {
  return {
    sportType: 1,
    courseName: `STRIDES - ${session.name || "Session"}`.slice(0, 100),
    courseDescription: corosDescription(session),
    sections: (session.items || []).map((it) =>
      it.kind === "repeat"
        ? { intervalGroup: true, repeats: Math.max(1, Math.min(20, Number(it.count) || 1)), sets: (it.steps || []).map((st) => section(st, true)) }
        : section(it, false))
  };
}
