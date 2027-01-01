// Question banks and the interview-plan builder.
import { ROUNDS, familyOf } from "./catalog.js";
import { makeRng } from "./util.js";

const BANK_FILES = ["embedded", "robotics", "adas", "bio", "datasci", "software", "coding", "hr_managerial"];
let banks = null;

export async function loadBanks() {
  if (banks) return banks;
  const out = {};
  await Promise.all(BANK_FILES.map(async (f) => {
    const r = await fetch(new URL(`../../data/banks/${f}.json`, import.meta.url));
    if (!r.ok) throw new Error(`Couldn't load the question bank (${f}).`);
    const d = await r.json();
    out[d.domain] = d.questions;
  }));
  banks = out;
  return banks;
}

const withDomain = (q, d) => ({ ...q, domain: d });

/** Requires loadBanks() first. */
export function allQuestions(domain = null) {
  const b = banks || {};
  if (domain == null) return Object.entries(b).flatMap(([d, qs]) => qs.map((q) => withDomain(q, d)));
  const out = (b[domain] || []).map((q) => withDomain(q, domain));
  if (domain !== "coding" && domain !== "common") out.push(...(b.coding || []).filter((q) => (q.domains || []).includes(domain)).map((q) => withDomain(q, "coding")));
  return out;
}

export function topics(domain) {
  const seen = [];
  for (const q of (banks || {})[domain] || []) if (!seen.includes(q.topic)) seen.push(q.topic);
  return seen;
}

/** qid -> how many of the recent sessions asked it (to avoid repeating questions). */
export function recentlyAsked(sessions, limit = 12) {
  const seen = {};
  for (const s of [...sessions].sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, limit))
    for (const it of s.plan || []) if (it.qid) seen[it.qid] = (seen[it.qid] || 0) + 1;
  return seen;
}

// ------------------------------------------------------------------ plan building

function item(kind, q = null, extra = {}) {
  const it = { kind, qid: null, topic: "", q: "", code: "", kp: [], fu: [], ans: "", d: 1, expects_code: false };
  if (q) {
    Object.assign(it, { qid: q.id, topic: q.topic || "", q: q.q, code: q.code || "", kp: q.kp || [], fu: q.fu || [], ans: q.ans || "", d: q.d || 1 });
    const t = q.type;
    if (["output", "code", "design", "debug"].includes(t)) it.kind = t;
    it.expects_code = t === "code";
  }
  return Object.assign(it, extra);
}

