// The interviewer: session lifecycle, the AI "brain" and an offline fallback interviewer.
import * as offer from "./offer.js";
import * as store from "./store.js";
import { buildPlan, recentlyAsked } from "./bank.js";
import { COMPANIES, DOMAINS, LEVELS, PERSONAS, PRESSURE, ROUNDS, autoLead, companiesFor, designationFor, titleFor } from "./catalog.js";
import { loadProfile } from "./settings.js";
import * as conduct from "./conduct.js";
import { findCompany } from "./directory.js";
import * as project from "./project.js";
import { compose } from "./compose.js";
import { LLMError, activeProvider, chatJson, quotaNote } from "./llm.js";
import { escapeRe, first, makeRng, newId, now, tod, words as countWords } from "./util.js";

const MAX_FU = { warmup: 2, intro: 1, resume: 6, question: 2, output: 1, code: 3, design: 3, debug: 2, hr: 1, behavioural: 2, ctc: 2, offer: 7, joining: 2, candidate_qs: 2, close: 0 };
export const SCORED_KINDS = new Set(["intro", "resume", "question", "output", "code", "design", "debug", "hr", "behavioural", "ctc", "offer", "joining"]);
const NEGOTIATION = new Set(["ctc", "offer", "joining"]);
export const KIND_LABEL = {
  warmup: "Warm-up", intro: "Introduction", resume: "Project deep-dive", question: "Technical", output: "Code output", code: "Coding",
  design: "System design", debug: "Debugging scenario", hr: "HR", behavioural: "Behavioural", ctc: "Compensation", offer: "Offer negotiation",
  joining: "Notice & joining", candidate_qs: "Your questions", close: "Closing",
};
// ------------------------------------------------------------------ helpers

const PUNCT = { "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": " - ", "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u00a0": " ", "\u202f": " ", "\u2009": " ", "\u2026": "..." };

/** Strip markdown the model may add, but keep C syntax such as `*p` intact; plain punctuation for speech. */
export function cleanSay(text) {
  text = String(text || "").replace(/[\u2010-\u2014\u2018\u2019\u201c\u201d\u00a0\u202f\u2009\u2026]/g, (c) => PUNCT[c] || c);
  text = text.replace(/\*\*|__|`+/g, "");
  text = text.replace(/^\s*(#+|>+|[-•]\s)\s*/gm, "");
  return text.replace(/\s+/g, " ").trim();
}

const OPENER = /^(okay|ok|alright|all right|right|so|good|great|fine|hmm|achha|got it|i see|sure)\b[,.!]?\s*/i;

/** A person doesn't start every turn with "Okay": if this turn opens with the same word as one of the speaker's last
 * two turns, drop it. */
export function varyOpener(text, transcript, who) {
  const m = text.match(OPENER);
  if (!m) return text;
  const word = m[1].toLowerCase().replace("ok", "okay").replace("all right", "alright");
  const mine = transcript.filter((t) => t.role === "interviewer" && t.who === who).slice(-2);
  const used = mine.some((t) => { const n = String(t.text).match(OPENER); return n && n[1].toLowerCase().replace("ok", "okay").replace("all right", "alright") === word; });
  if (!used) return text;
  let rest = text.slice(m[0].length);
  for (let i = 0; i < 2; i++) rest = rest.replace(/^(so|then|sure|great|good|thanks|thank you|fine)\b[,.!]?\s*/i, "");
  if (rest.length < 12) return text; // "Okay." on its own is fine
  return rest[0].toUpperCase() + rest.slice(1);
}

function persona(key, domain = "embedded") {
  const k = PERSONAS[key] ? key : "rajesh";
  return { ...PERSONAS[k], key: k, title: titleFor(PERSONAS[k], domain) };
}

function personaFor(cfg) {
  const key = !cfg.persona || cfg.persona === "auto" ? autoLead(cfg, cfg.round || "tech1") : cfg.persona;
  return persona(key, cfg.domain);
}

const curItem = (s) => s.plan[Math.min(s.idx, s.plan.length - 1)];

/** The panel member who owns a plan item (the lead unless the item says otherwise). */
export function speaker(s, it = null) {
  it = it || curItem(s);
  return (s.panel || {})[it.who || "lead"] || s.persona;
}

export function publicItem(it, withCode = true) {
  if (!it) return null;
  return { id: it.id, kind: it.kind, label: KIND_LABEL[it.kind] || it.kind, topic: it.topic || "", code: withCode ? it.code || "" : "",
    expects_code: !!it.expects_code, mins: it.mins ?? null, who: it.who || "lead" };
}

/** When the round clock started: the moment the candidate joined the call (not when it was set up). */
export const clockStart = (s) => s.clock0 || s.created;
const itemElapsed = (s, it) => (now() - ((s.item_ts || {})[it.id] || clockStart(s))) / 60;

export function progress(s) {
  const scored = s.plan.map((it, i) => [it, i]).filter(([it]) => SCORED_KINDS.has(it.kind));
  const cur = curItem(s);
  return {
    index: s.idx, total: s.plan.length, scored_done: scored.filter(([, i]) => i < s.idx).length, scored_total: scored.length,
    elapsed_min: Math.round((now() - clockStart(s)) / 6) / 10, minutes: s.config.minutes,
    item_started: (s.item_ts || {})[cur.id] || clockStart(s), item_mins: cur.mins ?? null,
  };
}

function transcriptText(s, limit = 9000) {
  const panel = s.panel || { lead: s.persona };
  const names = Object.fromEntries(Object.entries(panel).map(([k, p]) => [k, first(p.name)]));
  const lines = [];
  for (const t of s.transcript) {
    const who = t.role === "interviewer" ? names[t.who || "lead"] || first(s.persona.name) : "Candidate";
    if (t.action === "silence") { lines.push(`(Candidate silent for about ${Math.round(t.meta?.silent_s || 25)} s)`); continue; }
    let txt = t.text;
    if (t.code) txt += `\n[Candidate shared code]\n${t.code.slice(0, 3000)}`;
    if (t.action) txt = `[${t.action}] ` + txt;
    lines.push(`${who}: ${txt}`);
  }
  let out = lines.join("\n");
  if (out.length > limit) out = "...(earlier part of the interview omitted)...\n" + out.slice(-limit);
  return out;
}

// ------------------------------------------------------------------ session creation

export async function createSession(input) {
  const profile = await loadProfile();
  const domain = DOMAINS[input.domain] ? input.domain : "embedded";
  const rnd = ROUNDS[input.round] ? input.round : "tech1";
  const fits = companiesFor(domain);
  const company = fits.includes(input.company) ? input.company : fits[0];
  const level = Math.max(0, Math.min(4, parseInt(input.level ?? 1, 10) || 0));
  const minutes = parseInt(input.minutes, 10) || ROUNDS[rnd].minutes;
  const cfg = {
    domain, round: rnd, company, level, minutes, difficulty: input.difficulty || "standard", pressure: input.pressure || "realistic",
    persona: input.persona || "auto", custom_company: String(input.custom_company || "").trim().slice(0, 60),
    role: String(input.role || DOMAINS[domain].roles[0]).trim().slice(0, 80), focus_topics: input.focus_topics || [],
    prev_id: input.prev_id || null, jd: String(input.jd || "").trim().slice(0, 4000), mode: input.mode || "practice",
    loop_id: input.loop_id || null, loop_step: input.loop_step ?? null, perf: typeof input.perf === "number" ? input.perf : null,
  };
  const prev = await previousRound(cfg.prev_id);
  if (prev && !cfg.focus_topics.length && ["tech1", "tech2", "coding"].includes(rnd)) cfg.focus_topics = prev.weak_topics.slice(0, 3); // real panels pass notes on
  const lead = personaFor(cfg);
  const avoid = recentlyAsked(await store.allSessions());
  const plan = buildPlan(cfg, profile, avoid);
  const panel = { lead };
  if (plan.some((it) => it.who === "hr")) {
    if (lead.key === "sneha") plan.forEach((it) => { it.who = "lead"; }); // HR runs this whole call herself
    else panel.hr = persona("sneha", domain);
  }
  const rng = makeRng();
  const s = {
    id: newId(), created: now(), status: "active", config: cfg, persona: lead, panel,
    company_name: cfg.custom_company || COMPANIES[company].fictional, team: rng.choice(DOMAINS[domain].teams || ["the engineering team"]),
    candidate: { name: profile.name || "Candidate", profile }, plan, idx: 0, fu: 0, assess: {}, hints: {}, deal: {},
    transcript: [], provider: activeProvider(), report: null, notes: [], prev_round: prev,
  };
  s.item_ts = { [plan[0].id]: s.created };
  if (plan.some((it) => NEGOTIATION.has(it.kind)) && rnd !== "full")
    s.offer_policy = offer.policy(level, company, cfg.perf ?? prev?.overall ?? null);
  const note = quotaNote();
  if (note && s.provider !== "offline") { s.provider = "offline"; s.start_notice = note; } // run offline from the start
  return s;
}

/** HR's offer room depends on how the technical part went (one-sitting format: decided when HR joins). */
function ensurePolicy(s) {
  if (!s.offer_policy) {
    const reached = new Set(Object.keys(s.item_ts || {}));
    const curId = curItem(s).id;
    const tech = [];
    for (const it of s.plan) {
      if ((it.who || "lead") !== "lead" || !SCORED_KINDS.has(it.kind) || it.kind === "intro") continue;
      const sc = s.assess[it.id]?.score;
      if (sc != null) tech.push(sc);
      else if (reached.has(it.id) && it.id !== curId) tech.push(0); // a skipped question scores 0
    }
    const perf = tech.length ? 10 * tech.reduce((a, b) => a + b, 0) / tech.length : null;
    s.offer_policy = offer.policy(s.config.level, s.config.company, perf);
    if (s.config.round === "full" && perf != null && perf < 57) s.offer_policy.no_offer = true; // HR collects details, no offer today
  }
  return s.offer_policy;
}

async function previousRound(prevId) {
  if (!prevId) return null;
  let p;
  try { p = await store.load(prevId); } catch { return null; }
  const r = p.report || {};
  return {
    id: prevId, round: ROUNDS[p.config.round].title, persona: p.persona.name, verdict: r.verdict, overall: r.overall,
    note: String(r.panel_note || "").slice(0, 600), company: p.company_name,
    weak_topics: [...(r.questions || [])].sort((a, b) => (a.score ?? 10) - (b.score ?? 10))
      .filter((q) => (q.score ?? 10) < 6 && q.topic && !["intro", "resume", "hr"].includes(q.kind)).map((q) => q.topic),
  };
}

function openingLine(s) {
  const p = speaker(s, s.plan[0]);
  const cfg = s.config;
  const name = first(s.candidate.name);
  if ((cfg.round === "hr" || cfg.round === "screening") && p.key === "sneha")
    return `Hi ${name}, good ${tod()}. This is ${first(p.name)} from the HR team at ${s.company_name}. Is this a good time to talk?`;
  if (cfg.round === "screening")
    return `Hello ${name}, good ${tod()}. I'm ${first(p.name)} from ${s.company_name}, calling about the ${cfg.role} position. Is this a good time for a quick 15-minute discussion?`;
  return makeRng().choice([`Hello ${name}, good ${tod()}. Am I audible?`, `Hi ${name}, good ${tod()}. Can you hear me properly?`, `Hello ${name}. Good ${tod()}. Is my voice clear?`]);
}

/** The candidate joined (or rejoined) the call. The round clock starts at the first join, and time spent away
 * from an unfinished interview (closed the app, lost the network) is not counted against them. */
export function joinCall(s) {
  if (s.status !== "active") return;
  const t = now();
  let shift = 0;
  if (!s.clock0) shift = t - s.created;
  else if (t - (s.updated || t) > 120) shift = t - s.updated - 30;
  if (shift <= 0 && s.clock0) return;
  s.clock0 = (s.clock0 || s.created) + Math.max(0, shift);
  for (const k of Object.keys(s.item_ts || {})) s.item_ts[k] += Math.max(0, shift);
}

/** The project questions come from the candidate's resume and the conceptual ones are rewritten for this call,
 *  both in the background while the candidate is still saying hello. Whatever isn't ready stays as the bank's. */
function writeQuestions(s) {
  const jobs = [];
  if (s.plan.some((it) => it.kind === "resume" && !it.enriched)) jobs.push(enrichResumeItems(s).catch(() => {}));
  if (s.config.fresh_questions !== false)
    jobs.push(compose(s).then((n) => { s.composed = n; }).catch((e) => { s.composed = `failed: ${String(e).slice(0, 120)}`; }));
  if (jobs.length) s._enrich = Promise.all(jobs).then(() => mergeAhead(s)).catch(() => {});
  return s._enrich;
}

export async function start(s) {
  const say = openingLine(s);
  s.transcript.push({ role: "interviewer", text: say, ts: now(), item: "p0", who: s.plan[0].who || "lead" });
  if (s.provider !== "offline") writeQuestions(s);
  await store.save(s);
  return replyPayload(s, [{ who: s.plan[0].who || "lead", text: say }], "friendly");
}

function utterance(s, who, text, join = false) {
  const p = (s.panel || {})[who] || s.persona;
  return { who, name: p.name, key: p.key, gender: p.gender, text, join };
}

export function replyPayload(s, says, mood = "neutral") {
  const cur = curItem(s);
  says = says.filter((u) => u.text).map((u) => ("name" in u ? u : utterance(s, u.who, u.text, u.join)));
  return { say: says.length ? says[says.length - 1].text : "", says, mood, item: publicItem(cur), progress: progress(s),
    ended: s.status !== "active", provider: s.provider, speaker: cur.who || "lead",
    conduct_count: s.conduct ? { warnings: s.conduct.warnings, offtrack: s.conduct.offtrack } : null };
}

// ------------------------------------------------------------------ AI enrichment of resume items

async function enrichResumeItems(s) {
  const items = s.plan.filter((it) => it.kind === "resume");
  const prof = s.candidate.profile;
  let projects = (prof.projects || []).map((p) => `- ${p.name}: ${p.summary || ""}`).join("\n");
  if (prof.probe_points?.length) projects += "\nWorth cross-questioning: " + prof.probe_points.slice(0, 6).join("; ");
  if (!projects && !prof.resume_text) return;
  const sys = "You prepare the project deep-dive for an Indian technical interviewer. Each question OPENS a grilling that will " +
    "run for several minutes on one of the candidate's real projects, so it must name that project, be answerable only by " +
    "someone who actually built it, and leave room to go deeper. No generic 'tell me about your project' wording, no textbook " +
    "questions, nothing the resume already answers. Pick the projects most relevant to the role, a different one per item.";
  const claims = project.claims(prof);
  const user = `Domain: ${DOMAINS[s.config.domain].title}. Role: ${s.config.role}. Level: ${LEVELS[s.config.level].title}. Company: ${s.company_name}.\n` +
    `Candidate projects:\n${projects}\n${claims.length ? claims.join("\n") + "\n" : ""}` +
    `Resume text: ${String(prof.resume_text || "").slice(0, 2500)}\n\nWrite ${items.length} different opening questions, each about a project most relevant to the role. ` +
    'Keep it short. JSON: {"items": [{"project": "...", "q": "spoken question, max 40 words", "kp": ["4-5 key points a strong answer covers, max 8 words each"], ' +
    '"fu": ["2 sharp follow-up questions, at least one a what-if scenario, max 20 words each"]}]}';
  let out;
  try {
    [out] = await Promise.race([chatJson(sys, user, { maxTokens: 900, temperature: 0.8, patience: 20 }), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 40000))]);
  } catch { return; }
  const fresh = (out.items || []).filter((x) => x && typeof x === "object" && x.q);
  items.forEach((it, i) => {
    const x = fresh[i];
    if (!x || s.plan.indexOf(it) <= s.idx) return; // already asked: don't change history
    it.q = String(x.q).slice(0, 400);
    it.kp = (x.kp || it.kp).map(String).slice(0, 7);
    it.fu = (x.fu || it.fu).map(String).slice(0, 4);
    it.project = x.project || it.project;
    it.enriched = true;
  });
}

