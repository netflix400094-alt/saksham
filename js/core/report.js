// After the call: an Indian panel-style feedback form, a per-question review and speech metrics.
import * as offer from "./offer.js";
import { COMPANIES, DOMAINS, LEVELS, ROUNDS, designationFor } from "./catalog.js";
import { KIND_LABEL, SCORED_KINDS, itemAnswerText, offlineScore } from "./engine.js";
import { conductSummary } from "./conduct.js";
import { depth as projectDepth } from "./project.js";
import { LLMError, chatJson } from "./llm.js";
import { first, now } from "./util.js";

export const VERDICTS = ["Strong Hire", "Hire", "Lean Hire", "Lean No Hire", "No Hire"];
const FILLERS = ["basically", "actually", "umm", "um", "uh", "you know", "kind of", "sort of", "literally", "so yeah", "i mean", "like i said", "what to say", "na"];
const HEDGES = ["i think", "maybe", "probably", "not sure", "i guess", "i'm not sure", "may be", "i believe", "somewhat", "something like"];
const COMPETENCY_OF_KIND = {
  question: "Technical fundamentals", output: "Code reading & C", code: "Coding & problem solving", design: "System design & architecture",
  debug: "Debugging & root-cause", resume: "Project depth & ownership", intro: "Communication & presence", hr: "HR & career clarity",
  behavioural: "Ownership & teamwork", ctc: "Negotiation & HR", offer: "Negotiation & HR", joining: "Negotiation & HR",
};

export const verdictFor = (x) => (x >= 80 ? "Strong Hire" : x >= 68 ? "Hire" : x >= 57 ? "Lean Hire" : x >= 42 ? "Lean No Hire" : "No Hire");
const r1 = (x) => Math.round(x * 10) / 10;
const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const nWords = (t) => (String(t || "").match(/\w+/g) || []).length;
const uniq = (arr) => [...new Set(arr)];

function answersByItem(s) {
  const out = {};
  for (const t of s.transcript) {
    if (t.role !== "candidate") continue;
    const d = (out[t.item] ||= { text: [], code: "", words: 0, speak_s: 0, turns: 0, actions: [] });
    if (t.text) d.text.push(t.text);
    if (t.code) d.code = t.code;
    if (t.action) d.actions.push(t.action);
    d.turns++;
    d.words += nWords(t.text);
    d.speak_s += +(t.meta?.speak_s || 0);
  }
  return out;
}

/** Scored plan items the candidate actually reached. */
export function askedItems(s) {
  const touched = new Set(s.transcript.map((t) => t.item));
  const ans = answersByItem(s);
  return s.plan.filter((it, i) => SCORED_KINDS.has(it.kind) && touched.has(it.id) && (it.id in ans || i < s.idx));
}

const countPhrase = (joined, p) => joined.split(` ${p} `).length - 1;