// Keyword hints from the job title to the topics that role actually gets asked about. The role field is free text,
// so we match on words rather than an exact title, and several hints can apply at once (e.g. "ML Ops Engineer").
const ROLE_TOPIC_HINTS = [
  [/\b(bioinformatics|bioinformatician)\b/, ["Python & R for biology", "Linux & pipelines", "NGS technology", "Sequence alignment", "Pipeline design", "Troubleshooting"]],
  [/\b(variant|clinical genom|genetic counsel|curation|curator)\b/, ["Variant calling & interpretation", "Clinical genomics & reporting", "Molecular biology & genetics", "Population genetics & GWAS"]],
  [/\b(ngs|sequencing|genomics)\b/, ["NGS technology", "Variant calling & interpretation", "Sequence alignment", "Molecular biology & genetics"]],
  [/\b(rna|transcriptom|single.?cell|scrna)\b/, ["RNA-seq & expression", "Single-cell & multi-omics", "Biostatistics", "Python & R for biology"]],
  [/\b(cheminformatic|computational chem|drug discovery|structural|molecular modell?ing|cadd)\b/, ["Structural bioinformatics & drug discovery", "Immunoinformatics & biologics", "ML on biological data"]],
  [/\b(biostatistic|statistician|clinical (data|trial)|sas\b)\b/, ["Biostatistics", "Clinical trials & real-world evidence", "Statistics & probability", "Databases & SQL"]],
  [/\b(microbiom|metagenom|pathogen|amr)\b/, ["Genome assembly & metagenomics", "Linux & pipelines", "Molecular biology & genetics"]],
  [/\b(pipeline|workflow|devops|infrastructur|platform)\b/, ["Linux & pipelines", "Pipeline design", "Big data tools", "Troubleshooting", "Testing & delivery"]],
  [/\b(data scien|decision scien)\b/, ["Statistics & probability", "Classical ML", "SQL & data wrangling", "Experimentation & A/B tests", "Product & business sense"]],
  [/\b(data analyst|business analyst|bi |analytics (analyst|consultant))\b/, ["SQL & data wrangling", "SQL", "Product & business sense", "Statistics & probability", "Data engineering for DS"]],
  [/\b(data engineer|etl|warehouse)\b/, ["Data engineering for DS", "Big data tools", "SQL", "Databases & SQL", "Pipeline design"]],
  [/\b(machine learning|ml engineer|mlops|ai engineer)\b/, ["Classical ML", "ML system design", "Deep learning & GenAI", "SQL & data wrangling", "Troubleshooting"]],
  [/\b(nlp|llm|generative|genai)\b/, ["Deep learning & GenAI", "ML system design", "Responsible AI", "Classical ML"]],
  [/\b(computer vision|cv engineer|perception)\b/, ["Deep learning & GenAI", "ML system design", "SQL & data wrangling"]],
  [/\b(product (analyst|manager)|growth|experimentation)\b/, ["Experimentation & A/B tests", "Product & business sense", "SQL & data wrangling", "Statistics & probability"]],
  [/\b(backend|back.?end|api|microservice|java developer|spring|node)\b/, ["Backend & APIs", "System design", "DBMS & SQL", "OOP & design", "Language internals"]],
  [/\b(frontend|front.?end|react|ui engineer)\b/, ["Language internals", "OOP & design", "Output prediction", "System design"]],
  [/\b(full.?stack|software (engineer|developer)|sde|programmer analyst|systems engineer)\b/, ["Data structures & algorithms", "OOP & design", "DBMS & SQL", "System design", "OS & concurrency"]],
  [/\b(sre|site reliability|cloud|infrastructure engineer)\b/, ["OS & concurrency", "Computer networks", "System design", "Testing & delivery", "Troubleshooting"]],
  [/\b(qa|test engineer|sdet|automation)\b/, ["Testing & delivery", "Testing & validation", "Output prediction", "Troubleshooting"]],
  [/\b(database|dba|sql developer)\b/, ["DBMS & SQL", "Databases & SQL", "SQL", "Data engineering for DS"]],
  [/\b(security|appsec)\b/, ["Testing & delivery", "Computer networks", "Backend & APIs"]],
  [/\b(firmware|embedded)\b/, ["Embedded C", "Interrupts & MCU", "RTOS", "Communication protocols", "Debugging"]],
  [/\b(autosar|automotive|vehicle)\b/, ["AUTOSAR & safety", "CAN & automotive networks", "Functional safety", "Vehicle networks"]],
  [/\b(adas|autonomous|self.?driving)\b/, ["ADAS fundamentals", "Sensor fusion", "Perception", "Functional safety"]],
  [/\b(robot|ros|manipulat|drone|uav)\b/, ["ROS 2", "SLAM & localisation", "Autonomy architecture", "State estimation", "C++ for robotics"]],
  [/\b(control|motion planning)\b/, ["Control", "Vehicle dynamics & control", "State estimation", "Planning"]],
  [/\b(research|scientist|phd)\b/, ["Project and domain judgement", "Biostatistics", "Statistics & probability", "ML on biological data"]],
];

/** Topics worth weighting up for this job title (free text, so keyword-matched). */
export function roleTopics(role) {
  const r = String(role || "").toLowerCase();
  if (!r) return [];
  const out = [];
  for (const [re, ts] of ROLE_TOPIC_HINTS) if (re.test(r)) for (const t of ts) if (!out.includes(t)) out.push(t);
  return out;
}

/** Junior titles should not get principal-level design questions, and vice versa. */
function roleDifficultyShift(role) {
  const r = String(role || "").toLowerCase();
  if (/\b(intern|trainee|fresher|graduate engineer trainee|get)\b/.test(r)) return -0.5;
  if (/\b(junior|associate|analyst i\b)\b/.test(r)) return -0.25;
  if (/\b(senior|sr\.?|lead|principal|staff|architect|manager|head)\b/.test(r)) return 0.4;
  return 0;
}

function targetDifficulty(level, difficulty) {
  const base = { 0: 1.0, 1: 1.5, 2: 2.0, 3: 2.5, 4: 2.8 }[level] ?? 2.0;
  return Math.max(1, Math.min(3, base + ({ easy: -0.7, standard: 0, hard: 0.7 }[difficulty] ?? 0)));
}