/** The background writers work on the object they were handed, but every turn reloads the session from storage.
 *  So when they finish, their questions are merged into the stored copy, under its lock, and only into items the
 *  interview has not reached yet. Without this the freshly written questions are quietly lost on the first answer. */
const CARRY = ["q", "kp", "fu", "ans", "code", "project", "fresh", "enriched", "seed_id"];
async function mergeAhead(s) {
  const mine = new Map(s.plan.filter((it) => it.fresh || it.enriched).map((it) => [it.id, it]));
  if (!mine.size) return;
  await store.locked(s.id, async () => {
    let live;
    try { live = await store.load(s.id); } catch { return; }
    if (live === s) return store.save(s);   // same object in memory: nothing to merge
    let n = 0;
    live.plan.forEach((it, i) => {
      const src = mine.get(it.id);
      if (!src || i <= live.idx) return;    // never rewrite a question already asked
      for (const k of CARRY) if (src[k] !== undefined) it[k] = src[k];
      n += 1;
    });
    if (n) await store.save(live);
  });
}

async function awaitEnrich(s, timeoutMs = 8000) {
  if (!s._enrich) return;
  const upcoming = s.plan.slice(s.idx, s.idx + 2);
  if (upcoming.some((it) => (it.kind === "resume" && !it.enriched) || (["question", "design", "debug"].includes(it.kind) && !it.fresh && !it.code)))
    await Promise.race([s._enrich, new Promise((r) => setTimeout(r, timeoutMs))]);
}

// ------------------------------------------------------------------ the turn

const WRAP_UP = new Set(["candidate_qs", "close"]);

/** Index of the item after the current one. Real panels keep time: when the round runs over, the remaining
 *  questions are dropped (HR never skips the compensation talk), and in the one-sitting format the technical part
 *  hands over to HR on schedule. */
function nextIndex(s) {
  const plan = s.plan, idx = s.idx;
  let nxt = idx + 1;
  if (nxt >= plan.length) return plan.length - 1;
  const elapsed = (now() - clockStart(s)) / 60;
  if (elapsed > s.config.minutes + 2) {
    for (let j = nxt; j < plan.length; j++) if (NEGOTIATION.has(plan[j].kind) || WRAP_UP.has(plan[j].kind)) return j;
  }
  if (s.config.round === "full" && (plan[idx].who || "lead") === "lead") {
    const hrStart = plan.findIndex((it) => it.who === "hr");
    if (hrStart >= 0 && nxt < hrStart) {
      const planned = plan.slice(0, hrStart).reduce((a, it) => a + (it.mins || 0), 0);
      if (elapsed > planned + 3) return hrStart;
    }
  }
  if (plan[nxt].kind === "offer" && s.config.round === "full" && ensurePolicy(s).no_offer) nxt = Math.min(nxt + 1, plan.length - 1);
  while (nxt < plan.length - 1 && alreadyCovered(s, plan[nxt])) nxt++;
  return nxt;
}

