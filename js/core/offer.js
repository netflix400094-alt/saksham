// HR offer negotiation: the hidden salary band and policy HR negotiates within, number parsing, the negotiation
// summary and the offer letter. Figures are rough 2026 Indian market CTC bands (lakhs per annum) for embedded /
// robotics / ADAS engineers, bioinformatics and life-sciences roles, data scientists and software engineers: practice
// numbers, not salary advice. Typical switch hikes reported by candidates:
// 20-35% for a like-for-like move, asks of 30-50% in a tight market.
import { LEVELS, designationFor } from "./catalog.js";
import { g } from "./util.js";

// CTC bands in LPA by company archetype and level (Fresher, Junior, Mid, Senior, Lead)
const BANDS = {
  services: [[3.6, 6.5], [5.5, 9.5], [8.5, 15], [14, 24], [22, 34]],
  tier1: [[4.5, 8], [7, 12.5], [11, 20], [18, 30], [28, 42]],
  oem: [[4.5, 8], [7, 12], [10, 19], [17, 28], [26, 40]],
  twowheeler: [[6, 10], [9, 15], [14, 25], [22, 38], [32, 52]],
  startup: [[6, 12], [10, 18], [16, 30], [26, 45], [40, 70]],
  gcc: [[9, 16], [13, 24], [20, 38], [32, 58], [48, 85]],
  genomics: [[3.5, 6], [5, 9], [8, 15], [14, 24], [22, 35]],
  bioit: [[4, 7.5], [6.5, 12], [11, 20], [18, 30], [28, 42]],
  biopharma: [[4.5, 8], [7, 12], [11, 20], [18, 32], [28, 45]],
  healthanalytics: [[6, 11], [9, 16], [15, 26], [24, 40], [36, 58]],
  research: [[3, 4.6], [3.6, 5.6], [5, 8], [7, 11], [10, 15]],
  consumertech: [[12, 24], [18, 34], [30, 55], [48, 80], [70, 120]],
  analytics: [[5, 9], [8, 14], [12, 22], [20, 35], [30, 50]],
  bigtech: [[16, 32], [24, 42], [38, 68], [58, 98], [85, 150]],
  itservices: [[3.5, 6.5], [5, 9], [8, 14], [13, 22], [20, 32]],
  techstartup: [[8, 16], [12, 24], [20, 40], [35, 60], [50, 85]],
};
const VARIABLE = { services: 6, tier1: 10, oem: 8, twowheeler: 10, startup: 0, gcc: 12, genomics: 8, bioit: 8, biopharma: 10, healthanalytics: 12, research: 0, consumertech: 10, analytics: 10, bigtech: 15, itservices: 6, techstartup: 0 };
const JOINING_BONUS = { services: 0.5, tier1: 1.0, oem: 0.5, twowheeler: 1.0, startup: 1.5, gcc: 2.0, genomics: 0.5, bioit: 0.5, biopharma: 1.0, healthanalytics: 1.5, research: 0, consumertech: 3.0, analytics: 1.0, bigtech: 5.0, itservices: 0.3, techstartup: 1.5 };
const BUYOUT = {
  services: "No notice buyout. Ask them to negotiate early release; 90 days is acceptable if they can't.",
  tier1: "The company can reimburse up to 50% of a notice buyout, paid as a joining bonus, only if they join within 45 days.",
  oem: "No buyout. 60-90 days is acceptable; push gently for earlier.",
  twowheeler: "The company wants them within 45 days and can reimburse a buyout up to 1 lakh as a joining bonus.",
  startup: "The team needs them fast: joining in 30 days or less is worth up to 1.5 lakhs joining bonus.",
  gcc: "Can reimburse a notice buyout up to 2 lakhs as a joining bonus; prefers joining within 60 days.",
  genomics: "No buyout. The lab needs them within 30-45 days; 60 is the most it can wait.",
  bioit: "No buyout; 60 days is acceptable, earlier is preferred for a client project starting soon.",
  biopharma: "No buyout. 60-90 days is acceptable; relocation support of up to 50,000 rupees.",
  healthanalytics: "Can reimburse a notice buyout up to 1.5 lakhs as a joining bonus; prefers joining within 60 days.",
  research: "A fixed stipend as per DBT/DST norms: there is no room to negotiate the amount. The post needs joining within 30 days; HRA follows the institute's rules.",
  consumertech: "Can reimburse a notice buyout up to 3 lakhs as a joining bonus if they join within 45 days.",
  analytics: "No buyout. Prefers joining within 30-45 days; 60 days only for a strong candidate.",
  bigtech: "Can pay a notice buyout through the sign-on bonus; prefers joining within 60 days.",
  itservices: "No buyout. 60-90 days is fine; freshers join as per the batch date.",
  techstartup: "The team needs them fast: joining in 30 days or less is worth up to 1.5 lakhs joining bonus.",
};