const COMPANY_TOPIC_BOOST = {
  tier1: ["AUTOSAR & safety", "CAN & automotive networks", "Functional safety", "Model-based development", "Testing & validation", "Digital electronics"],
  services: ["Embedded C", "Communication protocols", "RTOS", "Model-based development", "Output prediction", "AUTOSAR & safety"],
  oem: ["Testing & validation", "Indian context", "Vehicle networks", "Functional safety", "ADAS fundamentals"],
  twowheeler: ["ARAS (two-wheelers)", "Power & reliability", "Indian context", "Actuators", "Debugging", "Bootloaders & updates"],
  startup: ["System design", "Debugging", "Planning", "SLAM & localisation", "Autonomy architecture", "ROS 2"],
  gcc: ["Embedded C", "Interrupts & MCU", "State estimation", "Sensor fusion", "C++ for robotics", "OS concepts", "Puzzles & aptitude", "Computer architecture"],
  genomics: ["Molecular biology & genetics", "Variant calling & interpretation", "NGS technology", "Linux & pipelines", "Troubleshooting"],
  bioit: ["Python & R for biology", "Linux & pipelines", "RNA-seq & expression", "Databases & SQL", "Pipeline design", "Big data tools"],
  biopharma: ["Structural bioinformatics & drug discovery", "Biostatistics", "RNA-seq & expression", "ML on biological data", "Molecular biology & genetics"],
  healthanalytics: ["Biostatistics", "Statistics & probability", "SQL & data wrangling", "ML on biological data", "Experimentation & A/B tests", "Databases & SQL"],
  research: ["Molecular biology & genetics", "Biostatistics", "RNA-seq & expression", "Single-cell & multi-omics", "Genome assembly & metagenomics", "ML on biological data"],
  consumertech: ["Experimentation & A/B tests", "ML system design", "Product & business sense", "Data structures & algorithms", "System design", "Databases & SQL"],
  analytics: ["SQL & data wrangling", "Statistics & probability", "Product & business sense", "Classical ML", "Puzzles & aptitude"],
  bigtech: ["Data structures & algorithms", "System design", "ML system design", "Classical ML", "OS & concurrency", "Puzzles & aptitude"],
  itservices: ["OOP & design", "DBMS & SQL", "Java & language basics", "OS & concurrency", "Computer networks", "Output prediction", "Puzzles & aptitude"],
  techstartup: ["System design", "Troubleshooting", "ML system design", "Backend & APIs", "Product & business sense", "Pipeline design"],
};

function pick(pool, n, { level, difficulty, company, focus, avoid, kinds = null, rng, used, roleT = [], roleShift = 0 }) {
  const target = Math.max(1, Math.min(3, targetDifficulty(level, difficulty) + roleShift));
  const boost = COMPANY_TOPIC_BOOST[company] || [];
  const cands = [];
  for (const q of pool) {
    if (used.has(q.id)) continue;
    const [lo, hi] = q.lv || [0, 4];
    if (!(lo <= level && level <= hi)) continue;
    const qtype = q.type || "q";
    if (kinds && !kinds.includes(qtype)) continue;
    // puzzles only turn up where firms actually ask them (semiconductor / MNC R&D centres)
    if (q.topic === "Puzzles & aptitude" && !["gcc", "services", "bigtech", "itservices", "analytics"].includes(company)) continue;
    let score = 3.0 - Math.abs((q.d || 1) - target) * 1.4;
    if (boost.includes(q.topic)) score += 0.8;
    if (roleT.includes(q.topic)) score += 1.5; // the job title pulls its own topics up
    if (focus.length && (focus.includes(q.topic) || focus.includes(q.id))) score += 3.0;
    score -= 1.6 * (avoid[q.id] || 0);
    score += rng() * 1.6;
    cands.push([score, q]);
  }
  cands.sort((a, b) => b[0] - a[0]);
  const chosen = [];
  const topicsUsed = {};
  // first pass: one per topic for breadth, second pass: fill
  for (const pass of [0, 1]) {
    for (const [, q] of cands) {
      if (chosen.length >= n) break;
      if (chosen.includes(q)) continue;
      const t = q.topic || "";
      if (pass === 0 && (topicsUsed[t] || 0) >= 1) continue;
      chosen.push(q);
      topicsUsed[t] = (topicsUsed[t] || 0) + 1;
    }
  }
  for (const q of chosen) used.add(q.id);
  return chosen;
}