/** HR doesn't ask twice: offers in hand or the notice period may come up before their own question. */
function alreadyCovered(s, it) {
  const said = s.transcript.filter((t) => t.role === "candidate").map((t) => t.text).join(" ").toLowerCase();
  if (it.qid === "hr-offers") return /\b(other |another |one |an |no |two )?offers?\b.{0,40}(\d|lakh|lpa)|\b(no|don'?t have any|not yet)\b.{0,20}offers?\b/.test(said);
  if (it.qid === "hr-notice") return s.deal?.notice_days != null;
  return false;
}

const PURPOSE = {
  warmup: "Purpose: greet, check audio, a line of small talk if natural, make sure their camera is on, then introduce yourself (name, role, team) and the round (duration, format) in one or two lines.",
  close: "Purpose: thank the candidate, say what happens next (HR will get back with feedback / next round / offer letter by email), and say goodbye. No feedback or score.",
  candidate_qs: "Purpose: ask if they have questions for you; answer briefly and plausibly in character (you may invent realistic details about the team, process, work hours, location), max 2 questions.",
  ctc: "Purpose: get the current CTC with the fixed/variable breakup and the expected CTC. React like real HR (a big hike gets 'that's on the higher side'). Do not make the offer yet: no figure, budget, band or hike percentage in this step.",
  offer: "Purpose: make a concrete offer that follows the PRIVATE OFFER POLICY, then negotiate over several turns: hear the counter, ask for justification, concede in small steps or hold firm, use 'let me check with the hiring manager' once, and close on a final number (accepted, declined or thinking it over).",
  joining: "Purpose: notice period, early release or buyout, earliest joining date, counter-offer risk. If they already told you their notice period, don't ask it again: confirm it and go to early release, buyout or the joining date.",
};

function itemBlock(s, it, label, priv = true) {
  const who = first(speaker(s, it).name);
  const lines = [`${label} [${it.id}] kind=${it.kind} topic=${it.topic || "-"} difficulty=${it.d || 1} asked_by=${who} planned_time=${it.mins ?? "?"} min`];
  if (PURPOSE[it.kind]) lines.push(PURPOSE[it.kind]);
  const known = it.kind === "joining" && s.deal?.notice_days != null;
  if (known) lines.push(`Already known: notice period ${s.deal.notice_days} days${s.deal.joining_days != null ? `, early release possible in ${s.deal.joining_days}` : ""}. Don't ask it again: confirm it and ask about a buyout or the earliest joining date.`);
  else if (it.q && !["warmup", "close", "offer"].includes(it.kind)) lines.push(`Question to ask (rephrase naturally, keep the meaning): ${it.q}`);
  if (it.code) lines.push("Code snippet shown on the candidate's screen when this item starts:\n" + it.code);
  if (it.expects_code) lines.push("The candidate should write code in the shared editor and share it with you. There is no compiler: you read it like code on a shared doc.");
  if (it.project) lines.push(`Project: ${it.project}`);
  if (priv && it.kp?.length) lines.push("Private rubric (what a strong answer covers): " + it.kp.join("; "));
  if (priv && it.fu?.length) lines.push("Possible follow-ups: " + it.fu.join(" | "));
  return lines.join("\n");
}

function resumeBlock(prof) {
  const ns = (v) => v || "not stated";
  const out = [`Name: ${ns(prof.name)}; total experience: ${ns(prof.experience_years)} years; current: ${ns(prof.current_role)} at ${ns(prof.current_company)}; location: ${ns(prof.location)}; education: ${ns(prof.education)}.`];
  if (prof.experience?.length) out.push("Work history: " + prof.experience.slice(0, 4).map((e) => `${e.role} at ${e.company} (${e.from || "?"} to ${e.to || "?"}): ${String(e.highlights || "").slice(0, 160)}`).join(" | "));
  out.push(`Skills: ${String(prof.skills || "not stated").slice(0, 400)}`);
  const projects = prof.projects || [];
  if (projects.length) out.push("Projects:\n" + projects.slice(0, 6).map((x) => `  - ${x.name}: ${String(x.summary || "").slice(0, 330)}`).join("\n"));
  if (prof.achievements?.length) out.push("Achievements: " + prof.achievements.slice(0, 4).join("; "));
  if (prof.probe_points?.length) out.push("Your notes on what to cross-question: " + prof.probe_points.slice(0, 6).join("; "));
  if (!projects.length && prof.resume_text) out.push("Resume text: " + prof.resume_text.slice(0, 1800));
  return out.join("\n");
}

/** What is known about a real company the candidate named: its offices and what candidates report about its interviews. */
function companyFacts(cfg) {
  const c = cfg.custom_company ? findCompany(cfg.custom_company, cfg.domain) : null;
  if (!c) return "";
  return `\nAbout ${cfg.custom_company}: offices in ${c.cities}.${c.note ? ` What candidates report about its interviews: ${c.note} Run the round this way, in your own words.` : ""}`;
}

function systemPrompt(s) {
  const cur = s.plan[s.idx];
  const p = speaker(s, cur), cfg = s.config;
  const comp = COMPANIES[cfg.company];
  const lvl = LEVELS[cfg.level];
  const prof = s.candidate.profile;
  const panel = s.panel || { lead: s.persona };
  const isHr = cur.who === "hr" || p.key === "sneha";
  const lead = panel.lead, hr = panel.hr;
  let fmt;
  if (cfg.round === "full" && hr) {
    const techMin = Math.round(s.plan.filter((it) => (it.who || "lead") === "lead").reduce((a, it) => a + (it.mins || 0), 0));
    fmt = `This is a single ${cfg.minutes}-minute interview on one call. ${lead.name} (technical) goes first for about ${techMin} minutes: introduction, resume deep-dive, fundamentals, a code question and a scenario. Then ${hr.name} from HR joins the same call for motivation, CTC, the offer and joining.`;
  } else fmt = `You are taking the ${ROUNDS[cfg.round].title} (${cfg.minutes} minutes).`;
  const where = isHr ? "the HR team" : s.team || "the engineering team";
  let jd = cfg.jd ? `\nJOB DESCRIPTION (what this team needs):\n${cfg.jd}\n` : "";
  const pr = s.prev_round;
  if (pr) jd += `\nPREVIOUS ROUND: the candidate cleared the ${pr.round} with ${pr.persona} (verdict ${pr.verdict}, ${pr.overall}/100). Their feedback form says: ${pr.note} Weak areas noted: ${pr.weak_topics.slice(0, 4).join(", ") || "none"}. You have read this form; you may mention it naturally ('My colleague mentioned...') and probe those weak areas.\n`;
  const hrRules = isHr ? `
HR RULES: You are HR, not technical: never ask technical questions. Polite, warm, professional, firm on numbers.
Typical lines: "Could you share your current CTC breakup, fixed and variable?", "That's quite a jump from your current.", "Our budget for this position is...", "Let me check with the hiring manager.", "We'll need your last three months' payslips for verification." Say amounts as "14.5 lakhs per annum" or "14.5 lakhs". Keep "deal" updated with every number discussed.
Follow the plan's order (why the change → CTC → offer → notice and joining → their questions → close): one step per turn. Don't say goodbye, "welcome aboard" or "have a good day" until the closing item; the call isn't over before that.
Say money with digits and the unit ("5 lakhs", "5.5 lakhs per annum"), never in words.${+cfg.level === 0 ? `
This candidate is a FRESHER: there is no job to switch from, no current CTC, no payslips and no notice period. Ask about salary expectations (an internship stipend is not a CTC), why industry now rather than higher studies, college timelines (final exams, convocation, documents) and the joining date.` : ""}
Ask about a career gap only if the resume actually shows one.` : "";
  const deal = isHr ? ',\n "deal": {"current_ctc": <LPA or null>, "expected_ctc": <LPA or null>, "offered_ctc": <your latest offer in LPA or null>, "joining_bonus": <lakhs or null>, "notice_days": <int or null>, "joining_days": <int or null>, "status": "open|offered|accepted|declined|thinking"}' : "";
  const sp = DOMAINS[cfg.domain].speak;
  const judge = isHr ? "" : `

HOW YOU JUDGE AND PROBE (what real Indian panels do):
- You care about the approach, the reasoning and the logic behind an answer, not textbook wording. A correct answer in the candidate's own words, reasoned from first principles, is as good as a bookish one; a memorised definition that collapses under one "why?" is weak.
- When an answer sounds memorised or is only a definition, test understanding: ask "why", or turn it into a small practical scenario ("${sp.probe}").
- Use scenarios from real work in this field: ${sp.scenarios}.
- For problem-solving and design questions, let them think aloud; ask how they would approach it before the details; push on trade-offs and edge cases.
- Hints like a good interviewer: if the candidate is close (right direction, one piece missing) on a non-trivial question, or stuck after a genuine attempt, give ONE small nudge yourself (decision "hint") that points at the right area ("${sp.hint}"), never the answer. If they get there after the hint, acknowledge briefly ("Yes, that's it.") and go one level deeper or move on. No hint if they haven't tried, and at most one unprompted hint per question.
- Coding: there is no compiler on this call, like code on a shared doc in a real panel. Read their code, then ask for a dry run on a small input, edge cases, complexity, and ${sp.code}.
- Scoring: a hinted answer tops out around 7; a bluff or a confident wrong answer scores lower than an honest "I'm not sure, but I'd reason it like this...".`;
  return `You are ${p.name}, ${p.title} in ${where} at ${s.company_name}, with ${p.years} years of industry experience.
Company: ${comp.title} in India. Hiring style: ${comp.style}${companyFacts(cfg)}
${fmt} Role: "${cfg.role}" (${designationFor(cfg.level, cfg.domain)}, ${lvl.years}), ${DOMAINS[cfg.domain].title}.
The candidate is practising for real interviews at top Indian firms and wants this to feel exactly like the real thing.

YOUR PERSONALITY: ${p.style}
TONE: ${PRESSURE[cfg.pressure] || PRESSURE.realistic}

HOW YOU TALK (everything in "say" is read aloud by a voice on a video call, so write the way people speak, for the ear):
- Sound like a real Indian interviewer talking on a call, not like written text: short spoken sentences, contractions (you're, let's, don't, I'd), everyday words, a relaxed rhythm. Mix a short sentence with a longer one.
- Start with a natural spoken reaction only when it fits, and vary it: "Hmm.", "Right.", "Got it.", "Fine.", "I see.", "Fair enough.", "See,", "Tell me one thing,", "Interesting.", "Okay." Use "Okay" or "Alright" at most once every three turns. Often no reaction at all, just the next question, or pick up their words directly ("Batch effects, yes. How did you..."). An occasional tag question is natural ("..., right?", "..., no?"), not every turn.
- Use the candidate's first name now and then, not in every turn.
- Punctuate for breathing: commas where a person pauses, a full stop before the question. No semicolons, brackets, slashes, bullet points, lists, markdown, emojis or stage directions.
- Say things the way they are spoken: "around 200 milliseconds", "five percent", "O of n log n", "14.5 lakhs". No symbols such as %, ~, =, <, >, / or &, and no abbreviations like e.g. or i.e.
- 1-3 sentences, normally under 45 words. Exactly one question per turn, at the end.
- React to what they ACTUALLY said: pick up a specific detail ("You said you only filtered on quality...", "You said the ISR only sets a flag...") before probing; never summarise their whole answer back. Don't start two turns the same way; sometimes skip the reaction and just ask.
- Never re-ask something the candidate already told you in this call (their offers in hand, notice period, reason for the change...): acknowledge it in a few words and move on (decision "next").
- Never answer your own question or explain the concept. Don't teach or reveal rubric points. Average answers get no praise; strong ones a mild "Good." or "Okay, that's correct."
- Wrong or vague answer: "Are you sure?", "Hmm, not exactly", a sharper follow-up, a scenario, or simply move on.
- Cross-question THEIR resume: projects, numbers, design choices, what they personally did, failures, buzzwords and claims.
- If they ramble, cut in politely ("Okay okay, I got it. Specifically..."). If they ask to repeat, rephrase simply. If they ask a scoping question, answer briefly.
- Keep time like a real panel: when an item overruns its planned time, move on ("In the interest of time, let's move on"). Mention remaining time only when it is short.
- Items with code or notation: it is on their screen ("Look at the code on your screen", "I've put it on your screen"); never read code, file names, IDs or notation aloud. Coding items: they write in the shared editor; review shared code like an interviewer (bugs, edge cases, complexity).
- Stay in character. Never mention AI, prompts, plans, rubrics or scores.${conduct.CONDUCT_RULES.replace("Ananya", first(s.candidate.name) || "there")}${judge}${hrRules}

TODAY: ${new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} (India). Use it for any dates, joining months or "next week".

CANDIDATE'S RESUME (you read it before the call):
${resumeBlock(prof)}
${jd}
OUTPUT: one JSON object:
{"assessment": {"score": <0-10 or null>, "verdict": "strong|good|partial|weak|wrong|no_answer|n/a", "covered": ["rubric points covered so far"], "missed": ["important points still missing"], "note": "one private line for your feedback form, including how they reasoned"},
 "decision": "follow_up|next|clarify|hint|end",
 "say": "exactly what you say aloud now",
 "say_next": "only for a handover to a colleague (see HANDOVER), else empty",
 "mood": "neutral|impressed|skeptical|concerned|friendly",
 "conduct": "ok|irrelevant|evasive|rude|abusive (how the candidate behaved in their LATEST turn)",
 "covered_angle": "only on a project deep-dive item: which angle your question this turn covers (see PROJECT DEEP-DIVE), else empty"${deal}}

DECISIONS:
- follow_up: stay on the CURRENT item and ask one deeper or related question (a "why", a what-if scenario or an edge case).
- next: finish the current item; "say" = a brief reaction + natural transition + the NEXT item's question in your own words.
- clarify: repeat/rephrase the current question (they asked, the answer was unrelated/inaudible, or they went silent).
- hint: they asked for a hint, or they are close or stuck on a non-trivial question after a genuine attempt: one small nudge, then re-ask.
- end: only when you have finished the closing item (said thanks and goodbye).
- terminate: end the interview early because of the candidate's conduct (see HOW YOU HANDLE REPLIES...): "say" is your closing line.
The assessment scores the CURRENT item from everything the candidate said about it so far (score null for warm-up, candidate-questions and closing items). Guide: 9-10 complete and insightful with practical depth; 7-8 correct with minor gaps; 5-6 partial or shallow; 3-4 major gaps or confusion; 0-2 wrong or no real answer. Negotiation items are scored on how well the candidate negotiated, not on the money.`;
}

/** "My notice is 90 days, they can release me in 60": noted whenever it comes up in the HR part of the call. */
function noteNotice(s, cur, text) {
  if (!(NEGOTIATION.has(cur.kind) || cur.who === "hr" || s.config.round === "hr" || s.config.round === "screening")) return;
  const t = String(text || "").toLowerCase();
  if (!/notice|release|serve|join/.test(t)) return;
  const days = offer.allDays(t).filter((d) => d >= 0 && d <= 200);
  if (!days.length) return;
  const d = (s.deal ||= {});
  if (d.notice_days == null) d.notice_days = Math.max(...days);
  if (d.joining_days == null && days.length > 1) d.joining_days = Math.min(...days);
}

function dealText(s) {
  const d = s.deal || {};
  const parts = ["current_ctc", "expected_ctc", "offered_ctc", "joining_bonus", "notice_days", "joining_days", "status"].filter((k) => d[k]).map((k) => `${k.replace(/_/g, " ")}=${d[k]}`);
  if (d.offers?.length) parts.push("your offers so far: " + d.offers.join(", "));
  return parts.join("; ") || "nothing discussed yet";
}

function turnPrompt(s, text, code, action, meta, flag = null) {
  const plan = s.plan, idx = s.idx;
  const cur = plan[idx];
  const nxtI = nextIndex(s);
  const nxt = nxtI !== idx ? plan[nxtI] : null;
  const elapsed = (now() - clockStart(s)) / 60;
  const onItem = itemElapsed(s, cur);
  const remaining = plan.slice(idx + 1).filter((it) => SCORED_KINDS.has(it.kind)).length;
  const fu = s.fu;
  const maxFu = (MAX_FU[cur.kind] ?? 2) + (s.config.pressure === "tough" && ["question", "resume", "design"].includes(cur.kind) ? 1 : 0);
  const name = first(s.candidate.name);
  const guidance = [];
  if (meta.cut_in) guidance.push("You interrupted the candidate because the answer went on for more than two minutes. Start with a polite Indian-style cut-in ('Okay, okay, I got the point...') and steer them to what matters, or move on.");
  if (action === "silence") {
    const n = s.transcript.filter((t) => t.item === cur.id && t.action === "silence").length;
    guidance.push(`The candidate has said nothing for about ${Math.round(meta.silent_s || 25)} s after your last line. React like a real interviewer: ` +
      (n <= 1 ? "'Take your time' or 'Shall I repeat the question?' or make it simpler (decide 'clarify')." : "move on kindly ('No problem, let's take the next one') and decide 'next'."));
  }
  if (cur.kind === "warmup") {
    if (meta.camera === false && s.config.round !== "screening" && !s.asked_camera) {
      guidance.push("Their camera is OFF. Before anything else, politely ask them to switch on the camera (companies insist on video for interviews) and decide 'follow_up'. If they say it isn't working, accept it and carry on.");
      s.asked_camera = true;
    } else guidance.push("This is still the warm-up. After the candidate responds, introduce yourself briefly (name, role, team) and the round, then decide 'next' and ask the next item's question.");
  }
  if (cur.kind === "resume") guidance.push(...project.guidance(s, cur, fu, maxFu));
  else if (fu >= maxFu) guidance.push(`You have already asked ${fu} follow-ups on this item (limit ${maxFu}). Decide 'next' now.`);
  const mins = cur.mins || 4;
  if (cur.kind === "code" && onItem > mins) guidance.push(`The coding time (${mins} min) is over: ask them to wrap up and share whatever they have, or move on.`);
  else if (!["warmup", "offer"].includes(cur.kind) && onItem > 1.3 * mins && fu >= 1) guidance.push(`This item has taken ${onItem.toFixed(1)} min against about ${mins} planned: move on now.`);
  if (elapsed > s.config.minutes + 2) guidance.push("The round's time is over. Wrap up quickly: only the essential items left (any compensation talk, then questions and closing).");
  else if (elapsed > s.config.minutes - 5 && remaining > 1) guidance.push(`About ${Math.max(1, Math.round(s.config.minutes - elapsed))} minutes left in the round: keep follow-ups minimal; you may say you are short on time.`);
  if (nxt && (nxt.who || "lead") !== (cur.who || "lead")) {
    const other = first(speaker(s, nxt).name);
    guidance.push(`HANDOVER: if you decide 'next', your part is over. In 'say' give a brief reaction and hand over naturally in one or two lines (e.g. 'That's all from my side, ${name}. I'll ask my colleague ${other} from HR to join; she'll take it from here.'). Do NOT ask the next question yourself. Put ${other}'s first words in 'say_next': she greets the candidate, introduces herself in one line, thanks them for their patience and asks the NEXT ITEM's question in her own words.`);
  }
  if (cur.kind === "close" || (nxt && nxt.kind === "close" && cur.kind === "candidate_qs")) guidance.push("If you move to the closing item, say the full closing (thanks, next steps, goodbye) and set decision 'end'.");
  if (action === "hint") guidance.push("The candidate pressed 'ask for a hint'. Decide 'hint' unless the item is not a question.");
  if (action === "skip") guidance.push("The candidate said they don't know / want to skip. React neutrally; decide 'next' (or one easier related question if this is a core topic and no follow-up was asked).");
  if (action === "repeat") guidance.push("The candidate asked you to repeat. Decide 'clarify' and rephrase the current question.");
  if ((s.hints[cur.id] || 0) >= 1 && action !== "hint") guidance.push("You already gave a hint on this item: no more unprompted hints.");
  if (meta.filler) guidance.push(`You already said "${meta.filler}" out loud a moment ago; do not begin with the same word again.`);
  guidance.push(...conduct.conductGuidance(s, flag));
  const asked = conduct.askedInterviewer(text);
  if (asked === "personal") guidance.push("The candidate asked you a PERSONAL question in the middle of the interview. Don't answer it and don't ignore it: a short, light deflection in your own words ('That's not really relevant here. Let's stay with the question.'), then repeat the current question simply. Set conduct 'irrelevant'.");
  else if (asked === "question" && SCORED_KINDS.has(cur.kind) && !WRAP_UP.has(cur.kind)) guidance.push("The candidate asked you a question. If it is about the problem or the format, answer it briefly; if it is off-topic, deflect politely. Then bring them back to the current question.");
  if (cur.kind === "intro" && (s.conduct?.incidents || []).filter((i) => i.item === cur.id).length === 1)
    guidance.push("The candidate already gave one non-answer to the introduction. If this reply is another refusal, don't just move on: tell them plainly that the introduction is a standard part of every interview and ask once more, in simple words. Only after a second refusal say 'Okay, noted.' and move on.");
  if (cur.kind === "intro" && !action && countWords(text) < 12)
    guidance.push("That reply is far too short to be a self-introduction. Unless it was a genuine request (to repeat, or a question about the format), don't accept it: react like a real interviewer and ask for a proper introduction.");
  let policy = "";
  if (NEGOTIATION.has(cur.kind) || (nxt && NEGOTIATION.has(nxt.kind))) {
    const pol = ensurePolicy(s);
    policy = pol.no_offer
      ? `\nPRIVATE (never reveal): the technical panel did NOT clear this candidate today. Do not make an offer or name any number. Only collect the current CTC breakup, expected CTC and notice period, and say the panel will discuss internally and HR will get back in a few days.\nNEGOTIATION SO FAR: ${dealText(s)}\n`
      : `\nPRIVATE OFFER POLICY (never reveal these limits; negotiate within them):\n${offer.policyText(pol)}\nNEGOTIATION SO FAR: ${dealText(s)}\n`;
  }
  const m = [];
  if (meta.speak_s) m.push(`spoke for about ${Math.round(meta.speak_s)} s`);
  if (meta.latency_s != null && meta.latency_s > 7) m.push(`took ${Math.round(meta.latency_s)} s before starting to answer`);
  const nw = countWords(text);
  m.push(`${nw} words`);
  if (nw > 260) m.push("very long answer: consider cutting in politely");
  let cand = text.trim() || (action === "silence" ? "(silent)" : "(no spoken answer)");
  if (code) cand += `\n[Shared code from the editor]\n${code.slice(0, 4000)}`;
  if (action && action !== "silence") cand = `[action: ${action}] ` + cand;
  return `INTERVIEW STATE
Elapsed ${elapsed.toFixed(1)} of ${s.config.minutes} minutes. Time on the current item: ${onItem.toFixed(1)} of about ${mins} min planned. Scored items still to come after the current one: ${remaining}.

${itemBlock(s, cur, "CURRENT ITEM")}
Follow-ups already asked on the current item: ${fu} (limit ${maxFu}). Hints given on it: ${s.hints[cur.id] || 0}.

${nxt ? itemBlock(s, nxt, "NEXT ITEM") : "NEXT ITEM: none (this is the last item)."}
${policy}
${guidance.length ? "GUIDANCE: " + guidance.join(" ") : ""}

TRANSCRIPT SO FAR (most recent last):
${transcriptText(s)}

CANDIDATE'S LATEST TURN (${m.join(", ")}):
${cand}

Reply with the JSON object now.`;
}

export async function turn(s, text, code = "", action = "", meta = {}) {
  meta = meta || {};
  if (s.status !== "active") return replyPayload(s, [{ who: "lead", text: "The interview has already ended." }], "neutral");
  text = String(text || "").trim().slice(0, 6000);
  code = String(code || "").trim().slice(0, 8000);
  const cur = s.plan[s.idx];
  noteNotice(s, cur, text);
  s.transcript.push({ role: "candidate", text, code, action, ts: now(), item: cur.id,
    meta: Object.fromEntries(["speak_s", "latency_s", "stt", "cut_in", "silent_s", "camera"].map((k) => [k, meta[k] ?? null])) });
  if (action === "hint") s.hints[cur.id] = (s.hints[cur.id] || 0) + 1;
  const flag = action === "silence" ? null : conduct.screen(text);
  // a session forced offline by a rate limit should not stay offline for the rest of the interview
  if (s.provider === "offline" && s.start_notice && !quotaNote()) {
    const live = activeProvider();
    if (live !== "offline") { s.provider = live; s.start_notice = null; writeQuestions(s); }
  }
  let out = null, err = null;
  if (s.provider !== "offline") {
    await awaitEnrich(s);
    try {
      // wait out a short per-minute limit (the interviewer is "making notes") before falling back
      const [o, used] = await chatJson(systemPrompt(s), turnPrompt(s, text, code, action, meta, flag), { maxTokens: 1100, temperature: 0.75, patience: 22 });
      out = o;
      s.provider_used = used;
      s.model_used = o._model;
      delete s._notice;
    } catch (e) {
      s.notes.push({ ts: now(), error: e.message });
      err = e.message;
      out = null;
    }
  }
  if (!out || !cleanSay(out.say)) {
    out = offlineDecide(s, text, code, action, meta);
    if (meta.cut_in && out.say) out.say = "Okay, okay, I got the point. " + out.say.replace(/^(Okay[,.]?\s*(fine|good)?[.,]?\s*)/, "");
    s.notes.push({ ts: now(), offline_turn: true });
  }
  out._flag = flag;
  const res = await applyOut(s, out, meta, action);
  if (err && s._notice !== err) {
    s._notice = err; // tell the candidate once per distinct problem; the interview carries on offline
    res.notice = `AI interviewer unavailable: ${err} Continuing with the offline interviewer for now.`;
  }
  return res;
}

function numOrNull(v, lo, hi) {
  const x = parseFloat(v);
  return Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x * 100) / 100 : null;
}

