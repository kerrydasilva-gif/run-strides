/*
  STRIDES session → COROS "course" (the workout object COROS's createScheduledWorkout takes).
  Field names here are a first draft; they get checked against COROS's live tool schema
  before members use it.
*/
const RPE = { "Easy": "3–4", "Steady": "5–6", "Half marathon": "6–7", "Threshold": "7", "10K": "7–8", "5K": "8", "3K": "9", "Mile": "9–10" };

function cue(st) {
  if (st.type === "stride") return "Stride · quick, relaxed";
  if (st.type === "rest") return "Rest";
  if (st.type === "recovery") return `${st.effort} recovery`;
  const base = `${st.effort} effort · RPE ${RPE[st.effort] || ""}`;
  return st.type === "warmup" ? `Warm-up · ${base}` : st.type === "cooldown" ? `Cool-down · ${base}` : base;
}

function step(st) {
  const s = { name: cue(st).slice(0, 60), stepType: st.type };
  if (st.mode === "time") { s.durationType = "time"; s.durationValue = Number(st.value) || 0; }
  else if (st.mode === "lap") { s.durationType = "open"; }
  else { s.durationType = "distance"; s.durationValue = Number(st.value) || 0; s.durationUnit = "m"; }
  s.target = { type: "none" };
  return s;
}

export function toCorosCourse(session) {
  return {
    name: `STRIDES - ${session.name || "Session"}`.slice(0, 60),
    sportType: 1,
    description: `${session.notes ? session.notes + " " : ""}United through effort.`.slice(0, 300),
    sections: (session.items || []).map((it) =>
      it.kind === "repeat"
        ? { type: "repeat", repeat: Number(it.count) || 1, steps: (it.steps || []).map(step) }
        : { type: "step", ...step(it) })
  };
}