/** Offline resume questions built from the profile's projects (the AI replaces these with sharper ones). */
export function resumeItems(profile, n, rng, domain = "embedded") {
  const fam = familyOf(domain);
  const projects = (profile.projects || []).filter((p) => p.name);
  if (!projects.length) {
    return [item("resume", null, {
      topic: "Resume", q: "Pick the most technically challenging project on your resume and walk me through it: the problem, your exact role, the architecture and the hardest bug you solved.",
      kp: ["clear problem statement", "own contribution separated from the team's", "architecture / block diagram explained", "specific technical challenge and how it was debugged", "measurable result", "what you would improve"],
      fu: ["What exactly did you do yourself, versus the rest of the team?", "If you had to redo it, what would you change?"],
    })];
  }
  rng.shuffle(projects);
  const templates = [
    ["Walk me through your project '{name}'. What problem did it solve, what was the architecture, and what exactly did you do yourself?",
      ["problem and requirements", "architecture / data flow explained clearly", "own contribution", "key technical decisions with reasons", "results / numbers"],
      ["Why did you choose that approach over the alternatives?", { auto: "What numbers can you give me: rates, latencies, accuracy, current, memory?", bio: "How many samples, what depth or data size, and what result did you actually get?", data: "What was the metric, the baseline, and how much did you move it?", software: "What scale did it handle: users, requests per second, latency, data size?" }[fam]]],
    ["In '{name}', what was the toughest bug or failure you faced, and how did you find the root cause?",
      ["specific symptom described", "systematic debugging steps", "tools/measurements used", "root cause clearly stated", "fix and how it was verified", "lesson learned"],
      ["How did you prove the fix actually worked?", "How would you catch this kind of bug earlier next time?"]],
    ...({
      auto: [["If '{name}' had to go into production for real customers in India, what would you change or add?",
        ["reliability / robustness concerns", "testing and validation plan", "cost and manufacturability", "safety or failure handling", "environment (heat, dust, power quality)"],
        ["What is the first thing that would fail in the field?"]]],
      bio: [["If a lab wanted to run '{name}' on hundreds of new samples every month, or publish it, what would you change?",
        ["reproducibility (workflow manager, containers, versions)", "QC checks and thresholds", "statistics: replicates, batch effects, multiple testing", "compute and storage at scale", "validation on an independent dataset"],
        ["What's the weakest part of the analysis that a reviewer would attack first?"]]],
      data: [["If '{name}' had to run in production for millions of users, what would you change?",
        ["data pipeline and freshness", "offline versus online metrics, A/B test", "monitoring for drift", "latency and cost of serving", "failure handling and fallbacks"],
        ["How would you know the model has gone stale?"]]],
      software: [["If '{name}' suddenly had a hundred times more users, what would break first, and how would you fix it?",
        ["identify the bottleneck (database, single server, synchronous calls)", "caching, indexing, horizontal scaling", "queues for slow work", "monitoring and alerts", "testing and safe deploys"],
        ["How would you find the bottleneck before users complain?"]]],
    }[fam]),
  ];
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = projects[i % projects.length];
    const [tq, kp, fu] = templates[i % templates.length];
    out.push(item("resume", null, {
      topic: "Resume / projects", q: tq.replace("{name}", p.name), kp, fu, project: p.name,
      ans: "Structure: context, your role, architecture, a specific challenge with numbers, result and learning. Interviewers probe whether you really did the work, so be precise about your own contribution.",
    }));
  }
  return out;
}

const NEGOTIATION_KP = [
  "asks for or confirms the CTC breakup (fixed, variable, joining bonus, ESOPs) before reacting",
  "counters with a specific researched number and a reason (skills, market data, a real competing offer)",
  "negotiates calmly and politely; does not accept the first number blindly or issue ultimatums",
  "honest about offers in hand and current CTC (these are verified with payslips)",
  "knows the walk-away number and closes with clear next steps",
];