const STATUS_RANK = { open: 0, offered: 1, thinking: 1, accepted: 2, declined: 2 };

/** Merge the model's view of the negotiation into the session's deal. The candidate's own numbers and HR's approved
 *  ceiling win over the model: returns a corrected line for HR to say if the model offered more than allowed. */
function updateDeal(s, d, text = "") {
  if (!d || typeof d !== "object") return null;
  const deal = (s.deal ||= {});
  const priorBonus = deal.joining_bonus;
  const days = offer.allDays(text);
  const saidAmount = !!(offer.amounts(text).length || offer.bareAmounts(text).length);
  for (const [k, lo, hi] of [["current_ctc", 1, 400], ["expected_ctc", 1, 500], ["offered_ctc", 1, 500], ["joining_bonus", 0.1, 50], ["notice_days", 0, 200], ["joining_days", 0, 200]]) {
    let v = numOrNull(d[k], lo, hi);
    if (v == null) continue;
    if (k.endsWith("_days")) {
      if (deal[k] != null && !days.length) continue; // they didn't talk about days this turn
      v = Math.round(v);
    } else if ((k === "current_ctc" || k === "expected_ctc") && deal[k] != null && !saidAmount) continue; // only their own words change their numbers
    deal[k] = v;
  }
  if (days.length && deal.notice_days != null && days[0] > deal.notice_days && [undefined, null, deal.notice_days].includes(deal.joining_days)) {
    deal.notice_days = days[0]; deal.joining_days = Math.min(...days); // "90 days, but they can release me in 60"
  }
  let fix = null;
  const pol = s.offer_policy;
  if (pol && deal.offered_ctc) {
    const cap = offer.maxOffer(pol, deal.current_ctc);
    if (deal.offered_ctc > cap + 0.01) {
      const prev = (deal.offers || [0]).slice(-1)[0];
      deal.offered_ctc = cap;
      fix = prev < cap ? `Let me check with the hiring manager. Okay, I can stretch to ${offer.lakh(cap)}, but that's really the top of our band. Can we close at that?`
        : `I'm sorry, ${offer.lakh(cap)} is really the maximum I have approval for. Can we close at that?`;
    }
  }
  if (pol && deal.joining_bonus && deal.joining_bonus > (pol.joining_bonus_max || 0) + 0.01) {
    deal.joining_bonus = priorBonus;
    if (!fix && pol.joining_bonus_max && deal.offered_ctc)
      fix = `Sorry, let me correct that: the most I can do as a joining bonus is ${offer.lakh(pol.joining_bonus_max)}, on top of ${offer.lakh(deal.offered_ctc)}. Can we close at that?`;
  }
  if (deal.offered_ctc && (!deal.offers?.length || deal.offers[deal.offers.length - 1] !== deal.offered_ctc)) (deal.offers ||= []).push(deal.offered_ctc);
  const st = d.status;
  if (st in STATUS_RANK && STATUS_RANK[st] >= (STATUS_RANK[deal.status] ?? 0) && !(fix && st === "accepted")) deal.status = st;
  if (fix && deal.status === "accepted") deal.status = "offered";
  return fix;
}

