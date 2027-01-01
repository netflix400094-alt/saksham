// "Real interview": upload the resume, name the company and role, and sit a full loop (or one long sitting)
// the way a top firm runs it: technical rounds, a decision after each, then HR and the CTC negotiation.
import { api } from "../api.js";
import { companiesFor, designationFor } from "../core/catalog.js";
import { leadFor } from "../core/loops.js";
import { go, prefs } from "../router.js";
import { DOMAIN_ICON, avatar, companyPicker, fmtDate, h, icon, seg, toast, toggle } from "../ui.js";
import { findCompany, searchCompanies } from "../core/directory.js";
import { mic, speak, stopSpeaking, unlockAudio } from "../voice.js";
import { autoPersona } from "./setup.js";

const ARCHETYPE_HINTS = [
  // life sciences first: "Strand", "Syngene" and co. would otherwise match nothing or the wrong family
  ["genomics", /medgenome|strand life|strand genomics|mapmygenome|4basecare|redcliffe|neuberg|lilac insights|igenetic|haystack|genotypic|sandor|xcode life|positive bioscience|dnaxperts|illumina|thermo fisher|agilent|pacbio|oxford nanopore/],
  ["bioit", /elucidata|excelra|aganitha|innoplexus|ganit|persistent.*life|tcs.*life|cognizant.*life|molecular connections|jubilant.*bio|ingenuity|bugworks|pierian|crystalclear|tata elxsi.*health/],
  ["biopharma", /biocon|syngene|dr\.? reddy|sun pharma|cipla|lupin|zydus|glenmark|aurobindo|novartis|gsk|glaxo|astrazeneca|pfizer|sanofi|roche|eli lilly|lilly|merck|\bmsd\b|bayer|abbott|bharat biotech|serum institute|intas|piramal|aragen|jubilant/],
  ["healthanalytics", /iqvia|quintiles|\bzs\b|zs associates|optum|philips|siemens healthineers|ge health|cerner|oracle health|indegene|axtria|evalueserve|parexel|icon plc|syneos/],
  ["research", /iisc|ncbs|instem|ccmb|\bibab\b|thsti|cdfd|iiser|\bnii\b|icgeb|actrec|tifr|csir|icmr|nibmg|igib|aiims|\biit\b|\bjnu\b|university|institute of/],
  ["bigtech", /google|microsoft|amazon|\baws\b|meta\b|facebook|apple|walmart|american express|amex|jp ?morgan|goldman|morgan stanley|uber|linkedin|adobe|salesforce|oracle|intuit|atlassian|nvidia.*(data|ai|software)|visa|mastercard|paypal|de shaw|tower research/],
  ["consumertech", /flipkart|swiggy|zomato|meesho|phonepe|paytm|razorpay|cred\b|myntra|nykaa|ola cabs|rapido|dream11|makemytrip|oyo|zerodha|sharechat|inmobi|freshworks|zoho|udaan|licious|urban company|bigbasket|blinkit|lenskart|policybazaar/],
  ["analytics", /mu ?sigma|fractal|tiger analytics|latentview|tredence|sigmoid|affine|course5|absolutdata|quantiphi|gramener|mathco|themathcompany/],
  ["itservices", /\btcs\b|tata consultancy|infosys|wipro|cognizant|accenture|hcl|capgemini|tech mahindra|\bltimindtree\b|mindtree|mphasis|hexaware|deloitte|\bibm\b|\bdxc\b|\bntt\b|virtusa|coforge|birlasoft|zensar/],
  ["techstartup", /groww|zepto|postman|browserstack|sarvam|krutrim|\bsprinklr\b|chargebee|hasura|setu|jupiter|fi money|slice|startup|\blabs\b/],
  ["gcc", /mercedes|qualcomm|nxp|texas|\bti\b|renesas|nvidia|intel|\bamd\b|infineon|stmicro|\bst\b|microchip|analog devices|samsung|google|microsoft|amazon|apple|volvo|\bgm\b|general motors|ford|stellantis|john deere|caterpillar|cummins|siemens|honeywell|bosch global|mbrdi|garrett|eaton|arm\b|synopsys|cadence/],
  ["tier1", /bosch|continental|\bzf\b|aptiv|valeo|visteon|denso|magna|harman|\blear\b|hella|forvia|mobis|marelli|autoliv|minda|sona|varroc|lucas|knorr|mahle|schaeffler/],
  ["services", /kpit|elxsi|ltts|l&t|larsen|capgemini|hcl|quest|cyient|tata tech|wipro|infosys|\btcs\b|accenture|altran|akka|expleo|alten|sasken|mistral|tech mahindra|mindtree|ust\b|happiest|ignitarium|einfochips|bitsilica/],
  ["twowheeler", /ather|\bola\b|tvs|bajaj|royal enfield|hero|ultraviolette|river|simple energy|revolt|okinawa|euler|kinetic/],
  ["oem", /tata motors|mahindra|maruti|suzuki|hyundai|\bkia\b|toyota|honda|ashok leyland|eicher|force motors|skoda|mg motor|renault|nissan|isuzu|daimler india|bharatbenz/],
  ["startup", /ati motors|addverb|cynlr|minus zero|swaayatt|greyorange|sastra|niqo|flo mobility|unbox|botsync|genrobotics|ideaforge|skylark|asteria|garuda|tsaw|svaya|planys|startup|labs\b/],
];