export const half = (x) => Math.round(x * 2) / 2;

export function policy(level, company, perf = null) {
  const [lo, hi] = (BANDS[company] || BANDS.tier1)[Math.max(0, Math.min(4, level))];
  perf = perf == null ? 65 : perf;
  let first, stretch, note;
  if (perf >= 78) [first, stretch, note] = [0.30, 0.45, "strong panel feedback: you have room to stretch"];
  else if (perf >= 64) [first, stretch, note] = [0.25, 0.35, "good panel feedback"];
  else [first, stretch, note] = [0.20, 0.27, "average panel feedback: keep the offer conservative"];
  return {
    band: [lo, hi], first_hike: first, max_hike: stretch, variable_pct: VARIABLE[company] ?? 8,
    joining_bonus_max: JOINING_BONUS[company] ?? 1.0, buyout: BUYOUT[company] || "", perf: Math.round(perf),
    perf_note: note, esops: company === "startup" || company === "techstartup",
  };
}

export function firstOffer(p, current, expected = null) {
  const [lo, hi] = p.band;
  let o;
  if (!current || current <= 0) o = lo + 0.5 * (hi - lo);
  else if (current >= hi * 0.88) o = Math.min(hi, current * 1.08); // already near the top of the band: a small hike at most
  else o = Math.min(hi * 0.92, current * (1 + p.first_hike));
  // HR never offers more than you asked for: a modest ask gets a number a little under it (the band floor still holds)
  if (expected && expected > 0 && expected < o) o = Math.max(expected * 0.95, current ? current * 1.05 : 0);
  return half(Math.max(lo, o));
}

export function maxOffer(p, current) {
  const [lo, hi] = p.band;
  const top = !current || current <= 0 ? half(lo + 0.8 * (hi - lo)) : half(Math.max(lo, Math.min(hi, current * (1 + p.max_hike))));
  // HR always keeps a little room above the first number (otherwise there is nothing to negotiate)
  return Math.min(hi, Math.max(top, half(firstOffer(p, current) + Math.max(1.0, 0.1 * (hi - lo)))));
}

export function policyText(p) {
  const [lo, hi] = p.band;
  const bonus = `${g(p.joining_bonus_max)} lakh${p.joining_bonus_max > 1 ? "s" : ""}`;
  return [
    `- Approved CTC band for this position: ${g(lo)} to ${g(hi)} lakhs per annum. Never go above ${g(hi)}.`,
    `- Panel feedback so far: ${p.perf}/100 (${p.perf_note}).`,
    `- First offer: about ${Math.round(p.first_hike * 100)}% hike on their current CTC, but never more than their expected CTC (if their ask is within budget, offer a little under it) (if current CTC is unknown or very low, start near ${g(half(lo + 0.5 * (hi - lo)))}). Round to 0.5 lakh. Mention that it includes ${p.variable_pct}% variable pay${p.esops ? " plus ESOPs" : ""}.`,
    `- You may stretch in steps of 0.5-1 lakh up to about ${Math.round(p.max_hike * 100)}% hike (never above the band), only when the candidate justifies it (competing offer with numbers, rare skills, strong rounds). Use 'let me check with the hiring manager' once before the last step.`,
    `- Joining bonus up to ${bonus}: only to offset a notice buyout or close a gap; never volunteer it first. It is recoverable if they leave within 12 months.`,
    `- Notice period: ${p.buyout}`,
    "- If the expectation is far above the band, say clearly what the budget allows and ask if they are still open. If they refuse everything, end politely ('I'll discuss internally and get back to you').",
    "- Ask for the CTC breakup (fixed and variable), offers in hand (with numbers), and say documents (last 3 payslips, offer letters) will be verified.",
  ].join("\n");
}