export function speechMetrics(s) {
  const turns = s.transcript.filter((t) => t.role === "candidate" && (t.text || "").trim());
  const text = turns.map((t) => t.text).join(" ").toLowerCase();
  const ws = text.match(/[a-z0-9']+/g) || [];
  const voiced = turns.filter((t) => t.meta?.speak_s);
  const speak = voiced.reduce((a, t) => a + +t.meta.speak_s, 0);
  const voicedWords = voiced.reduce((a, t) => a + nWords(t.text), 0);
  const lat = turns.map((t) => t.meta?.latency_s).filter((x) => x != null).map(Number);
  const joined = " " + ws.join(" ") + " ";
  const tally = (list, n) => Object.fromEntries(list.map((f) => [f, countPhrase(joined, f)]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, n));
  const fillers = tally(FILLERS, 8), hedges = tally(HEDGES, 6);
  const perTurn = turns.map((t) => nWords(t.text));
  const nf = Object.values(fillers).reduce((a, b) => a + b, 0);
  return {
    answers: turns.length, words: ws.length,
    speaking_min: speak ? r1(speak / 60) : null,
    wpm: speak > 20 ? Math.round(voicedWords / (speak / 60)) : null,
    fillers, filler_per_100: ws.length ? r1(100 * nf / ws.length) : 0, hedges,
    avg_latency_s: lat.length ? r1(avg(lat)) : null,
    avg_answer_words: perTurn.length ? Math.round(avg(perTurn)) : 0,
    long_answers: perTurn.filter((w) => w > 230).length, short_answers: perTurn.filter((w) => w < 8).length,
    dont_know: turns.filter((t) => t.action === "skip" || /\b(don'?t know|no idea)\b/.test(t.text.toLowerCase())).length,
    hints: Object.values(s.hints || {}).reduce((a, b) => a + b, 0),
    voice_turns: turns.filter((t) => t.meta?.stt).length,
  };
}

function commNotes(m) {
  const notes = [];
  if (m.wpm) {
    if (m.wpm > 175) notes.push(`You spoke fast (~${m.wpm} words/min). Slow down to ~130-150 so technical points land.`);
    else if (m.wpm < 95) notes.push(`Pace was slow (~${m.wpm} words/min); long pauses read as uncertainty. Structure the answer in your head, then speak in one flow.`);
    else notes.push(`Comfortable pace (~${m.wpm} words/min).`);
  }
  if ((m.filler_per_100 || 0) > 4) notes.push(`Filler words were frequent (${m.filler_per_100} per 100 words, mostly ${Object.keys(m.fillers).slice(0, 3).map((k) => `'${k}'`).join(", ")}). Replace them with a short pause.`);
  if (Object.values(m.hedges || {}).reduce((a, b) => a + b, 0) >= 4) notes.push("Lots of hedging ('I think', 'maybe', 'probably'). State what you know with conviction and say clearly where your knowledge ends.");
  if (m.avg_latency_s && m.avg_latency_s > 8) notes.push(`You took ~${m.avg_latency_s} s on average to start answering. It's fine to say 'Let me think for a second' out loud, then reason aloud.`);
  if ((m.long_answers || 0) >= 2) notes.push("Several answers ran very long. Lead with a one-line answer, then add depth only if asked.");
  if ((m.short_answers || 0) >= 3) notes.push("Several answers were one-liners. Add the 'why' and a practical example from your own work.");
  return notes;
}

// ------------------------------------------------------------------ offline report

function offlineNote(s, qs, strong, weak, verdict) {
  if (!qs.length) return "The interview ended before any scored question, so there is nothing to evaluate yet.";
  const name = first(s.candidate.name) || "Candidate";
  const good = uniq(strong.slice(0, 3).map((q) => q.topic || q.label)).join(", ");
  const bad = uniq(weak.slice(0, 3).map((q) => q.topic || q.label)).join(", ");
  const parts = [`${name} attempted ${qs.length} question${qs.length !== 1 ? "s" : ""}.`];
  if (good) parts.push(`Answers were solid on ${good}.`);
  if (bad) parts.push(`Understanding of ${bad} needs more depth; key points were missing.`);
  parts.push({ "Strong Hire": "Recommended for the next round.", Hire: "Recommended for the next round.", "Lean Hire": "Can be considered for the next round with some reservations.",
    "Lean No Hire": "Not recommended at this point; fundamentals need strengthening.", "No Hire": "Not recommended for the next round." }[verdict]);
  parts.push("(Offline evaluation by keyword coverage. Add an AI key in Settings for a full panel-style review that judges your reasoning.)");
  return parts.join(" ");
}

export function offlineReport(s) {
  const ans = answersByItem(s);
  const items = askedItems(s);
  const m = speechMetrics(s);
  const qs = [], comp = {}, topicScores = {};
  for (const it of items) {
    const a = s.assess[it.id] || {};
    const txt = itemAnswerText(s, it.id);
    const [calc, cov, mis] = offlineScore(it, txt);
    let sc = a.score;
    if (sc == null) sc = txt.trim() ? calc : 0;
    const missed = a.missed?.length ? a.missed : mis;
    qs.push({
      item_id: it.id, kind: it.kind, label: KIND_LABEL[it.kind] || it.kind, topic: it.topic || "", question: it.q, code: it.code || "",
      your_answer_summary: (ans[it.id]?.text || []).join(" ").slice(0, 400) || "(no answer)",
      score: sc, verdict: a.verdict || (sc >= 8 ? "strong" : sc >= 6.5 ? "good" : sc >= 4 ? "partial" : "weak"),
      covered: a.covered?.length ? a.covered : cov, missed: missed.slice(0, 6),
      ideal_answer: it.ans || "Cover: " + (it.kp || []).join("; "),
      tip: missed.length ? "Mention: " + missed.slice(0, 3).join("; ") : "Good coverage. Add a real example.", hints: a.hints || 0,
    });
    (comp[COMPETENCY_OF_KIND[it.kind] || "Technical fundamentals"] ||= []).push(sc);
    if (it.topic && it.kind !== "intro") (topicScores[it.topic] ||= []).push(sc);
  }
  const compList = Object.entries(comp).map(([k, v]) => ({ name: k, score: r1(avg(v)), comment: avg(v) >= 7 ? "Solid." : avg(v) >= 5 ? "Partly there." : "Needs work." }));
  let overall = qs.length ? Math.round(10 * avg(qs.map((q) => q.score))) : 0;
  const planned = s.plan.filter((it) => SCORED_KINDS.has(it.kind)).length;
  if (planned && qs.length < planned * 0.6) overall = Math.round(overall * (0.6 + 0.4 * qs.length / planned)); // ended early
  const strong = qs.filter((q) => q.score >= 7);
  const weak = qs.filter((q) => q.score < 5.5).sort((a, b) => a.score - b.score);
  const verdict = verdictFor(overall);
  return {
    overall, verdict, next_round: ["Strong Hire", "Hire"].includes(verdict) ? "Yes" : verdict === "Lean Hire" ? "Maybe" : "No",
    headline: qs.length ? `${strong.length} of ${qs.length} answers were solid; weakest areas: ${uniq(weak.slice(0, 3).map((q) => q.topic)).join(", ") || "none"}.` : "The interview ended before any scored question.",
    panel_note: offlineNote(s, qs, strong, weak, verdict), competencies: compList,
    strengths: strong.slice(0, 4).filter((q) => q.covered.length).map((q) => `${q.topic || q.label}: covered ${q.covered.slice(0, 2).join(", ")}`),
    improvements: weak.slice(0, 5).filter((q) => q.missed.length).map((q) => `${q.topic || q.label}: missed ${q.missed.slice(0, 2).join(", ")}`),
    questions: qs, communication: { score: null, notes: commNotes(m) }, red_flags: [],
    study_plan: weak.slice(0, 5).map((q) => ({ topic: q.topic || q.label, why: `Scored ${q.score}/10`, what: "Revise: " + q.missed.slice(0, 3).join("; ") })),
    hr_notes: "", topic_scores: Object.fromEntries(Object.entries(topicScores).map(([k, v]) => [k, r1(avg(v))])),
    metrics: m, mode: "offline", coverage: [qs.length, planned],
  };
}

// ------------------------------------------------------------------ AI report

/** squeeze 0 = full prompt; 1 = compact (model answers only where the bank has none); 2 = summary only (for
 *  models whose free tier caps a reply near 1000 tokens). */
function reportPrompt(s, squeeze = 0) {
  const cfg = s.config, p = s.persona;
  const ans = answersByItem(s);
  const items = askedItems(s);
  const blocks = items.map((it) => {
    const a = s.assess[it.id] || {};
    const conv = s.transcript.filter((t) => t.item === it.id).map((t) => {
      let line = `${t.role === "interviewer" ? "Interviewer" : "Candidate"}: ${squeeze ? t.text.slice(0, squeeze === 1 ? 700 : 380) : t.text}`;
      if (t.code) line += `\n[code]\n${t.code.slice(0, squeeze ? 1200 : 2500)}`;
      if (t.action) line = `[${t.action}] ` + line;
      return line;
    });
    const ref = it.ans || "";
    const refLine = !squeeze ? `Reference answer: ${ref}\n` : ref ? "" : "needs_model_answer: yes\n";
    return `### ${it.id} | ${KIND_LABEL[it.kind]} | topic: ${it.topic || "-"}\nQuestion: ${it.q}\n` + (it.code ? `Code shown:\n${it.code}\n` : "") +
      `Rubric: ${(it.kp || []).join("; ")}\n${refLine}Live interviewer note: score=${a.score} note=${a.note || ""} hints=${a.hints || 0}\n` +
      "Exchange (the question was asked just before the candidate's first answer):\n" +
      (ans[it.id] ? conv.slice(-(squeeze === 0 ? 14 : squeeze === 1 ? 8 : 5)).join("\n") : "Candidate: (did not answer)");
  });
  const prof = s.candidate.profile;
  const d = s.deal || {};
  let dealLine = "";
  if (Object.keys(d).length) {
    const hidden = offer.maxOffer(s.offer_policy || offer.policy(cfg.level, cfg.company), d.current_ctc);
    dealLine = `\nNegotiation outcome: current CTC ${d.current_ctc}, expected ${d.expected_ctc}, offers made ${JSON.stringify(d.offers || [])}, final ${d.offered_ctc} LPA, status ${d.status}, notice ${d.notice_days} days. HR's hidden ceiling was ${hidden} LPA.\n` +
      "In hr_notes, judge the negotiation like a career coach: anchoring, justification with numbers, handling of the counter, notice-period handling, tone; and say what to do differently next time.";
  }
  const system = `You are ${p.name}, ${p.title}, on behalf of the interview panel, filling the post-interview feedback form at ${s.company_name} (an Indian ${COMPANIES[cfg.company].title.toLowerCase()}), exactly like an Indian technical panel does after a round, and then coaching the candidate honestly like a senior mentor. ` +
    "Real panels judge the approach, the reasoning and the logic behind an answer, not textbook wording: give full credit to a correct answer reasoned in the candidate's own words, give partial credit for a sound approach that missed a detail, and mark down memorised definitions that collapsed under a 'why', bluffing, and confident wrong answers. An answer reached after a hint is at most a 7. " +
    "Be specific, fair and blunt: quote what they said, name exact gaps, give model answers a strong Indian candidate would give. Never inflate scores. Refer to the candidate by first name or as 'the candidate', never with gendered pronouns. Judge only what is in the exchanges: do not penalise speech-to-text glitches or a single misheard question as a communication problem.";
  const idealSpec = !squeeze ? '"ideal_answer": "a model spoken answer (60-140 words) that a strong candidate would give in this interview: the reasoning first, then practical detail", '
    : '"ideal_answer": "ONLY for items marked needs_model_answer: a model spoken answer (50-90 words); omit this field for other items", ';
  const planned = s.plan.filter((it) => SCORED_KINDS.has(it.kind)).length;
  const head = `Round: ${ROUNDS[cfg.round].title} for "${cfg.role}" (${designationFor(cfg.level, cfg.domain)}, ${LEVELS[cfg.level].years}), domain ${DOMAINS[cfg.domain].title}.
Candidate: ${s.candidate.name}, experience ${prof.experience_years || "not stated"} years.
Interview status: ${s.conduct?.terminated ? "ENDED BY THE INTERVIEWER because of the candidate's conduct" : s.status === "ended" && !s.ended_early ? "completed" : "ended early by the candidate"}; ${items.length} scored items reached of ${planned} planned.${conductLine(s)}${projectLine(s)}

ITEMS:
${blocks.length ? blocks.join("\n") : "(no scored items were reached)"}
${dealLine}`;
  if (squeeze >= 2) {
    return [system, head + `
Write about the candidate by first name or as "the candidate"; never "he"/"she"/"his"/"her".
Return ONE short JSON object (keep the whole reply under 600 words):
{"overall": <0-100>, "verdict": "Strong Hire|Hire|Lean Hire|Lean No Hire|No Hire", "next_round": "Yes|Maybe|No",
 "headline": "one sentence",
 "panel_note": "3-4 sentences in the style of an Indian interview feedback form, with a recommendation for the next round",
 "competencies": [{"name": "...", "score": <0-10>, "comment": "max 10 words"}],
 "strengths": ["max 3, each one line with evidence"], "improvements": ["max 4, each one line: the gap and what to fix"],
 "communication": {"score": <0-10>, "notes": ["max 2 short notes"]},
 "red_flags": ["empty if none"],
 "study_plan": [{"topic": "...", "why": "short", "what": "short concrete exercise"}],
 "hr_notes": "only for HR/screening/managerial rounds, else empty"}
Use 4-5 competencies and at most 3 study_plan entries. Scores: 9-10 exceptional, 7-8 good, 5-6 average, 3-4 below bar, 0-2 poor.`];
  }
  return [system, head + `
Return ONE JSON object:
{"overall": <0-100>,
 "verdict": "Strong Hire|Hire|Lean Hire|Lean No Hire|No Hire",
 "next_round": "Yes|Maybe|No",
 "headline": "one sentence summary of the performance",
 "panel_note": "3-5 sentences in the style of an Indian interview feedback form (e.g. 'Candidate has good understanding of ... but lacks hands-on depth in ...'), including how the candidate reasoned through problems and handled scenarios, and whether you would recommend for the next round",
 "competencies": [{"name": "a competency for this role, e.g. Embedded C fundamentals / NGS data analysis / Statistics / SQL / DSA / Problem solving / Communication", "score": <0-10>, "comment": "short"}],
 "strengths": ["specific strengths with evidence"],
 "improvements": ["specific gaps, each with what exactly to fix"],
 "questions": [{"item_id": "p3", "your_answer_summary": "1-2 lines of what they actually said", "score": <0-10>, "verdict": "strong|good|partial|weak|wrong|no_answer", "missed": ["specific points missed"], ${idealSpec}"tip": "one actionable tip on the approach or reasoning"}],
 "communication": {"score": <0-10>, "notes": ["clarity, structure, conciseness, confidence, thinking aloud, Indian-English habits that hurt or helped"]},
 "red_flags": ["anything that would worry a real panel (bluffing, contradictions, can't explain own project, negativity about employer). Empty if none"],
 "study_plan": [{"topic": "...", "why": "...", "what": "concrete resources/exercises for the next 1-2 weeks"}],
 "hr_notes": "only for HR/screening/managerial rounds: how they handled CTC, notice period, motivation; else empty"}
Write about the candidate by first name or as "the candidate"; never "he"/"she"/"his"/"her".
Include every item id listed above in "questions". Use 4-6 competencies relevant to this round. Scores: 9-10 exceptional, 7-8 good, 5-6 average, 3-4 below bar, 0-2 poor.`];
}

function num(x, lo, hi, dflt = null) {
  const v = parseFloat(x);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
}

function merge(ai, base) {
  const rep = { ...base };
  const ov = num(ai.overall, 0, 100);
  if (ov != null) rep.overall = Math.round(ov);
  rep.verdict = VERDICTS.includes(ai.verdict) ? ai.verdict : verdictFor(rep.overall);
  for (const k of ["next_round", "headline", "panel_note", "hr_notes"]) if (typeof ai[k] === "string" && ai[k].trim()) rep[k] = ai[k].trim();
  const [answered, planned] = base.coverage || [0, 0];
  if (ov != null && planned && answered < planned * 0.6) {
    // ended early: a real panel can't clear someone on a fraction of the round (same rule as offline scoring)
    rep.overall = Math.round(ov * (0.6 + 0.4 * answered / planned));
    const v = verdictFor(rep.overall);
    if (VERDICTS.indexOf(v) > VERDICTS.indexOf(rep.verdict)) rep.verdict = v;
    if (!["Strong Hire", "Hire"].includes(rep.verdict)) rep.next_round = ["Lean No Hire", "No Hire"].includes(rep.verdict) ? "No" : "Maybe";
  }
  for (const k of ["strengths", "improvements", "red_flags"]) if (Array.isArray(ai[k])) rep[k] = ai[k].filter(Boolean).map(String).slice(0, 8);
  if (Array.isArray(ai.competencies) && ai.competencies.length)
    rep.competencies = ai.competencies.filter((c) => c && typeof c === "object" && c.name).slice(0, 7)
      .map((c) => ({ name: String(c.name).slice(0, 60), score: num(c.score, 0, 10, 0), comment: String(c.comment || "").slice(0, 200) }));
  if (Array.isArray(ai.study_plan)) rep.study_plan = ai.study_plan.filter((x) => x && typeof x === "object" && x.topic).slice(0, 7);
  const c = ai.communication || {};
  if (c && typeof c === "object") rep.communication = { score: num(c.score, 0, 10), notes: [...(c.notes || []).map(String).slice(0, 6), ...commNotes(rep.metrics)] };
  const byId = Object.fromEntries((ai.questions || []).filter((q) => q && typeof q === "object").map((q) => [q.item_id, q]));
  rep.questions = base.questions.map((q) => {
    const a = byId[q.item_id];
    if (!a) return q;
    q = { ...q };
    const sc = num(a.score, 0, 10);
    if (sc != null) q.score = r1(sc);
    for (const k of ["your_answer_summary", "verdict", "ideal_answer", "tip"]) if (typeof a[k] === "string" && a[k].trim()) q[k] = a[k].trim();
    if (Array.isArray(a.missed)) q.missed = a.missed.map(String).slice(0, 6);
    return q;
  });
  const ts = {};
  for (const q of rep.questions) if (q.topic && q.kind !== "intro") (ts[q.topic] ||= []).push(q.score);
  rep.topic_scores = Object.fromEntries(Object.entries(ts).map(([k, v]) => [k, r1(avg(v))]));
  rep.mode = "ai";
  return rep;
}

/** How far the panel actually got into each project: a thin deep-dive is itself a finding. */
function projectLine(s) {
  const d = projectDepth(s);
  return d ? `\nProject deep-dive reached: ${d}. If the panel could not get past the surface on a project, say so in the feedback: it usually means the candidate could not explain their own work in depth.` : "";
}

function conductLine(s) {
  const c = conductSummary(s);
  if (c.clean) return "";
  return `\nCONDUCT ON THE CALL (real panels reject for this regardless of technical answers): ${c.warnings} warning(s) for unprofessional language, ${c.offtrack || 0} irrelevant or evasive replies. Incidents: ${c.incidents.map((i) => `[${i.level} during ${i.topic}] "${i.quote}"`).join("; ")}. Mention it in the panel note and red flags.`;
}

/** Conduct caps the verdict like a real panel: abuse or a call ended for conduct is a reject; rudeness can't clear. */
function applyConduct(s, rep) {
  const c = conductSummary(s);
  rep.conduct = c;
  if (c.clean) return rep;
  const abusive = c.incidents.some((i) => i.level === "abusive"), rude = c.incidents.some((i) => i.level === "rude");
  const cap = c.terminated || abusive ? "No Hire" : rude ? "Lean No Hire" : c.offtrack >= 3 ? "Lean Hire" : null;
  if (cap && VERDICTS.indexOf(rep.verdict) < VERDICTS.indexOf(cap)) {
    rep.verdict = cap;
    rep.next_round = cap === "Lean Hire" ? "Maybe" : "No";
    rep.overall = Math.min(rep.overall, { "No Hire": 35, "Lean No Hire": 50, "Lean Hire": 64 }[cap]);
  }
  const flags = [];
  if (c.terminated) flags.push("The interviewer ended the interview early because of the candidate's conduct.");
  if (abusive) flags.push("Used abusive language on the call. In a real interview this ends the process immediately, whatever the technical answers.");
  else if (rude) flags.push(`Unprofessional or dismissive replies (${c.warnings} warning${c.warnings === 1 ? "" : "s"}). Panels treat attitude as seriously as knowledge.`);
  if (c.offtrack) flags.push(`${c.offtrack} repl${c.offtrack === 1 ? "y was" : "ies were"} irrelevant or dodged a standard question. Answer what is asked, even if only to say you don't know.`);
  rep.red_flags = [...flags, ...(rep.red_flags || []).filter((f) => !flags.includes(f))].slice(0, 8);
  return rep;
}

export async function buildReport(s) {
  let base = offlineReport(s);
  if (s.provider !== "offline" && base.questions.length) {
    // if a provider refuses the request as too large (Groq's free tier caps tokens per minute), step down:
    // full review -> compact review -> summary only
    let err = null;
    for (let squeeze = 0; squeeze <= 2; squeeze++) {
      const [system, user] = reportPrompt(s, squeeze);
      const [mx, need] = [[7000, 3000], [3600, 2400], [900, 500]][squeeze];
      try {
        const [ai, used] = await chatJson(system, user, { maxTokens: mx, temperature: 0.4, patience: 40, minOut: need });
        base = merge(ai, base);
        base.provider = used;
        err = null;
        break;
      } catch (e) {
        err = e;
        if (!(e instanceof LLMError) || ![413, 429].includes(e.code)) break;
      }
    }
    if (err) base.panel_note = `AI review unavailable (${err.message}); showing the offline evaluation. ` + base.panel_note;
  }
  applyConduct(s, base);
  base.generated = now();
  base.meta = {
    domain: s.config.domain, round: s.config.round, company: s.company_name, persona: s.persona.name, persona_title: s.persona.title,
    role: s.config.role, level: LEVELS[s.config.level].title, duration_min: r1(((s.ended_at || now()) - (s.clock0 || s.created)) / 60),
    ended_early: !!s.ended_early, panel: Object.values(s.panel || { lead: s.persona }).map((x) => ({ name: x.name, title: x.title })),
  };
  base.negotiation = offer.summary(s);
  base.offer_letter = base.conduct && !base.conduct.clean && (base.conduct.terminated || base.conduct.warnings) ? null : offer.letter(s, base);
  const d = s.deal || {};
  if (!base.offer_letter && d.offered_ctc && ["accepted", "offered", "thinking"].includes(d.status)) base.offer_on_hold = true;
  base.time_use = timeUse(s);
  return base;
}

/** Minutes spent on each question against the time the round planned for it. */
export function timeUse(s) {
  const ts = s.item_ts || {};
  const end = s.ended_at || now();
  const reached = s.plan.filter((it) => it.id in ts);
  return reached.map((it, i) => ({
    label: KIND_LABEL[it.kind] || it.kind, topic: it.topic || "", planned: r1(it.mins || 0),
    used: r1(((i + 1 < reached.length ? ts[reached[i + 1].id] : end) - ts[it.id]) / 60),
  }));
}
