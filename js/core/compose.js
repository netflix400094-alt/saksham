// Live question writing. The bank is a skeleton: it fixes WHICH topic comes next, at what difficulty, and what a
// good answer must contain. The question the candidate actually hears is written fresh for this call by the
// interviewer, from the role, the company, the level and the candidate's own stack. So the same topic never comes
// out in the same words twice, and questions can be framed around what this candidate has actually worked on.
//
// Items with code on screen (output prediction, coding) are NOT rewritten: their answers were verified by running
// them, and a made-up snippet with a wrong expected output is worse than a familiar question.
import { chatJson } from "./llm.js";
import { DOMAINS, LEVELS } from "./catalog.js";

const FRESH_KINDS = new Set(["question", "design", "debug"]);
const MAX_PER_CALL = 6;

const stackOf = (prof) => {
  const sk = (prof.skills || []).slice(0, 14).join(", ");
  const pr = (prof.projects || []).slice(0, 4).map((p) => p.name).filter(Boolean).join("; ");
  return [sk && `Skills: ${sk}`, pr && `Projects: ${pr}`].filter(Boolean).join(". ");
};

const SYS =
  "You write the questions an Indian technical interviewer actually asks out loud. You are given the topic, the " +
  "difficulty and what a strong answer must contain. Write a NEW question on that topic: not the example's wording, " +
  "not a textbook definition prompt.\n" +
  "Rules for every question:\n" +
  "- It must be answerable out loud in one to three minutes, with no compiler and no diagram.\n" +
  "- Prefer a situation over a definition: something that happened on a real project, a number that looks wrong, a " +
  "design decision, a trade-off, a failure to debug. 'What is X' is the weakest form; 'your X is doing Y, what now' is the strongest.\n" +
  "- It must have a real answer an experienced engineer would give, and a wrong answer must be possible.\n" +
  "- Where it fits naturally, frame it around the candidate's own stack, but never invent a project detail they did not state.\n" +
  "- Spoken English, 15 to 45 words, one question, no preamble, no markdown, no lists, no code.";

function userPrompt(s, items) {
  const cfg = s.config, prof = s.candidate.profile;
  const lvl = LEVELS[cfg.level];
  const lines = items.map((it, i) =>
    `${i + 1}. topic: ${it.topic || "general"} | difficulty ${it.d || 2} of 3 | kind: ${it.kind}` +
    `\n   the bank's version (do NOT reuse its wording or its exact scenario): ${String(it.q).slice(0, 260)}` +
    `\n   a strong answer must cover: ${(it.kp || []).slice(0, 6).join("; ").slice(0, 400)}`);
  return `Field: ${DOMAINS[cfg.domain].title}. Role: "${cfg.role}". Company: ${s.company_name}. ` +
    `Candidate: ${lvl.title} (${lvl.years}). ${stackOf(prof)}\n\n` +
    `Write one fresh question for each item below, on the SAME topic and at the same difficulty.\n\n${lines.join("\n")}\n\n` +
    `JSON: {"items": [{"n": 1, "q": "the spoken question", "kp": ["4-6 points a strong answer covers, max 10 words each"], ` +
    `"fu": ["2 follow-ups that go one level deeper, max 18 words each"], "ans": "the model answer an experienced engineer would give, 2-4 sentences"}]}`;
}

/** Rewrites the upcoming conceptual items in place. Safe to fail: the bank question stays. */
export async function compose(s, { timeoutMs = 45000 } = {}) {
  const items = s.plan.filter((it) => FRESH_KINDS.has(it.kind) && it.q && !it.fresh && !it.code);
  if (!items.length) return 0;
  let done = 0;
  for (let i = 0; i < items.length; i += MAX_PER_CALL) {
    const batch = items.slice(i, i + MAX_PER_CALL);
    let out;
    try {
      [out] = await Promise.race([
        chatJson(SYS, userPrompt(s, batch), { maxTokens: 2200, temperature: 0.9, patience: 20 }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
      ]);
    } catch (e) { if (!done) throw e; return done; }  // nothing written: let the caller see why
    const got = Array.isArray(out?.items) ? out.items : [];
    got.forEach((x, pos) => {
      // models drop the index more often than you would like: fall back to the order they came back in
      const nth = Number.isInteger(+x?.n) && +x.n >= 1 && +x.n <= batch.length ? +x.n - 1 : pos;
      const it = batch[nth];
      if (!it || !x?.q || it.fresh || s.plan.indexOf(it) <= s.idx) return; // never rewrite a question already asked
      const q = String(x.q).replace(/[\u2010-\u2015]/g, ", ").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();
      if (q.length < 20 || q.length > 420) return;
      it.seed_id = it.qid;               // keep the bank id so repeats are still avoided across sessions
      it.q = q;
      if (Array.isArray(x.kp) && x.kp.length >= 2) it.kp = x.kp.map(String).slice(0, 7);
      if (Array.isArray(x.fu) && x.fu.length) it.fu = x.fu.map(String).slice(0, 4);
      if (typeof x.ans === "string" && x.ans.length > 40) it.ans = x.ans.slice(0, 1200);
      it.fresh = true;
      done += 1;
    });
  }
  return done;
}