/** The company type for a company name, among those that fit the domain (any type when no domain is given). */
export function guessArchetype(name, domain = null) {
  const n = (name || "").toLowerCase();
  if (!n.trim()) return null;
  const fits = domain ? companiesFor(domain) : null;
  const known = domain ? findCompany(name, domain) : null; // the directory of real employers comes first
  if (known?.inDomain && fits.includes(known.type)) return known.type;
  for (const [k, re] of ARCHETYPE_HINTS) if (re.test(n) && (!fits || fits.includes(k))) return k;
  return null;
}

const DOMAIN_WORDS = {
  bio: [["bioinformatic", 5], ["big data biology", 6], ["computational biolog", 5], ["genom", 3], ["ngs", 3], ["rna-seq", 3], ["rnaseq", 3], ["variant calling", 3], ["gatk", 2], ["bioconductor", 2], ["deseq", 2], ["single-cell", 2], ["scrna", 2], ["proteom", 2], ["transcriptom", 2], ["molecular biology", 2], ["biotech", 2], ["docking", 1], ["phylogen", 1], ["blast", 1], ["ibab", 3], ["clinical genomics", 3], ["genome analyst", 4]],
  datasci: [["data scien", 5], ["machine learning", 3], ["ml engineer", 4], ["deep learning", 2], ["data analyst", 4], ["pandas", 1], ["scikit", 1], ["xgboost", 1], ["tensorflow", 1], ["pytorch", 1], ["nlp", 1], ["llm", 1], ["genai", 2], ["tableau", 1], ["power bi", 1], ["statistics", 1], ["a/b test", 1], ["analytics", 1]],
  software: [["software engineer", 4], ["sde", 4], ["backend", 3], ["full stack", 3], ["full-stack", 3], ["frontend", 2], ["java developer", 4], ["spring boot", 2], ["react", 1], ["node.js", 1], ["microservice", 2], ["rest api", 1], ["dsa", 1], ["leetcode", 1], ["django", 1], ["system design", 1]],
  adas: [["adas", 4], ["aras", 4], ["perception", 1], ["sensor fusion", 1], ["radar", 1], ["lidar", 1], ["aeb", 1], ["acc", 1], ["lane", 1], ["autonomous driving", 1], ["iso 26262", 1], ["mil", 1], ["hil", 1], ["simulink", 1]],
  robotics: [["robot", 3], ["ros", 1], ["slam", 1], ["amr", 1], ["motion planning", 1], ["manipulator", 1], ["kinematics", 1], ["navigation", 1], ["moveit", 1], ["gazebo", 1]],
  embedded: [["embedded", 3], ["firmware", 3], ["microcontroller", 1], ["rtos", 1], ["autosar", 1], ["can", 1], ["stm32", 1], ["bootloader", 1], ["driver", 1], ["bsp", 1], ["uart", 1], ["spi", 1], ["i2c", 1]],
};