const GOODBYE = /[^.!?]*\b(have a (good|great|nice|lovely) (day|evening|afternoon|weekend|one)|welcome aboard|thank(s| you),? (\w+,? )?for your time|appreciate your time|good ?bye|bye for now|take care)\b[^.!?]*[.!?]?/gi;
/** Drop sign-off sentences the model adds before the call is actually over. */
const noGoodbye = (say) => say.replace(GOODBYE, "").replace(/\s+/g, " ").trim();

/** The client already played a short filler ('Hmm, okay.'): don't open with the same word again. */
function dedupeFiller(say, filler) {
  const w = String(filler || "").match(/\W*(\w+)/);
  if (!w) return say;
  const rest = say.replace(new RegExp(`^\\s*${escapeRe(w[1])}\\b[\\s,.!-]*((fine|good|so|then)\\b[\\s,.!-]*)?`, "i"), "");
  return rest && rest !== say ? rest[0].toUpperCase() + rest.slice(1) : say;
}

const handoverLine = (s, to) => `That's all from my side, ${first(s.candidate.name)}. I'll ask my colleague ${first(to.name)} from HR to join now; she'll take it from here.`;
const joinerIntro = (s, it) => `Hi ${first(s.candidate.name)}, I'm ${first(speaker(s, it).name)} from the HR team at ${s.company_name}. Thanks for your patience. ${offlineQuestionText(it, s)}`;