// ------------------------------------------------------------------ parsing spoken numbers

const UNIT_AFTER = /^\s*(%|percent|days?|months?|weeks?|years?|yrs?|lakhs?|lacs?|lpa|l\b|k\b|crore|thousand)/;

/** Money figures in LPA from spoken text: '12.5 lakhs', '18 LPA', '1,20,000 per month' etc. */
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50 };

export function amounts(text) {
  // "five lakh", "five and a half lakhs", "twelve point five lakhs" -> digits
  const t = String(text || "").toLowerCase().replace(/,/g, "")
    .replace(new RegExp(`\\b(${Object.keys(NUM_WORDS).join("|")})(?:[ -](one|two|three|four|five|six|seven|eight|nine))?( and a half| point five| point two five| point seven five)?(?= (?:lakhs?|lacs?|lpa)\\b)`, "g"),
      (m, w, u, frac) => String(NUM_WORDS[w] + (u ? NUM_WORDS[u] : 0) + ({ " and a half": 0.5, " point five": 0.5, " point two five": 0.25, " point seven five": 0.75 }[frac] || 0)));
  const out = [];
  for (const m of t.matchAll(/(\d{5,8})\s*(per month|a month|monthly|pm)?/g)) {
    const v = parseFloat(m[1]);
    out.push(m[2] ? +(v * 12 / 1e5).toFixed(2) : +(v / 1e5).toFixed(2));
  }
  for (const m of t.matchAll(/(\d{1,3}(?:\.\d{1,2})?)\s*(lakhs?|lacs?|lpa|l\b|ctc|k\b|thousand|crore)?/g)) {
    const v = parseFloat(m[1]);
    const unit = (m[2] || "").toLowerCase();
    if (/^(lakh|lac|lpa|l)/.test(unit) || (unit === "ctc" && v < 200)) out.push(v);
    else if (unit === "crore") out.push(v * 100);
  }
  return out.filter((v) => v >= 1.5 && v <= 300);
}

/** Numbers said without a unit ("Can you do 13.5?"): in a salary conversation these are lakhs. */
export function bareAmounts(text) {
  const t = String(text || "").toLowerCase().replace(/,/g, "");
  const out = [];
  for (const m of t.matchAll(/\d{1,3}(?:\.\d{1,2})?/g)) {
    const before = t[m.index - 1] || "";
    const after = t.slice(m.index + m[0].length);
    if (/[\d.]/.test(before) || /^\d|^\.\d/.test(after) || UNIT_AFTER.test(after)) continue;
    const v = parseFloat(m[0]);
    if (v >= 2 && v <= 200) out.push(v);
  }
  return out;
}

export function allDays(text) {
  const out = [];
  for (const m of String(text || "").toLowerCase().matchAll(/(\d{1,3})\s*(days?|months?|weeks?)/g)) {
    const n = parseInt(m[1], 10);
    out.push(m[2].startsWith("month") ? n * 30 : m[2].startsWith("week") ? n * 7 : n);
  }
  return out;
}

export const lakh = (x) => `${g(x)} lakh${x === 1 ? "" : "s"}`;

/** 12.5 -> '₹12,50,000' (Indian digit grouping). */
export function inr(lakhs) {
  let s = String(Math.round(lakhs * 1e5));
  if (s.length > 3) {
    let head = s.slice(0, -3);
    const tail = s.slice(-3);
    const parts = [];
    while (head.length > 2) { parts.unshift(head.slice(-2)); head = head.slice(0, -2); }
    if (head) parts.unshift(head);
    s = parts.join(",") + "," + tail;
  }
  return "₹" + s;
}

// ------------------------------------------------------------------ after the call: summary and letter