/** HR's compensation conversation: CTC, offers in hand, the offer itself, notice period and joining. */
function negotiationItems(common) {
  return [
    item("ctc", common["hr-ctc"], { q: "Please share your current CTC with the fixed and variable breakup, and your expected CTC." }),
    item("hr", common["hr-offers"]),
    item("offer", null, {
      topic: "Offer negotiation", q: "Make the offer according to the private offer policy and negotiate with the candidate.", kp: NEGOTIATION_KP,
      ans: "Thank them, ask for the breakup (fixed, variable, joining bonus, ESOPs, review cycle), then counter once with a specific number backed by skills, market range or a real competing offer. Trade rather than demand: an earlier joining date for a joining bonus, or a higher fixed for a lower variable. Never lie about current CTC or offers; they are verified. Ask for the revised offer in writing and give a decision date.",
    }),
    item("joining", common["hr-notice"], { q: "What is your notice period, and how soon can you join?", fu: [...(common["hr-notice"].fu || []), common["hr-counter"].q] }),
  ];
}

// minutes a real panel typically spends on each kind of item; scaled so the plan fits the round's duration
const ITEM_MIN = { warmup: 1.5, intro: 3, resume: 9, question: 4, output: 3, code: 13, design: 8, debug: 6, behavioural: 4, hr: 2.5, ctc: 3, offer: 5, joining: 2.5, candidate_qs: 3, close: 1 };

function budget(plan, minutes) {
  const raw = plan.map((it) => ITEM_MIN[it.kind] ?? 3);
  const k = minutes / Math.max(1, raw.reduce((a, b) => a + b, 0));
  plan.forEach((it, i) => { it.mins = Math.round(Math.max(0.5, raw[i] * k) * 10) / 10; });
}