export function guessDomain(text) {
  const t = (text || "").toLowerCase();
  const score = {};
  // short words ("can", "ros", "acc", "sde") count only as whole words, or "cancer" and "across" would vote for embedded
  const has = (w) => (w.length <= 4 ? new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^a-z0-9]|$)`).test(t) : t.includes(w));
  for (const [d, words] of Object.entries(DOMAIN_WORDS)) score[d] = words.reduce((a, [w, pts]) => a + (has(w) ? pts : 0), 0);
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : null;
}

const loopLead = (cfg) => leadFor(cfg, "tech1");
const leadKey = (cfg) => (cfg.format === "loop" ? loopLead(cfg) : autoPersona({ ...cfg, round: "full" }));
const levelFromYears = (y) => (y == null || y === "" ? null : +y < 1 ? 0 : +y < 3 ? 1 : +y < 6 ? 2 : +y < 10 ? 3 : 4);

export async function render(ctx) {
  const [meta, settings, loops] = await Promise.all([api.meta(true), api.settings(), api.loops().catch(() => [])]);
  let profile = await api.profile();
  const saved = prefs.get("realConfig") || {};
  if (saved.format === "oa") saved.format = "loop";
  const cfg = {
    format: "loop", company: "tier1", custom_company: "", role: "", domain: "embedded", level: 1, minutes: 60,
    pressure: "realistic", jd: "", ...saved,
  };
  let manual = { company: !!saved.companyManual, domain: !!saved.domainManual, level: !!saved.levelManual };
  let mode = prefs.get("mode");
  let handsFree = prefs.get("handsFree");
  let camera = prefs.get("camera");
  let uploading = false;

  function autoFill() {
    const skills = `${profile.skills || ""} ${(profile.experience || []).map((e) => `${e.role} ${[].concat(e.highlights || []).join(" ")}`).join(" ")} ${(profile.projects || []).map((p) => `${p.name} ${p.summary}`).join(" ")}`;
    if (!cfg.role) cfg.role = (profile.target_roles || [])[0] || "";
    if (!manual.domain) cfg.domain = guessDomain(cfg.role) || guessDomain(`${profile.current_role || ""} ${skills}`) || cfg.domain;
    if (!cfg.role || !cfg.role.trim()) cfg.role = meta.domains[cfg.domain].roles[0];
    if (!manual.level) { const l = levelFromYears(profile.experience_years); if (l != null) cfg.level = l; }
    if (!manual.company) cfg.company = guessArchetype(cfg.custom_company, cfg.domain) || cfg.company;
    if (!companiesFor(cfg.domain).includes(cfg.company)) cfg.company = companiesFor(cfg.domain)[0];
  }
  autoFill();
  const persist = () => prefs.set("realConfig", { ...cfg, jd: "", companyManual: manual.company, domainManual: manual.domain, levelManual: manual.level });

  const body = h("div", {});
  const summary = h("div", { class: "summary" });
  const fileIn = h("input", { type: "file", accept: ".pdf,.docx,.txt,.md", style: "display:none", onchange: (e) => e.target.files[0] && upload(e.target.files[0]) });

  const step = (n, title, sub, content) => h("section", { class: "step" },
    h("div", { class: "step-head" }, h("span", { class: "n" }, n), h("h3", {}, title), sub ? h("span", { class: "muted" }, sub) : null), content);
  const opt = (on, onclick, kids, extra = "") => h("button", { type: "button", class: `opt ${on ? "on" : ""} ${extra}`, onclick }, kids);

  async function upload(file) {
    if (uploading) return;
    if (file.size > 6 * 1024 * 1024) { toast("That file is over 6 MB. Export a smaller PDF.", "err"); return; }
    uploading = true; paint();
    try {
      const out = await api.uploadResume(file);
      profile = out.profile;
      manual = { ...manual, domain: false, level: false };
      cfg.role = cfg.role && saved.role ? cfg.role : "";
      autoFill(); persist();
      toast(out.note || (out.extracted ? "Resume read. The panel will question you on it." : "Resume saved."), out.note ? "warn" : "ok");
    } catch (e) { toast(e.message, "err"); }
    uploading = false; paint();
  }

  function resumeSection() {
    const has = profile.resume_text && profile.resume_text.length > 80;
    if (uploading) {
      return h("div", { class: "dropzone" }, h("span", { class: "spinner" }),
        h("p", { class: "mt" }, h("b", {}, "Reading your resume…")), h("p", { class: "muted small" }, "Picking out your projects, roles and the claims a panel would test."));
    }
    if (!has) {
      const dz = h("div", {
        class: "dropzone", role: "button", tabindex: "0", onclick: () => fileIn.click(),
        onkeydown: (e) => e.key === "Enter" && fileIn.click(),
        ondragover: (e) => { e.preventDefault(); dz.classList.add("drag"); },
        ondragleave: () => dz.classList.remove("drag"),
        ondrop: (e) => { e.preventDefault(); dz.classList.remove("drag"); const f = e.dataTransfer.files[0]; if (f) upload(f); },
      }, icon("download"), h("p", { class: "mt" }, h("b", {}, "Drop your resume here"), " or click to choose"),
        h("p", { class: "muted small" }, "PDF, DOCX or TXT · read on this device and sent only to your AI provider"),
        meta.provider === "offline" ? h("p", { class: "small mt", style: "color:var(--yellow)" }, "No AI key set: the text is saved, but projects are only picked out with an AI key (Settings).") : null);
      return dz;
    }
    const exp = profile.experience || [];
    const probes = profile.probe_points || [];
    const skills = (profile.skills || "").split(/[,;]\s*/).filter(Boolean).slice(0, 14);
    return h("div", { class: "card" },
      h("div", { class: "resume-card" },
        h("div", { class: "doc" }, ((profile.resume_file || "TXT").split(".").pop() || "TXT").toUpperCase().slice(0, 4)),
        h("div", {}, h("b", {}, profile.name || profile.resume_file || "Your resume"),
          h("div", { class: "muted small" }, [profile.experience_years != null && profile.experience_years !== "" ? `${profile.experience_years} yrs` : null,
            profile.current_role, profile.current_company ? `at ${profile.current_company}` : null, profile.location].filter(Boolean).join(" · ") || "Resume text saved"),
          profile.resume_uploaded ? h("div", { class: "tiny faint" }, `${profile.resume_file || ""} · uploaded ${fmtDate(profile.resume_uploaded)}`) : null),
        h("button", { class: "btn btn-sm", onclick: () => fileIn.click() }, icon("refresh"), "Replace")),
      skills.length ? h("div", { class: "row row-wrap mt", style: "gap:6px" }, skills.map((x) => h("span", { class: "badge" }, x))) : null,
      exp.length ? h("div", { class: "mt small" }, exp.slice(0, 4).map((e) => h("div", { style: "padding:3px 0" },
        h("b", {}, e.role || ""), e.company ? ` · ${e.company}` : "", h("span", { class: "faint" }, e.from || e.to ? `  ${e.from || ""}–${e.to || "now"}` : "")))) : null,
      (profile.projects || []).length ? h("p", { class: "small mt", style: "color:var(--text-2)" }, h("b", {}, "Projects the panel will pick from: "), profile.projects.map((p) => p.name).join(" · ")) : null,
      probes.length ? h("details", { class: "details mt", open: true }, h("summary", {}, `What the panel will dig into (${probes.length})`),
        h("div", { class: "mt" }, probes.slice(0, 6).map((p) => h("div", { class: "probe" }, icon("target"), h("span", {}, p))))) : null,
      h("p", { class: "tiny muted mt" }, "Edit any of this on the ", h("a", { href: "/profile", "data-link": true }, "Profile"), " page."));
  }

  function paint() {
    const archetypeGuess = guessArchetype(cfg.custom_company, cfg.domain);
    const known = findCompany(cfg.custom_company, cfg.domain);
    const rcHint = h("span", { class: "hint" }, known?.note ? `Known for: ${known.note}` : known ? `Offices in ${known.cities}.` : "The panel introduces itself as this company. Leave empty for a fictional one.");
    const allRoles = [...new Set([...(profile.target_roles || []), ...Object.values(meta.domains).flatMap((d) => d.roles)])];
    body.replaceChildren(...[
      step(1, "Your resume", "The panel reads it before the call and builds the interview around it", resumeSection()),
      step(2, "The job", "", h("div", { class: "stack" },
        h("div", { class: "grid g2" },
          h("div", { class: "field" }, h("label", { for: "rc" }, "Company"),
            companyPicker({ id: "rc", domain: cfg.domain, value: cfg.custom_company,
              placeholder: `Search companies hiring for ${meta.domains[cfg.domain].short}, or type any name`,
              search: (q) => searchCompanies(q, cfg.domain), typeTitle: (t) => meta.companies[t]?.title || t,
              onPick: (name, entry) => {
                cfg.custom_company = name;
                const g = entry?.type || guessArchetype(cfg.custom_company, cfg.domain);
                if (g && companiesFor(cfg.domain).includes(g) && (entry || !manual.company)) { cfg.company = g; if (entry) manual.company = false; paintCompany(); }
                const k = entry || findCompany(name, cfg.domain);
                rcHint.textContent = k?.note ? `Known for: ${k.note}` : k ? `Offices in ${k.cities}.` : "The panel introduces itself as this company. Leave empty for a fictional one.";
                renderSummary(); persist();
              } }),
            rcHint),
          h("div", { class: "field" }, h("label", { for: "rr" }, "Role you're interviewing for"),
            h("input", { id: "rr", class: "input", list: "roles-dl", value: cfg.role, oninput: (e) => {
              cfg.role = e.target.value;
              const d = guessDomain(cfg.role);
              if (d && !manual.domain && d !== cfg.domain) { cfg.domain = d; paintDomain(); }
              renderSummary(); persist();
            } }),
            h("datalist", { id: "roles-dl" }, allRoles.map((r) => h("option", { value: r }))))),
        h("div", { class: "field" }, h("label", {}, "Kind of company", archetypeGuess && !manual.company ? h("span", { class: "faint" }, "  · picked from the name") : null), companyWrap),
        h("div", { class: "grid g2" },
          h("div", { class: "field" }, h("label", {}, "Domain"), domainWrap),
          h("div", { class: "field" }, h("label", {}, "Level"),
            seg(meta.levels.map((l) => [l.id, l.title]), cfg.level, (v) => { cfg.level = v; manual.level = true; persist(); renderSummary(); paintLevelHint(); }),
            levelHint)),
        h("details", { class: "details", open: !!cfg.jd }, h("summary", {}, "Paste the job description (recommended)"),
          h("textarea", { class: "textarea mt", rows: 5, placeholder: "The panel tailors its questions to the JD, like a real hiring manager would.", oninput: (e) => { cfg.jd = e.target.value; } }, cfg.jd)))),
      step(3, "Format", "", h("div", { class: "grid g2" },
        opt(cfg.format === "loop", () => { cfg.format = "loop"; persist(); paint(); }, [
          h("div", { class: "row" }, icon("layers"), h("b", {}, "Full interview loop")),
          h("span", { class: "big" }, "4 rounds · about 2 h 20 min"),
          h("span", { class: "d" }, "Technical 1 → Technical 2 → Managerial → HR & offer. Each round is its own call with a different interviewer, and the panel decides after every round whether you go through. Take a break between rounds, even on another day."),
          ], "format-opt"),
        opt(cfg.format === "single", () => { cfg.format = "single"; persist(); paint(); }, [
          h("div", { class: "row" }, icon("clock"), h("b", {}, "Single sitting")),
          h("span", { class: "big" }, `One call · ${cfg.minutes} min`),
          h("span", { class: "d" }, "Resume grilling, fundamentals and a coding question with the technical lead; then HR joins the same call for motivation, CTC and the offer."),
          cfg.format === "single" ? h("div", { class: "mt", onclick: (e) => e.stopPropagation() }, seg([[45, "45 min"], [60, "60 min"], [75, "75 min"]], cfg.minutes, (v) => { cfg.minutes = v; persist(); paint(); })) : null], "format-opt"))),
      step(4, "Conditions", "", h("div", { class: "card" },
        h("div", { class: "row row-wrap", style: "gap:18px;align-items:flex-start" },
          h("div", { class: "field" }, h("label", {}, "Panel"),
            seg([["realistic", "Realistic"], ["tough", "Tough"]], cfg.pressure === "tough" ? "tough" : "realistic", (v) => { cfg.pressure = v; persist(); renderSummary(); }),
            h("span", { class: "hint" }, cfg.pressure === "tough" ? "Interrupts, cross-questions and pushes on every claim" : "Polite but strict, like most top-firm panels")),
          h("div", { class: "field" }, h("label", {}, "Answer by"),
            seg([["voice", "Speaking"], ["type", "Typing"]], mode, (v) => { mode = v; prefs.set("mode", v); paint(); })),
          mode === "voice" ? h("div", { class: "field" }, h("label", {}, "Turn-taking"),
            seg([[true, "Hands-free"], [false, "Push to talk"]], handsFree, (v) => { handsFree = v; prefs.set("handsFree", v); })) : null,
          h("div", { class: "field" }, h("label", {}, "Camera"), toggle(camera, (v) => { camera = v; prefs.set("camera", v); }, "Video on"))),
        h("div", { class: "divider" }),
        h("div", { class: "row row-wrap", style: "gap:12px" },
          h("button", { class: "btn", type: "button", onclick: hearVoice }, icon("volume"), "Hear the interviewer"),
          mode === "voice" ? h("button", { class: "btn", type: "button", onclick: micTest }, icon("mic"), "Test microphone") : null,
          h("div", { class: "grow meter", style: "min-width:160px;max-width:260px", id: "mic-meter" }, h("i")),
          h("span", { class: "muted small", id: "mic-msg" }, "")))),
    ].filter(Boolean));
    renderSummary();
  }

  const companyWrap = h("div", {});
  function paintCompany() {
    if (!companiesFor(cfg.domain).includes(cfg.company)) cfg.company = companiesFor(cfg.domain)[0];
    companyWrap.replaceChildren(seg(companiesFor(cfg.domain).map((id) => [id, meta.companies[id].title]), cfg.company, (v) => { cfg.company = v; manual.company = true; persist(); renderSummary(); }),
      h("span", { class: "hint" }, `Like ${meta.companies[cfg.company].like_by?.[meta.domains[cfg.domain].family] || meta.companies[cfg.company].like}. Sets the question style and the salary band HR works with.`));
  }
  const domainWrap = h("div", {});
  function paintDomain() {
    domainWrap.replaceChildren(seg(Object.entries(meta.domains).map(([id, d]) => [id, h("span", { class: "row", style: "gap:6px" }, icon(DOMAIN_ICON[id]), d.short)]), cfg.domain,
      (v) => {
        cfg.domain = v; manual.domain = true;
        if (!meta.domains[v].roles.includes(cfg.role) && !(profile.target_roles || []).includes(cfg.role)) cfg.role = meta.domains[v].roles[0];
        if (!companiesFor(v).includes(cfg.company)) { cfg.company = guessArchetype(cfg.custom_company, v) || companiesFor(v)[0]; }
        persist(); paintCompany(); paintLevelHint(); renderSummary();
      }));
  }
  const levelHint = h("span", { class: "hint" });
  const paintLevelHint = () => { levelHint.textContent = `${meta.levels[cfg.level].years} · ${designationFor(cfg.level, cfg.domain)}${!manual.level && profile.experience_years ? " · from your resume" : ""}`; };
  paintCompany(); paintDomain(); paintLevelHint();

  async function hearVoice(e) {
    const btn = e.currentTarget;
    btn.disabled = true;
    unlockAudio();
    const pk = leadKey(cfg);
    const P = meta.personas[pk];
    const co = cfg.custom_company || meta.companies[cfg.company].fictional;
    const text = `Hello, am I audible? I'm ${P.name.replace("Dr. ", "")} from ${co}. Shall we get started?`;
    await speak(text, { gender: P.gender, voiceName: P.gender === "female" ? settings.voice_female : settings.voice_male, rate: settings.speech_rate, persona: pk });
    btn.disabled = false;
  }

  let meterRaf = 0;
  async function micTest() {
    const msg = document.getElementById("mic-msg");
    try {
      await mic.open();
      msg.textContent = "Speak: the bar should move.";
      const bar = document.querySelector("#mic-meter i");
      cancelAnimationFrame(meterRaf);
      const loop = () => { if (bar) bar.style.width = `${Math.round(mic.level() * 100)}%`; meterRaf = requestAnimationFrame(loop); };
      loop();
    } catch (err) { msg.textContent = "Microphone blocked or missing. You can still type answers."; toast(err.message, "err"); }
  }
  ctx.onLeave(() => { cancelAnimationFrame(meterRaf); stopSpeaking(); mic.close(); });

  function renderSummary() {
    const co = cfg.custom_company || meta.companies[cfg.company].fictional;
    const lead = meta.personas[leadKey(cfg)];
    const hr = meta.personas.sneha;
    const rounds = cfg.format === "loop"
      ? [["Technical round 1", "45 min", "Self-intro, resume walk-through, fundamentals, a code question"], ["Technical round 2", "50 min", "Project deep-dive, scenarios, design and debugging"],
        ["Managerial round", "25 min", "Ownership, conflicts, why you're switching"], ["HR round", "20 min", "Motivation, CTC breakup, the offer, notice period"]]
      : [["Technical", `${Math.round(cfg.minutes * 0.72)} min`, `With ${lead.name.split(" ")[0]}: resume, fundamentals, code, design`], ["HR joins", `${Math.round(cfg.minutes * 0.28)} min`, `${hr.name.split(" ")[0]}: why the switch, CTC, offer, joining`]];
    const hasResume = (profile.resume_text || "").length > 80;
    summary.replaceChildren(h("div", { class: "card" },
      h("div", { class: "eyebrow" }, cfg.format === "loop" ? "Your interview loop" : "Your interview"),
      h("h3", { style: "margin-top:6px" }, co), h("p", { class: "muted small" }, `${cfg.role || meta.domains[cfg.domain].roles[0]} · ${designationFor(cfg.level, cfg.domain)}`),
      h("div", { class: "timeline mt" }, rounds.map(([t, m, d], i) => h("div", { class: "tl-step" }, h("div", { class: "dotn" }, i + 1),
        h("div", {}, h("b", { class: "small" }, t), h("div", { class: "tiny muted" }, d)), h("span", { class: "tiny faint" }, m)))),
      h("div", { class: "row mt", style: "gap:4px" }, avatar(lead, "sm"), avatar(hr, "sm"), h("span", { class: "tiny muted", style: "margin-left:8px" }, cfg.format === "loop" ? `${lead.name}, then a new interviewer each round · ${hr.name} from HR` : `${lead.name} leads · ${hr.name} from HR joins`)),
      !hasResume ? h("div", { class: "notice mt", style: "padding:10px 12px" }, icon("info"), h("span", { class: "small" }, "Upload your resume first: without it the panel can't question you on your own work.")) : null,
      meta.provider === "offline" ? h("div", { class: "notice mt", style: "padding:10px 12px" }, icon("alert"), h("span", { class: "small" },
        "No AI key: you'll get the scripted offline panel. Add a free Groq key in Settings for the real thing.")) : null,
      h("button", { class: "btn btn-primary btn-lg mt", style: "width:100%", id: "start-real", onclick: start },
        icon("video"), cfg.format === "loop" ? "Start round 1" : "Start the interview"),
      h("p", { class: "tiny muted mt", style: "text-align:center" }, "Formal shirt, headphones, quiet room, phone on charge. It starts like the real one.")));
  }

  async function start(e) {
    const btn = e.currentTarget;
    if (!(cfg.role || "").trim()) { toast("Enter the role you're interviewing for."); return; }
    btn.disabled = true;
    btn.replaceChildren(h("span", { class: "spinner" }), "Scheduling your interview…");
    persist();
    const common = { domain: cfg.domain, company: cfg.company, custom_company: cfg.custom_company.trim(), role: cfg.role.trim(), level: cfg.level, jd: cfg.jd, pressure: cfg.pressure, difficulty: "standard" };
    try {
      if (cfg.format !== "single") cfg.format = "loop"; // an old saved choice ("online test") no longer exists
      const out = cfg.format === "loop" ? await api.createLoop(common)
        : await api.createSession({ ...common, round: "full", minutes: cfg.minutes, persona: "auto", focus_topics: [], mode: "real" });
      sessionStorage.setItem(`fresh:${out.session.id}`, "1");
      go(`/room/${out.session.id}`);
    } catch (err) { toast(err.message, "err"); btn.disabled = false; renderSummary(); }
  }

  const inProgress = loops.find((l) => ["active", "next", "rejected"].includes(l.status));
  paint();
  return h("div", { class: "page" }, fileIn,
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "Real interview"), h("h1", {}, "Interview like it's the real one"),
      h("p", {}, "Upload your resume, name the company and role. The panel reads your resume, grills you round by round on a clock, and if you clear it, HR negotiates your CTC and sends an offer letter."))),
    inProgress ? h("a", { class: "notice teal", href: `/loop/${inProgress.id}`, "data-link": true, style: "margin-bottom:22px" }, icon("layers"),
      h("span", { class: "grow" }, h("b", {}, `Your loop at ${inProgress.company_name || inProgress.config.custom_company || meta.companies[inProgress.config.company]?.fictional} is in progress. `),
        `Round ${inProgress.current + 1} of ${inProgress.steps.length}: ${inProgress.steps[inProgress.current].title}.`), icon("arrowRight")) : null,
    h("div", { class: "setup" }, body, summary));
}
