// A full interview loop: several rounds on separate calls, with a hire / no-hire decision after each one, the way
// a top firm runs it (technical 1 -> technical 2 -> managerial -> HR and offer).
import * as store from "./store.js";
import { COMPANIES, DOMAINS, LOOP_ROUNDS, ROUNDS } from "./catalog.js";
import { newId, now } from "./util.js";

export const PASS_SCORE = 57; // "Lean Hire" and above go through

export async function create(cfg) {
  const steps = LOOP_ROUNDS.map(([r, m]) => ({ round: r, title: ROUNDS[r].title, minutes: m, session_id: null, state: "pending" }));
  const loop = { id: newId("loop-"), created: now(), status: "active", current: 0, config: cfg, steps, practice_override: false };
  await store.saveLoop(loop);
  return loop;
}

/** A different interviewer for each round, like a real loop: fundamentals first, then the deep-diver. */
export function leadFor(cfg, rnd) {
  const leads = DOMAINS[cfg.domain]?.leads || {};
  const t1 = COMPANIES[cfg.company]?.startup ? "arjun" : leads.tech1 || "venkatesh";
  if (rnd === "tech1") return t1;
  if (rnd === "tech2") return leads.tech2 && leads.tech2 !== t1 ? leads.tech2 : t1 === "rajesh" ? "venkatesh" : "rajesh";
  return { managerial: "priya", hr: "sneha" }[rnd] || "auto";
}

/** The config for the loop's current round; HR's offer room depends on how the earlier rounds went. */
export function sessionConfig(loop) {
  const st = loop.steps[loop.current];
  const prev = loop.steps.slice(0, loop.current).filter((x) => x.overall != null && x.session_id);
  const cfg = { ...loop.config, round: st.round, minutes: st.minutes, persona: leadFor(loop.config, st.round), focus_topics: [],
    loop_id: loop.id, loop_step: loop.current, mode: "real", prev_id: prev.length ? prev[prev.length - 1].session_id : null };
  if (prev.length) cfg.perf = prev.reduce((a, x) => a + x.overall, 0) / prev.length;
  return cfg;
}

export async function attach(loop, sid) {
  const st = loop.steps[loop.current];
  Object.assign(st, { session_id: sid, state: "active", started: now() });
  await store.saveLoop(loop);
}

/** Record the round's result and decide like a real panel: next round, rejection, or the offer. */
export async function onRoundEnd(s) {
  const lid = s.config.loop_id;
  if (!lid) return null;
  let loop;
  try { loop = await store.loadLoop(lid); } catch { return null; }
  const idx = s.config.loop_step;
  if (idx == null || idx >= loop.steps.length || loop.steps[idx].session_id !== s.id) return loop;
  const r = s.report || {};
  const st = loop.steps[idx];
  Object.assign(st, { state: "done", overall: r.overall ?? null, verdict: r.verdict ?? null, ended_early: !!s.ended_early, persona: s.persona.name, headline: r.headline ?? null, ended: now() });
  const passed = (r.overall || 0) >= PASS_SCORE && !s.ended_early;
  st.passed = passed;
  if (idx === loop.steps.length - 1) {
    const deal = s.deal || {};
    const scores = loop.steps.map((x) => x.overall).filter((x) => x != null);
    loop.final_score = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    if (loop.practice_override) loop.status = "practice_done"; // a round was failed earlier: no real offer, but the practice is done
    else if (passed && deal.offered_ctc && deal.status !== "declined") loop.status = "offered";
    else loop.status = "no_offer";
    loop.deal = deal;
    loop.offer_letter = loop.status === "offered" ? r.offer_letter || null : null;
    loop.negotiation = r.negotiation || null;
  } else loop.status = passed ? "next" : "rejected";
  await store.saveLoop(loop);
  return loop;
}

/** Move to the next round (after a pass, or after a rejection when practising anyway). */
export async function advance(loop, practice = false) {
  if (!["next", "rejected"].includes(loop.status) || loop.current >= loop.steps.length - 1) throw new Error("No next round to start.");
  if (loop.status === "rejected") {
    if (!practice) throw new Error("The panel did not clear this round.");
    loop.practice_override = true;
  }
  loop.current += 1;
  loop.status = "active";
  await store.saveLoop(loop);
  return loop;
}

export async function publicLoop(loop) {
  const out = JSON.parse(JSON.stringify(loop));
  for (const st of out.steps) {
    if (st.session_id && st.state === "active") {
      try { const s = await store.load(st.session_id); if (s.status !== "active") st.state = "ending"; }
      catch { st.state = "pending"; }
    }
  }
  return out;
}