export function buildPlan(cfg, profile, avoid = {}, seed = null) {
  const rng = makeRng(seed);
  const domain = cfg.domain || "embedded";
  const rnd = cfg.round || "tech1";
  const level = +cfg.level || 0;
  const difficulty = cfg.difficulty || "standard";
  const company = cfg.company || "tier1";
  const focus = cfg.focus_topics || [];
  const minutes = +cfg.minutes || ROUNDS[rnd]?.minutes || 40;
  const scale = Math.max(0.5, Math.min(2, minutes / (ROUNDS[rnd]?.minutes || 40)));
  const used = new Set();
  const all = allQuestions(domain);
  const isCode = (q) => q.domain === "coding" && (q.type === "code" || q.type === "output");
  const pool = all.filter((q) => !isCode(q)); // includes the shared puzzles
  const codingPool = all.filter(isCode);
  const common = Object.fromEntries(allQuestions("common").map((q) => [q.id, q]));
  const n = (base) => Math.max(1, Math.round(base * scale));
  const roleT = roleTopics(cfg.role);
  const roleShift = roleDifficultyShift(cfg.role);
  const kw = { level, difficulty, company, focus, avoid, rng, used, roleT, roleShift };
  const outputPool = () => [...pool, ...codingPool.filter((q) => q.type === "output")];
  const plan = [item("warmup", null, { topic: "Warm-up" })];

  if (rnd === "screening") {
    plan.push(item("intro", common["hr-intro"]));
    plan.push(...["hr-why-switch", "hr-ctc", "hr-notice"].map((i) => item("hr", common[i])));
    plan.push(...pick(pool, n(2), { ...kw, kinds: ["q"], difficulty: "easy" }).map((q) => item("question", q)));
  } else if (rnd === "tech1") {
    plan.push(item("intro", common["hr-intro"]));
    plan.push(...resumeItems(profile, n(2), rng, domain));
    const core = pick(pool, n(4), { ...kw, kinds: ["q"] });
    const outq = pick(outputPool(), 1, { ...kw, kinds: ["output"] });
    plan.push(...core.slice(0, 3).map((q) => item("question", q)), ...outq.map((q) => item("output", q)), ...core.slice(3).map((q) => item("question", q)));
  } else if (rnd === "tech2") {
    plan.push(item("intro", common["hr-intro"], { q: "Give me a quick introduction, and then we'll go deep into your projects." }));
    plan.push(...resumeItems(profile, n(3), rng, domain));
    plan.push(...pick(pool, n(3), { ...kw, kinds: ["q"], difficulty: difficulty !== "easy" ? "hard" : "standard" }).map((q) => item("question", q)));
    plan.push(...pick(pool, 1, { ...kw, kinds: ["design"] }).map((q) => item("design", q)));
    plan.push(...pick(pool, 1, { ...kw, kinds: ["debug"] }).map((q) => item("debug", q)));
  } else if (rnd === "coding") {
    plan.push(...pick(codingPool, n(2), { ...kw, kinds: ["code"] }).map((q) => item("code", q)));
    plan.push(...pick([...codingPool, ...pool], 1, { ...kw, kinds: ["output"] }).map((q) => item("output", q)));
  } else if (rnd === "managerial") {
    plan.push(item("intro", common["hr-intro"]));
    plan.push(item("hr", common["hr-why-switch"]));
    const mgr = Object.values(common).filter((q) => q.id.startsWith("mgr-"));
    plan.push(...pick(mgr, n(4), kw).map((q) => item("behavioural", q)));
    plan.push(...pick(pool, 1, { ...kw, kinds: ["design", "debug"] }).map((q) => item("design", q)));
  } else if (rnd === "hr") {
    plan.push(item("intro", common["hr-intro"], { q: "Please introduce yourself briefly." }));
    plan.push(...["hr-why-switch", "hr-why-us"].map((i) => item("hr", common[i])));
    const extra = rng.shuffle(["hr-relocation", "hr-strength-weak", "hr-5years", "mgr-why-hire", "hr-gap"]);
    plan.push(...extra.slice(0, Math.max(1, n(1))).map((i) => item("hr", common[i])));
    plan.push(...negotiationItems(common));
  } else if (rnd === "full") {
    // one sitting, like many top-firm drives: the technical lead first, then HR joins the same call
    plan.push(item("intro", common["hr-intro"]));
    plan.push(...resumeItems(profile, n(2), rng, domain));
    const core = pick(pool, n(3), { ...kw, kinds: ["q"] });
    const outq = pick(outputPool(), 1, { ...kw, kinds: ["output"] });
    plan.push(...core.slice(0, 2).map((q) => item("question", q)), ...outq.map((q) => item("output", q)), ...core.slice(2).map((q) => item("question", q)));
    plan.push(...pick(pool, 1, { ...kw, kinds: ["design", "debug"] }).map((q) => item(q.type, q)));
    const mgr = Object.values(common).filter((q) => q.id.startsWith("mgr-") && q.id !== "mgr-why-hire");
    plan.push(...pick(mgr, 1, kw).map((q) => item("behavioural", q)));
    const hr = [item("hr", common["hr-why-switch"]), ...negotiationItems(common)];
    hr.forEach((it) => { it.who = "hr"; });
    plan.push(...hr);
  } else {
    throw new Error(`unknown round ${rnd}`);
  }

  const hrLed = rnd === "hr" || rnd === "full";
  if (rnd !== "coding") plan.push(item("candidate_qs", common["hr-questions-for-us"], { who: hrLed ? "hr" : "lead" }));
  plan.push(item("close", null, { topic: "Closing", who: hrLed ? "hr" : "lead" }));
  plan.forEach((it, i) => { it.id = `p${i}`; it.who ||= "lead"; });
  if (level === 0) freshen(plan, rng);
  budget(plan, minutes);
  return plan;
}

/** Freshers have no job to switch from and no CTC: ask what campus and first-job interviews ask instead. */
function freshen(plan, rng) {
  for (const it of plan) {
    if (it.qid === "hr-why-switch") Object.assign(it, {
      q: "You're just finishing your studies. Why do you want to join industry now, rather than go for higher studies?",
      kp: ["clear reason for choosing industry", "what they want to learn or build in the first two years", "link to the role and the company", "honest about long-term plans (a PhD later is fine if stated)", "not just 'for the money'"],
      fu: ["Where do you see yourself in three years?", "If you got a PhD admit next year, would you leave?"],
    });
    if (it.kind === "ctc") Object.assign(it, {
      q: "Since you're a fresher, let's talk about salary. What are you expecting for this role?",
      kp: ["gives a specific, researched expectation (a range is fine)", "aware of the typical fresher range for this role and city", "doesn't inflate the internship stipend into a CTC", "flexible without underselling"],
    });
    if (it.qid === "hr-notice") Object.assign(it, { q: "When can you join? Are your final exams or project submission still pending?" });
  }
  const gap = plan.findIndex((it) => it.qid === "hr-gap");
  if (gap >= 0) plan.splice(gap, 1);
}