/** How the negotiation went, with what HR was actually allowed to go up to (revealed after the call). */
export function summary(s) {
  const d = s.deal || {};
  if (!Object.keys(d).length) return null;
  const p = s.offer_policy || policy(s.config.level, s.config.company);
  const cur = d.current_ctc;
  const offers = d.offers || (d.offered_ctc ? [d.offered_ctc] : []);
  const final = d.offered_ctc;
  const top = maxOffer(p, cur);
  const out = {
    current: cur ?? null, expected: d.expected_ctc ?? null, offers, final: final ?? null, status: d.status || "open",
    notice_days: d.notice_days ?? null, joining_days: d.joining_days ?? null, joining_bonus: d.joining_bonus ?? null,
    band: p.band, hr_max: top, variable_pct: p.variable_pct, joining_bonus_max: p.joining_bonus_max,
  };
  if (final && cur) out.hike_pct = Math.round((final / cur - 1) * 100);
  if (final && offers.length) {
    out.gained = +(final - offers[0]).toFixed(2);
    out.left_on_table = +Math.max(0, top - final).toFixed(2);
  }
  return out;
}

const fmtDate = (d) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

/** The offer letter the company would email after a cleared final round with an agreed number. */
export function letter(s, rep) {
  const d = s.deal || {};
  const ctc = d.offered_ctc;
  if (!ctc || !["accepted", "offered", "thinking"].includes(d.status)) return null;
  if (!["Strong Hire", "Hire", "Lean Hire"].includes(rep.verdict) || s.ended_early) return null;
  const cfg = s.config;
  const p = s.offer_policy || policy(cfg.level, cfg.company);
  const r2 = (x) => +x.toFixed(2);
  const vari = r2(ctc * p.variable_pct / 100);
  const fixed = r2(ctc - vari);
  const basic = r2(fixed * 0.40), hra = r2(basic * 0.50), pf = r2(basic * 0.12), grat = r2(basic * 0.0481);
  const special = r2(fixed - basic - hra - pf - grat);
  const today = new Date();
  const days = d.joining_days || Math.min(d.notice_days || 60, 90);
  const join = new Date(today.getTime() + days * 86400000);
  const prof = s.candidate.profile || {};
  const hr = (s.panel || {}).hr || s.persona;
  const abbr = s.company_name.split(/\s+/).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  const ref = `${abbr}/TA/${today.getFullYear()}/${(parseInt(s.id.slice(-4), 16) % 9000) + 1000}`;
  const rows = [["Basic salary", basic], ["House rent allowance", hra], ["Special allowance", special], ["Employer PF contribution", pf], ["Gratuity", grat]];
  return {
    ref, date: fmtDate(today), company: s.company_name, candidate: s.candidate.name, designation: designationFor(cfg.level, cfg.domain),
    role: cfg.role, location: prof.location || "Bengaluru",
    rows: rows.map(([label, v]) => ({ label, annual: inr(v), monthly: inr(v / 12) })),
    fixed: inr(fixed), fixed_monthly: inr(fixed / 12), variable: vari ? inr(vari) : null, variable_pct: p.variable_pct,
    ctc: inr(ctc), ctc_lakhs: ctc, in_hand_monthly: inr(inHand(basic, hra, special) / 12),
    joining_bonus: d.joining_bonus ? inr(d.joining_bonus) : null, esops: !!p.esops, joining_date: fmtDate(join),
    valid_till: fmtDate(new Date(today.getTime() + 7 * 86400000)), probation_months: 6,
    notice_after: ["services", "tier1"].includes(cfg.company) ? 90 : 60,
    hr_name: hr.name, hr_title: hr.key === "sneha" ? "Talent Acquisition" : hr.title, accepted: d.status === "accepted",
  };
}

/** Yearly take-home (lakhs) from the fixed salary under India's new tax regime: minus employee PF, professional
 *  tax and income tax with cess (standard deduction and the section 87A rebate up to 12 lakhs included). */
export function inHand(basic, hra, special) {
  const gross = basic + hra + special;
  const taxable = Math.max(0, gross - 0.75);
  const slabs = [[4, 0], [8, 0.05], [12, 0.10], [16, 0.15], [20, 0.20], [24, 0.25], [1e6, 0.30]];
  let tax = 0, prev = 0;
  for (const [top, rate] of slabs) { if (taxable > prev) tax += (Math.min(taxable, top) - prev) * rate; prev = top; }
  if (taxable <= 12) tax = 0;
  tax *= 1.04;
  return gross - basic * 0.12 - 0.025 - tax;
}