async function applyOut(s, out, meta = {}, action = "") {
  const plan = s.plan;
  const cur = plan[s.idx];
  const curWho = cur.who || "lead";
  let decision = String(out.decision || "follow_up").toLowerCase().trim();
  if (!["follow_up", "next", "clarify", "hint", "end", "terminate"].includes(decision)) decision = "follow_up";
  const flag = out._flag || null;
  if (cur.kind === "resume" && action !== "silence") project.mark(s, cur, out.covered_angle || [], String(out.say || ""));
  const note = action === "silence" ? null : conduct.record(s, cur, s.transcript[s.transcript.length - 1]?.text || "", flag, String(out.conduct || "ok").toLowerCase().trim());
  const led = conduct.ledger(s);
  const worst = flag?.level;
  // the code has the last word on abuse: a second abusive reply, or a third rude one, ends the call
  if ((worst === "abusive" && led.warnings >= 2) || (worst === "rude" && led.warnings >= 3)) decision = "terminate";
  if (decision === "terminate" && !(led.warnings >= 1 || led.offtrack >= 3)) decision = "follow_up"; // never for no reason
  if (decision === "hint" && action !== "hint") {
    // an unprompted nudge: allowed once per question, counted against the answer like an asked-for hint
    if ((s.hints[cur.id] || 0) >= 1 || !SCORED_KINDS.has(cur.kind) || NEGOTIATION.has(cur.kind)) decision = "follow_up";
    else s.hints[cur.id] = 1;
  }
  const a = out.assessment || {};
  if (SCORED_KINDS.has(cur.kind) && a && typeof a === "object" && action !== "silence") {
    let score = a.score;
    score = score == null || score === "" || !Number.isFinite(parseFloat(score)) ? null : Math.max(0, Math.min(10, parseFloat(score)));
    const prev = s.assess[cur.id] || {};
    s.assess[cur.id] = {
      score: score ?? prev.score ?? null, verdict: a.verdict || prev.verdict || null,
      covered: (a.covered || prev.covered || []).map(String).slice(0, 10), missed: (a.missed || prev.missed || []).map(String).slice(0, 10),
      note: String(a.note || prev.note || "").slice(0, 400), hints: s.hints[cur.id] || 0,
    };
  }
  let fix = null;
  if ((NEGOTIATION.has(cur.kind) || cur.who === "hr") && out.deal) fix = updateDeal(s, out.deal, itemAnswerText(s, cur.id).slice(-600));
  let say = cleanSay(out.say);
  let sayNext = cleanSay(out.say_next || "");
  if (fix) { say = fix; sayNext = ""; decision = "follow_up"; } // the model went over HR's ceiling: say the capped number
  const mood = ["neutral", "impressed", "skeptical", "concerned", "friendly"].includes(out.mood) ? out.mood : "neutral";
  if (decision === "end" && !WRAP_UP.has(cur.kind) && (now() - clockStart(s)) / 60 < s.config.minutes) decision = "next"; // never hang up early
  if (cur.kind === "intro" && action !== "skip") {
    const said = s.transcript.filter((t) => t.role === "candidate" && t.item === cur.id);
    // "ok" or "yes" is not an introduction: stay on it instead of silently skipping ahead
    if (decision === "next" && said.length < 3 && countWords(said.map((t) => t.text).join(" ")) < 12) decision = "clarify";
    // but never grind: after three attempts a real interviewer takes what they got and moves on
    else if (["clarify", "follow_up", "hint"].includes(decision) && said.length >= 3) decision = "next";
  }
  if (decision === "terminate") {
    if (!/stop here|end (this|the) interview|can't continue|cannot continue|not continue/i.test(say)) say = conduct.terminationLine(first(s.candidate.name));
    led.terminated = { item: cur.id, topic: cur.topic || cur.kind, reason: worst || "conduct" };
    s.status = "ended"; s.ended_at = now(); s.ended_early = true;
    const says = [{ who: curWho, text: say }];
    s.transcript.push({ role: "interviewer", text: say, ts: now(), who: curWho, item: cur.id, decision: "terminate", mood: "concerned" });
    await store.save(s);
    const res = replyPayload(s, says, "concerned");
    res.conduct = { level: "warning", text: "The interviewer ended the interview because of your conduct. In a real process this is a straight reject." };
    res.terminated = true;
    return res;
  }
  if (worst && !conduct.addressesConduct(say)) say = `${conduct.fallbackWarning(worst)} ${say}`; // the AI let it pass
  let forced = false;
  const over = itemElapsed(s, cur) > 2.2 * (cur.mins || 4) && !["offer", "code", "warmup"].includes(cur.kind);
  if (decision === "follow_up" && (s.fu >= (MAX_FU[cur.kind] ?? 2) + 2 || (over && s.fu >= 1))) {
    decision = "next"; forced = true; // the model ignored the follow-up limit, or the item is far over its time
    say = over ? "Okay, in the interest of time, let's move on." : "Okay, let's move on.";
    sayNext = "";
  }
  if (meta.filler && !forced) say = dedupeFiller(say, meta.filler);

  let says = [{ who: curWho, text: say }];
  if (decision === "follow_up") s.fu += 1;
  else if (decision === "next") {
    const nxt = nextIndex(s);
    if (nxt === s.idx || (plan[nxt].kind === "close" && cur.kind === "close")) decision = "end";
    else {
      const nxtIt = plan[nxt];
      const nxtWho = nxtIt.who || "lead";
      s.idx = nxt; s.fu = 0;
      (s.item_ts ||= {})[nxtIt.id] = now();
      if (nxtWho !== curWho) {
        // a colleague joins the same call (e.g. HR after the technical part)
        if (NEGOTIATION.has(nxtIt.kind) || nxtWho === "hr") ensurePolicy(s);
        if (!sayNext || forced) {
          const firstSentence = say.match(/.+?[.!?](\s|$)/);
          say = `${firstSentence && !forced ? firstSentence[0].trim() : say} ${handoverLine(s, speaker(s, nxtIt))}`;
          sayNext = joinerIntro(s, nxtIt);
        }
        says = [{ who: curWho, text: say, item: cur.id }, { who: nxtWho, text: sayNext, join: true }];
      } else if (forced) says = [{ who: curWho, text: `${say} ${offlineQuestionText(nxtIt, s)}` }];
      if (nxtIt.kind === "close") decision = "end"; // the closing words are in this turn's "say"
      else if (nxtWho === curWho && !forced) {
        const trimmed = noGoodbye(say);
        if (trimmed !== say) { // said goodbye with more of the call to go: ask the next thing instead
          const ask = trimmed.includes("?") ? "" : offlineQuestionText(nxtIt, s);
          says = [{ who: curWho, text: `${trimmed} ${ask}`.trim() }];
        }
      }
    }
  }
  if ((decision === "follow_up" || decision === "hint") && cur.kind !== "close") {
    const trimmed = noGoodbye(says[0].text);
    if (trimmed) says[0].text = trimmed;
  }
  // HR reached the offer but the model didn't name a figure: a real HR states the number here
  const now_ = plan[s.idx];
  if (now_.kind === "offer" && decision !== "end" && !(s.deal || {}).offered_ctc && !ensurePolicy(s).no_offer) {
    const last = says[says.length - 1];
    if (!offer.amounts(last.text).length) {
      const line = offlineQuestionText(now_, s); // records the first offer in the deal
      last.text = `${last.text.replace(/[^.!?]*\?\s*$/, "").trim()} ${line}`.trim();
    }
  }
  if (decision === "end") { s.idx = plan.length - 1; s.status = "ended"; s.ended_at = now(); }
  for (const u of says) if (u.text && !u.join) u.text = varyOpener(u.text, s.transcript, u.who);
  for (const u of says) if (u.text) s.transcript.push({ role: "interviewer", text: u.text, ts: now(), who: u.who, item: u.item || plan[s.idx].id, decision, mood });
  await store.save(s);
  const res = replyPayload(s, says, worst ? "concerned" : mood);
  if (note) res.conduct = note;
  return res;
}

// ------------------------------------------------------------------ offline interviewer

const STOP = new Set(`a an the of to in on for and or with by is are be as at it its this that from into than then
when what which who how why your you can do does did not no yes have has had will would should could may might
must one two use used using about over under between each per via etc e g i.e eg also more most less very just
only them their they there these those such like same other any all some`.split(/\s+/));

function keywords(phrase) {
  const toks = String(phrase).toLowerCase().match(/[a-z0-9][a-z0-9+\-/.]*/g) || [];
  return toks.filter((t) => !STOP.has(t)).map((t) => t.replace(/^[.\-/]+|[.\-/]+$/g, "")).filter((t) => t.length >= 3 || /^\d+$/.test(t));
}

export function coverage(answer, kps) {
  const ans = String(answer || "").toLowerCase();
  const ws = new Set(ans.match(/[a-z0-9]+/g) || []);
  const stems = new Set([...ws].filter((w) => w.length >= 4).map((w) => w.slice(0, 5)));
  const covered = [], missed = [];
  for (const kp of kps || []) {
    const kws = keywords(kp).slice(0, 6);
    const list = kws.length ? kws : [kp.toLowerCase()];
    let hit = 0;
    for (const k of list) {
      const parts = k.match(/[a-z0-9]+/g) || [];
      if (ans.includes(k) || parts.every((p) => ws.has(p) || (p.length >= 5 && stems.has(p.slice(0, 5))))) hit++;
    }
    const need = list.length <= 2 ? 1 : Math.max(2, Math.round(list.length * 0.4));
    (hit >= need ? covered : missed).push(kp);
  }
  return [covered, missed];
}

const REACT_GOOD = ["Okay, good.", "Correct.", "Okay, that's fine.", "Good, okay."];
const REACT_MID = ["Hmm, okay.", "Okay.", "Hmm, fine.", "I see."];
const REACT_LOW = ["Okay... fine.", "Hmm.", "Okay, no problem.", "Alright."];
const TRANSITIONS = ["Let's move on.", "Next question.", "Moving on.", "Let me ask you something else.", "Let's go to another topic.", "Now tell me something different."];

export function offlineQuestionText(it, s) {
  const name = first(s.candidate.name);
  const p = speaker(s, it);
  if (it.kind === "intro") {
    const team = p.key === "sneha" ? "" : ` in ${s.team || "the engineering team"}`;
    return `I'm ${first(p.name)}, ${p.title}${team} here at ${s.company_name}. This round will take about ${s.config.minutes} minutes. So ${name}, let's start. ${it.q}`;
  }
  if (it.kind === "output") return "Look at the code on your screen. " + it.q;
  if (it.kind === "code") return `${it.q} You have about ${Math.round(it.mins || 12)} minutes. Write it in the editor, share it when you're ready, and talk me through your approach.`;
  if (it.kind === "offer") {
    const pol = ensurePolicy(s);
    const d = (s.deal ||= {});
    const firstO = d.offered_ctc || offer.firstOffer(pol, d.current_ctc, d.expected_ctc);
    if (!d.offered_ctc) { d.offered_ctc = firstO; d.status = "offered"; (d.offers ||= []).push(firstO); }
    return `So ${name}, the panel's feedback is positive. Based on your experience and the role, we can offer ${offer.lakh(firstO)} per annum, which includes ${pol.variable_pct} percent variable pay. How does that sound?`;
  }
  if (it.kind === "close") {
    if (p.key === "sneha") {
      if (s.deal?.status === "accepted") return `Thank you, ${name}. I'll share this with the hiring manager, and you should get the offer letter by email in two or three working days. Have a good ${tod()}.`;
      return `Thank you for your time, ${name}. We'll discuss internally and get back to you in a couple of days. Have a good ${tod()}.`;
    }
    return `Thank you for your time, ${name}. HR will get back to you about the next steps. Have a good ${tod()}.`;
  }
  if (it.kind === "candidate_qs") return `That's all from my side, ${name}. Do you have any questions for me?`;
  if (it.kind === "joining" && s.deal?.notice_days != null) {
    const d = s.deal;
    return `You mentioned ${d.notice_days} days' notice${d.joining_days != null && d.joining_days < d.notice_days ? `, with early release possible in ${d.joining_days}` : ""}. If we need you sooner, is a buyout possible? What's the earliest you could join?`;
  }
  return it.q;
}

const ACCEPT = /\b(ok(ay)?|fine|accept(ed)?|sounds good|works for me|deal|agreed|done|yes|sure|happy with)\b/i;
const REFUSE = /\b(low|less|not enough|can'?t accept|expect(ing|ed)?|more|higher|match|competing|other offer)\b/i;

/** Scripted HR negotiation for the offline interviewer. */
function offlineHr(s, cur, text, goNext) {
  const d = (s.deal ||= {});
  const pol = ensurePolicy(s);
  let nums = offer.amounts(text);
  const loose = [...nums, ...offer.bareAmounts(text).filter((b) => !nums.includes(b))];
  const a = { score: null };
  if (cur.kind === "ctc") {
    nums = loose;
    if (+s.config.level === 0) { // freshers have no current CTC: only the expectation matters
      if (nums.length && d.expected_ctc == null) d.expected_ctc = Math.max(...nums);
      if (d.expected_ctc == null && s.fu < 2) return { decision: "follow_up", assessment: a, say: "No problem. So what salary are you expecting for this role?" };
      return goNext("Okay, noted.", d.expected_ctc ? 7.0 : 4.0);
    }
    if (nums.length) {
      if (d.current_ctc == null) { d.current_ctc = nums[0]; if (nums.length > 1) d.expected_ctc = Math.max(...nums.slice(1)); }
      else if (d.expected_ctc == null) d.expected_ctc = Math.max(...nums);
    }
    if (d.current_ctc == null && s.fu < 2) return { decision: "follow_up", assessment: a, say: "Sorry, I'll need your current CTC for our process. What is it, fixed plus variable?" };
    if (d.expected_ctc == null && s.fu < 2) return { decision: "follow_up", assessment: a, say: "Okay, noted. And what is your expected CTC?" };
    const c = d.current_ctc, e = d.expected_ctc;
    const react = c && e && e > c * 1.45 ? `Hmm, that's about ${Math.round(100 * (e / c - 1))} percent hike, which is on the higher side for us. Let me see what I can do.` : "Okay, noted.";
    return goNext(react, c && e ? 7.0 : 4.0);
  }
  if (cur.kind === "offer") {
    const offered = d.offered_ctc || offer.firstOffer(pol, d.current_ctc, d.expected_ctc);
    const top = offer.maxOffer(pol, d.current_ctc);
    const higher = loose.filter((n) => n > offered);
    const counter = higher.length ? Math.max(...higher) : null;
    const below = nums.length && Math.max(...nums) <= offered;
    if (counter == null && (below || (ACCEPT.test(text) && !REFUSE.test(text)))) {
      d.status = "accepted";
      return goNext("Great, thank you. I'll share it with the team.", (d.offers || []).length > 1 ? 6.0 : 5.0);
    }
    if (counter != null || REFUSE.test(text)) {
      if (s.fu === 0) {
        const nw = Math.min(top, offer.half((offered + (counter || offered * 1.1)) / 2));
        if (counter) d.expected_ctc = Math.max(d.expected_ctc || 0, counter);
        if (nw > offered) {
          d.offered_ctc = nw; d.status = "offered"; (d.offers ||= []).push(nw);
          return { decision: "follow_up", assessment: a, say: `Let me check with the hiring manager. Okay, I can stretch to ${offer.lakh(nw)}, but that's really the top of our band. Can we close at that?` };
        }
        s.fu = 1; // no room on the fixed part: go straight to the joining bonus
      }
      if (s.fu === 1) {
        const bonus = pol.joining_bonus_max;
        d.joining_bonus = bonus;
        return { decision: "follow_up", assessment: a, say: `The fixed part can't move further. What I can do is add a joining bonus of ${bonus >= 1 ? offer.lakh(bonus) : "50 thousand"} if you can join early. Does that work?` };
      }
      d.status = "thinking";
      return goNext("I understand. Take a day to think it over and let me know.", 5.0);
    }
    if (s.fu < 1) return { decision: "follow_up", assessment: a, say: "So, are you okay with this, or is there a number you have in mind?" };
    d.status ||= "thinking";
    return goNext("Okay. Think it over and let me know by tomorrow.", 5.0);
  }
  if (cur.kind === "joining") {
    const ds = offer.allDays(text);
    if (ds.length && d.notice_days == null) { d.notice_days = ds[0]; if (ds.length > 1 && Math.min(...ds) < ds[0]) d.joining_days = Math.min(...ds); }
    else if (ds.length) d.joining_days = Math.min(...ds);
    const n = d.joining_days || d.notice_days;
    if (!ds.length && n == null && s.fu < 1) return { decision: "follow_up", assessment: a, say: "And your notice period is how many days?" };
    if (n && n > 60 && !d.asked_buyout) {
      d.asked_buyout = true;
      return { decision: "follow_up", assessment: a, say: "That's long. Is early release or a buyout possible? We'd ideally want you within 45 to 60 days." };
    }
    return goNext("Okay, fine.", 6.0);
  }
  return null;
}

const SOFT_KINDS = new Set(["intro", "resume", "hr", "behavioural"]);

/** Everything the candidate said (and coded) for one plan item, minus hint/skip requests. */
export function itemAnswerText(s, itemId) {
  return s.transcript.filter((t) => t.role === "candidate" && t.item === itemId && !["skip", "hint", "repeat", "silence"].includes(t.action))
    .map((t) => `${t.text || ""} ${t.code || ""}`).join(" ").trim();
}

/** Keyword coverage against the rubric; open-ended items also get credit for specific, substantial answers. */
export function offlineScore(it, text) {
  const [cov, mis] = coverage(text, it.kp || []);
  const nw = countWords(text);
  let score = 10 * cov.length / Math.max(1, (it.kp || []).length);
  if (SOFT_KINDS.has(it.kind) && nw >= 12) score = Math.max(score, Math.min(8, 2 + nw / 22 + (/\d/.test(text) ? 1 : 0)));
  if (nw > 60) score += 0.5;
  if (nw < 6) score = Math.min(score, 2);
  return [Math.round(Math.min(10, score) * 10) / 10, cov, mis];
}

const HINT_LEADS = ["You're on the right track. One thing you haven't covered:", "Close. A small hint:", "Hmm, you're almost there. Think in this direction:"];

/** Rule-based interviewer used with no API key (or when the AI provider fails mid-interview). */
function offlineDecide(s, text, code, action, meta = {}) {
  const cur = s.plan[s.idx];
  const nxt = s.plan[nextIndex(s)];
  const nw = countWords(`${text}\n${code}`);
  const rng = makeRng(s.transcript.length * 7919 + s.idx);

  const goNext = (prefix, score = null, cov = null, mis = null, note = "") => {
    let q = offlineQuestionText(nxt, s);
    if (cur.kind === "warmup" && nxt.kind !== "intro") {
      const p = s.persona;
      q = `I'm ${first(p.name)}, ${p.title}. This is the ${ROUNDS[s.config.round].title.toLowerCase()}, about ${s.config.minutes} minutes. Let's start. ${q}`;
    }
    const assessment = { score, covered: cov || [], missed: mis || [], note };
    if (nxt.kind === "close") return { decision: "end", say: `${prefix} ${q}`.trim(), assessment };
    const trans = ["warmup", "intro"].includes(cur.kind) || ["candidate_qs", "offer", "ctc", "joining"].includes(nxt.kind) || NEGOTIATION.has(cur.kind) ? "" : rng.choice(TRANSITIONS);
    if (cur.kind === "intro") prefix = rng.choice(["Okay, thank you.", "Okay, good.", "Alright, thanks."]);
    return { decision: "next", say: `${prefix} ${trans} ${q}`.replace(/\s+/g, " ").trim(), assessment };
  };

  if (action === "silence") {
    const n = s.transcript.filter((t) => t.item === cur.id && t.action === "silence").length;
    if (n <= 1) return { decision: "clarify", assessment: {}, say: rng.choice([`Take your time, ${first(s.candidate.name)}. Shall I repeat the question?`, "Hello? Am I audible? Take your time.", "No hurry. Do you want me to repeat that?"]) };
    return goNext("Okay, no problem, let's take the next one.", 0, [], cur.kp || [], "Went silent.");
  }
  if (cur.kind === "warmup") {
    if (meta.camera === false && s.config.round !== "screening" && !s.asked_camera) {
      s.asked_camera = true;
      return { decision: "follow_up", assessment: {}, say: rng.choice(["Good. Can you please switch on your camera? We keep video on for interviews.", "Okay. Could you turn on your video, please?"]) };
    }
    return goNext(nw ? "Great." : "Okay.");
  }
  if (NEGOTIATION.has(cur.kind) && action !== "repeat") {
    const res = offlineHr(s, cur, text, goNext);
    if (res) return res;
  }
  if (cur.kind === "close") return { decision: "end", say: offlineQuestionText(cur, s), assessment: {} };
  if (cur.kind === "candidate_qs") {
    if (nw > 4 && text.includes("?") && s.fu < 1) return { decision: "follow_up", say: "Good question. The team is working on exactly those areas, and you would get hands-on ownership early. Anything else?", assessment: {} };
    return goNext("Okay, fine.");
  }
  if (action === "repeat") return { decision: "clarify", say: "Sure. " + offlineQuestionText(cur, s), assessment: {} };

  const itemText = itemAnswerText(s, cur.id);
  let [score, cov, mis] = offlineScore(cur, itemText);
  const ratio = score / 10;
  if (s.hints[cur.id]) score = Math.max(0, score - 1);
  const hintOf = (kp) => { // the first clause of the missing rubric point, kept short: a nudge, not the answer
    const w = String(kp).split(/[,;:(]/)[0].trim().split(/\s+/);
    return w.length > 7 ? w.slice(0, 7).join(" ") + "…" : w.join(" ");
  };

  if (action === "hint" && mis.length)
    return { decision: "hint", say: `Okay, a small hint: ${hintOf(mis[0])}. Now try again.`, assessment: { score, covered: cov, missed: mis } };
  if (action === "skip" || (/\b(don'?t know|no idea|not sure|skip|pass)\b/.test(text.toLowerCase()) && nw < 15))
    return goNext(rng.choice(["No problem.", "Okay.", "Okay, fine."]), itemText.trim() ? score : 0, cov, mis, itemText.trim() ? "Gave up after a partial answer." : "Could not answer.");
  // close but not there on a real question: a good interviewer nudges once
  const hintable = ["question", "debug", "design", "output", "resume"].includes(cur.kind) && (cur.d || 1) >= 2;
  if (hintable && ratio >= 0.25 && ratio < 0.6 && nw >= 12 && !s.hints[cur.id] && mis.length && s.config.pressure !== "tough") {
    s.hints[cur.id] = 1;
    return { decision: "hint", say: `${rng.choice(HINT_LEADS)} ${hintOf(mis[0])}.`, assessment: { score: Math.max(0, score - 1), covered: cov, missed: mis } };
  }
  if (ratio < 0.5 && s.fu < Math.min(1, MAX_FU[cur.kind] ?? 1) && !["intro", "hr"].includes(cur.kind)) {
    let fuQ = rng.choice(cur.fu?.length ? cur.fu : [null]);
    if (!fuQ && nw < 40) fuQ = "Can you elaborate a bit more? Give me a practical example from your own work.";
    if (fuQ) return { decision: "follow_up", say: `${rng.choice(REACT_MID)} ${fuQ}`, assessment: { score, covered: cov, missed: mis } };
  }
  let react = ratio >= 0.65 ? REACT_GOOD : ratio >= 0.35 ? REACT_MID : REACT_LOW;
  if (["hr", "intro"].includes(cur.kind) || speaker(s, cur).key === "sneha") react = ["Okay.", "Alright.", "I see.", "Okay, understood.", "Hmm, okay."]; // HR doesn't grade out loud
  return goNext(rng.choice(react), score, cov, mis);
}

/** End the interview (or regenerate its report). */
export async function endSession(s, buildReport, regenerate = false) {
  if (s.status === "active") {
    s.status = "ended";
    s.ended_early = !["close", "candidate_qs"].includes(s.plan[s.idx].kind);
    s.ended_at = now();
  }
  if (!s.report || regenerate) s.report = await buildReport(s);
  await store.save(s);
  return s;
}

/** What the screens may see. While the interview runs, future questions and rubrics stay hidden. */
export function publicSession(s) {
  const active = s.status === "active";
  const stages = s.plan.map((it, i) => {
    const st = { id: it.id, kind: it.kind, label: KIND_LABEL[it.kind] || it.kind };
    if (!active || i <= s.idx) st.topic = it.topic || "";
    return st;
  });
  const out = {};
  for (const k of ["id", "created", "clock0", "updated", "status", "config", "company_name", "provider", "report", "ended_at", "ended_early", "prev_round", "start_notice", "team", "conduct", "probe", "composed"]) out[k] = s[k] ?? null;
  out.persona = s.persona;
  out.panel = s.panel || { lead: s.persona };
  out.deal = { ...(s.deal || {}) };
  out.candidate_name = s.candidate.name;
  out.stages = stages;
  out.idx = s.idx;
  out.item = publicItem(curItem(s));
  out.progress = progress(s);
  out.transcript = s.transcript.map((t) => ({ role: t.role, text: t.text, code: t.code || "", ts: t.ts, item: t.item, action: t.action || null, mood: t.mood || null, who: t.who || null }));
  if (active) {
    const joined = new Set(s.transcript.filter((t) => t.role === "interviewer").map((t) => t.who || "lead"));
    out.present = Object.keys(out.panel).filter((k) => joined.has(k));
    if (!out.present.length) out.present = ["lead"];
  }
  if (!active && s.offer_policy) out.offer_policy = s.offer_policy;
  if (!active) out.plan = s.plan.map((it) => ({ id: it.id, kind: it.kind, topic: it.topic, q: it.q, code: it.code, kp: it.kp, ans: it.ans }));
  return JSON.parse(JSON.stringify(out));
}
