// The project deep-dive: what a real panel does after the introduction. They pick the project that matters for the
// role, then keep digging until they know whether the candidate actually built it: what exactly was theirs, why that
// design and not another, the numbers, the worst failure and its root cause, and what they would change now.
// Nothing here is a fixed question: these are the ANGLES the interviewer is told to cover, in their own words, about
// the candidate's own project. The questions themselves come from the resume, live.

/** The ladder, in the order a panel normally climbs it. Each angle is a short instruction to the interviewer. */
export const ANGLES = [
  ["scope", "what the project actually does, the problem behind it, and where it ran (scale, users, samples, hardware)"],
  ["own", "what THIS candidate personally built, versus the team, the guide or a library: make them separate it"],
  ["why", "why they chose that approach, tool or algorithm, what the alternatives were, and what the trade-off cost them"],
  ["numbers", "the numbers: size, throughput, latency, accuracy, coverage, cost, how long it ran, how much it improved"],
  ["deep", "one technical detail of their answer, taken one level deeper than they explained it"],
  ["fail", "the hardest bug or failure, how they found the root cause, and how they proved the fix worked"],
  ["whatif", "a what-if scenario that breaks their design: ten times the load, dirty input, a constraint they didn't have"],
  ["change", "what they would do differently today, and what the weakest part of it still is"],
];

const KEY = (a) => a[0];

/** Angles already covered on this item, from what the interviewer has asked so far. */
export function state(s, item) {
  s.probe ||= {};
  return (s.probe[item.id] ||= { done: [], project: item.project || "", turns: 0 });
}

// Not every model reports the angle reliably, so the question itself is read too: the ladder has to advance either way.
const INFER = [
  ["whatif", /\b(what if|suppose|imagine|ten times|10x|twice the|if the data|if one |would happen if|how would you handle|had to scale)\b/i],
  ["own", /\b(you personally|yourself|your own|exactly did you|your contribution|who wrote|did you write|rest of the team|your role in)\b/i],
  ["why", /\b(why did you|why (choose|use|pick|go with|not)|instead of|rather than|alternative|trade.?off|what made you)\b/i],
  ["fail", /\b(bug|fail|broke|crash|went wrong|root cause|debug|worst|hardest (problem|issue|part)|incident)\b/i],
  ["change", /\b(do differently|redo it|weakest|improve it now|in hindsight|looking back|what would you change)\b/i],
  ["numbers", /\b(how (many|much|long|fast)|quantif|measur|benchmark|baseline|per cent|percent|from \d+.{0,12}to \d+|turnaround|throughput|latency|coverage|accuracy)\b/i],
  ["deep", /\b(how exactly|internally|under the hood|step by step|what happens when|explain that|one level|bottleneck|optimi[sz])\b/i],
  ["scope", /\b(walk me through|what (does|did) (it|the project) do|the problem|overview|where did it run|scale)\b/i],
];

/** Which angle a question covers, read from its wording. */
export function infer(text) {
  const t = String(text || "");
  for (const [k, re] of INFER) if (re.test(t)) return k;
  return null;
}

/** Mark the angles covered this turn: what the model reported, else what its question reads like. */
export function mark(s, item, covered, said = "") {
  const p = state(s, item);
  const valid = ANGLES.map(KEY);
  const list = (Array.isArray(covered) ? covered : [covered]).map((x) => String(x || "").toLowerCase().trim()).filter((c) => valid.includes(c));
  if (!list.length) { const g = infer(said); if (g) list.push(g); }
  for (const c of list) if (!p.done.includes(c)) p.done.push(c);
  p.turns += 1;
  return p;
}

/** Everything the interviewer needs to keep digging into this project, in their own words. */
export function guidance(s, item, fu, maxFu) {
  const p = state(s, item);
  const left = ANGLES.filter(([k]) => !p.done.includes(k));
  const g = [];
  g.push("PROJECT DEEP-DIVE. This is the part of the interview that decides whether the candidate really did the work. " +
    "Stay on this project and keep digging: one question at a time, each one built on what they just said, not a new topic. " +
    "Quote their own words back when you probe (\"You said you used Harmony...\"). Never ask something their answer already covered.");
  if (p.project) g.push(`The project on the table: "${p.project}".`);
  if (p.done.length) g.push(`Angles you have already covered here: ${p.done.join(", ")}.`);
  if (left.length) {
    g.push("Angles still open, pick the one that fits what they just said (you do NOT have to go in order):\n" +
      left.slice(0, 5).map(([k, t]) => `  - ${k}: ${t}`).join("\n"));
    g.push(`You MUST set the top-level field "covered_angle" to the angle your question this turn covers, exactly one of: ${ANGLES.map(KEY).join(", ")}.`);
  }
  if (p.turns >= 2 && !p.done.includes("own"))
    g.push("You still don't know what they personally did. Ask that plainly before anything else.");
  if (fu < maxFu - 1)
    g.push("Do NOT move to the next item yet: decide 'follow_up' and go deeper, unless the project is clearly exhausted or they have nothing more to give.");
  else if (fu >= maxFu)
    g.push("You have dug enough into this project. Wrap it up and decide 'next'.");
  g.push("If their answer reveals something more interesting than what you planned to ask (an odd design choice, a number that doesn't add up, a tool they clearly didn't use), follow THAT instead. That is what a real panel does.");
  return g;
}

/** A one-line note for the report: how deeply the panel got to examine each project. */
export function depth(s) {
  const out = [];
  for (const [id, p] of Object.entries(s.probe || {}))
    out.push(`${p.project || id}: ${p.done.length}/${ANGLES.length} angles (${p.done.join(", ") || "none"})`);
  return out.join("; ");
}

/** Claims in the resume that a sharp interviewer would want to verify, beyond the AI's own probe points. */
export function claims(profile) {
  const text = [profile.resume_text || "", ...(profile.projects || []).map((p) => `${p.name} ${p.summary || ""}`)].join("\n");
  const out = [];
  const num = text.match(/\b\d[\d,.]*\s*(%|percent|x\b|ms\b|fps\b|lakh|crore|million|billion|k\b|gb\b|tb\b|samples?|cells?|users?|requests?|reads?)/gi) || [];
  if (num.length) out.push("Numbers they claim: " + [...new Set(num.map((x) => x.trim()))].slice(0, 8).join(", "));
  const buzz = (text.match(/\b(end.to.end|scalable|optimi[sz]ed|state.of.the.art|production.grade|robust|cutting.edge|architected|spearheaded|revolutioni[sz]ed)\b/gi) || []);
  if (buzz.length) out.push("Buzzwords to test: " + [...new Set(buzz.map((x) => x.toLowerCase()))].slice(0, 6).join(", "));
  return out;
}
