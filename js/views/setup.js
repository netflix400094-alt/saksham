import { api } from "../api.js";
import { autoLead, companiesFor, designationFor, titleFor } from "../core/catalog.js";
import { go, prefs } from "../router.js";
import { DOMAIN_ICON, ROUND_ICON, avatar, companyPicker, h, icon, seg, toast, toggle } from "../ui.js";
import { findCompany, searchCompanies } from "../core/directory.js";
import { mic, speak, stopSpeaking, unlockAudio } from "../voice.js";

export function autoPersona(cfg) {
  return autoLead(cfg, cfg.round);
}

export async function render(ctx) {
  const [meta, settings] = await Promise.all([api.meta(true), api.settings()]);
  const last = prefs.get("lastConfig") || {};
  const q = ctx.query;
  const cfg = {
    domain: "embedded", round: "tech1", company: "tier1", level: 1, persona: "auto", difficulty: "standard",
    pressure: "realistic", custom_company: "", role: "", focus_topics: [], jd: "", ...last,
  };
  if (q.get("domain") && meta.domains[q.get("domain")]) cfg.domain = q.get("domain");
  if (q.get("round") && meta.rounds[q.get("round")]) cfg.round = q.get("round");
  if (q.get("focus")) cfg.focus_topics = q.get("focus").split("|");
  else if (!q.get("keepfocus")) cfg.focus_topics = [];
  // a role typed by hand stays; a stock role of another field is swapped for this field's first one
  const otherRole = (r) => Object.entries(meta.domains).some(([k, d]) => k !== cfg.domain && d.roles.includes(r)) && !meta.domains[cfg.domain].roles.includes(r);
  if (!String(cfg.role || "").trim() || otherRole(cfg.role)) cfg.role = meta.domains[cfg.domain].roles[0];
  const known = findCompany(cfg.custom_company, cfg.domain);
  if (known?.inDomain) cfg.company = known.type;
  else if (known) cfg.custom_company = ""; // e.g. Flipkart left over from a data-science setup, now on bioinformatics
  if (!companiesFor(cfg.domain).includes(cfg.company)) cfg.company = companiesFor(cfg.domain)[0];
  cfg.minutes = q.get("round") || !last.minutes ? meta.rounds[cfg.round].minutes : last.minutes;
  let mode = prefs.get("mode");
  let handsFree = prefs.get("handsFree");
  let camera = prefs.get("camera");

  const root = h("div", { class: "page" });
  const summary = h("div", { class: "summary" });
  const startbar = h("div", { class: "startbar" });
  const body = h("div", {});

  const opt = (on, onclick, kids, color, extra = "") =>
    h("button", { type: "button", class: `opt ${on ? "on" : ""} ${extra}`, style: color ? `--c:${color}` : "", onclick }, kids);
  const step = (n, title, sub, content) => h("section", { class: "step" },
    h("div", { class: "step-head" }, h("span", { class: "n" }, n), h("h3", {}, title), sub ? h("span", { class: "muted" }, sub) : null), content);

  let testing = false;
  function rerender() {
    const personaKey = cfg.persona === "auto" ? autoPersona(cfg) : cfg.persona;
    const persona = meta.personas[personaKey];
    const dom = meta.domains[cfg.domain];
    const topics = meta.topics[cfg.domain] || [];
    cfg.focus_topics = cfg.focus_topics.filter((t) => topics.includes(t) || !topics.length);
    const fam = meta.domains[cfg.domain].family;
    const hintFor = (k) => k?.note ? `Known for: ${k.note}` : k ? `${meta.companies[k.type]?.title || ""} · offices in ${k.cities}.` :
      cfg.custom_company ? "Not in our list: pick the kind of company below so the round matches it." : `Leave empty to use a fictional "${meta.companies[cfg.company].fictional}".`;
    const companyHint = h("span", { class: "hint" }, hintFor(findCompany(cfg.custom_company, cfg.domain)));
    const typeGrid = h("div", { class: "grid g3" });
    const paintTypes = () => typeGrid.replaceChildren(...companiesFor(cfg.domain).map((id) => [id, meta.companies[id]]).map(([id, c]) =>
      opt(cfg.company === id, () => { cfg.company = id; paintTypes(); renderSummary(); }, [
        h("b", {}, c.title), h("span", { class: "d" }, `Like ${c.like_by?.[fam] || c.like}`)])));
    paintTypes();

    body.replaceChildren(
      step(1, "Domain", "", h("div", { class: "grid g3" }, Object.entries(meta.domains).map(([id, d]) =>
        opt(cfg.domain === id, () => {
          cfg.domain = id; cfg.role = d.roles[0]; cfg.focus_topics = [];
          const k = findCompany(cfg.custom_company, id);
          if (k?.inDomain) cfg.company = k.type; else { if (k) cfg.custom_company = ""; if (!companiesFor(id).includes(cfg.company)) cfg.company = companiesFor(id)[0]; }
          rerender(); }, [
          h("div", { class: "row", style: `color:${d.color}` }, icon(DOMAIN_ICON[id]), h("b", { style: "color:var(--text)" }, d.title)),
          h("span", { class: "d" }, d.blurb)], d.color)))),

      step(2, "Round", "Indian loops usually go: screening → technical 1 → technical 2 → managerial → HR",
        h("div", { class: "grid g3" }, Object.entries(meta.rounds).map(([id, r]) =>
          opt(cfg.round === id, () => { cfg.round = id; cfg.minutes = r.minutes; rerender(); }, [
            h("div", { class: "row" }, icon(ROUND_ICON[id] || "layers"), h("b", {}, r.title)),
            h("span", { class: "d" }, r.blurb), h("span", { class: "t" }, `${r.minutes} min`)]))))
      ,
      step(3, "Company", "Pick the company you're targeting; its type shapes the questions, the interviewer's priorities and the salary band",
        h("div", {},
          h("div", { class: "field" },
            h("label", { for: "cc" }, "Company name"),
            companyPicker({ id: "cc", domain: cfg.domain, value: cfg.custom_company, search: searchCompanies,
              placeholder: `Search ${searchCompanies("", cfg.domain, 999).length}+ companies hiring for ${dom.short}, or type any name`,
              typeTitle: (t) => meta.companies[t]?.title || t,
              onPick: (name, entry) => {
                cfg.custom_company = name;
                const k = entry || findCompany(name, cfg.domain);
                if (k?.inDomain !== false && k && companiesFor(cfg.domain).includes(k.type) && k.type !== cfg.company) { cfg.company = k.type; paintTypes(); }
                companyHint.textContent = hintFor(k);
                renderSummary();
              } }),
            companyHint),
          h("div", { class: "muted small mt" }, "Kind of company"),
          typeGrid)),

      step(4, "Role and level", "", h("div", { class: "grid g2" },
        h("div", { class: "field" }, h("label", { for: "role" }, "Role"),
          h("input", { id: "role", class: "input", list: "role-dl", value: cfg.role, placeholder: "Pick or type the job title",
            oninput: (e) => { cfg.role = e.target.value; renderSummary(); },
            onfocus: (e) => { e.target.dataset.was = e.target.value; e.target.value = ""; },
            onblur: (e) => { if (!e.target.value.trim()) { e.target.value = e.target.dataset.was || dom.roles[0]; cfg.role = e.target.value; renderSummary(); } } }),
          h("datalist", { id: "role-dl" }, dom.roles.map((r) => h("option", { value: r }))),
          h("span", { class: "hint" }, `${dom.roles.length} common ${dom.short} titles, or type the exact one from the job post.`)),
        h("div", { class: "field" }, h("label", {}, "Experience level"),
          seg(meta.levels.map((l) => [l.id, l.title]), cfg.level, (v) => { cfg.level = v; renderSummary(); }),
          h("span", { class: "hint" }, `${meta.levels[cfg.level].years} · ${designationFor(cfg.level, cfg.domain)}`)))),

      step(5, "Interviewer", "", h("div", { class: "grid g3" },
        opt(cfg.persona === "auto", () => { cfg.persona = "auto"; rerender(); }, h("div", { class: "row", style: "align-items:flex-start;gap:12px" },
          h("div", { class: "avatar", style: "background:var(--surface-3);color:var(--primary)" }, icon("sparkles")),
          h("div", {}, h("b", {}, "Auto"), h("div", { class: "d" }, `Best fit for this round: ${meta.personas[autoPersona(cfg)].name}`))), null, "persona"),
        Object.entries(meta.personas).map(([id, p]) => opt(cfg.persona === id, () => { cfg.persona = id; rerender(); },
          h("div", { class: "row", style: "align-items:flex-start;gap:12px" }, avatar(p),
            h("div", { class: "grow" }, h("b", {}, p.name), h("div", { class: "d" }, `${titleFor(p, cfg.domain)} · ${p.years} yrs`),
              h("div", { class: "tags" }, p.tags.map((t) => h("span", {}, t))))), null, "persona")))),

      step(6, "Format", "", h("div", { class: "grid g3" },
        h("div", { class: "field" }, h("label", {}, "Difficulty"),
          seg([["easy", "Easy"], ["standard", "Standard"], ["hard", "Hard"]], cfg.difficulty, (v) => { cfg.difficulty = v; renderSummary(); })),
        h("div", { class: "field" }, h("label", {}, "Interviewer pressure"),
          seg([["friendly", "Friendly"], ["realistic", "Realistic"], ["tough", "Stress"]], cfg.pressure, (v) => { cfg.pressure = v; renderSummary(); })),
        h("div", { class: "field" }, h("label", {}, `Duration · ${cfg.minutes} min`),
          h("input", { type: "range", min: 10, max: 60, step: 5, value: cfg.minutes, oninput: (e) => { cfg.minutes = +e.target.value; e.target.previousSibling.textContent = `Duration · ${cfg.minutes} min`; renderSummary(); } })))),

      step(7, "Focus (optional)", "Pick topics you want to be grilled on, or paste a job description", h("div", {},
        h("div", { class: "row row-wrap", style: "gap:8px" }, topics.map((t) => h("span", {
          class: `chip ${cfg.focus_topics.includes(t) ? "on" : ""}`, role: "checkbox", tabindex: "0",
          onclick: (e) => {
            cfg.focus_topics = cfg.focus_topics.includes(t) ? cfg.focus_topics.filter((x) => x !== t) : [...cfg.focus_topics, t];
            e.currentTarget.classList.toggle("on");
            renderSummary();
          },
        }, t))),
        h("details", { class: "details mt", open: !!cfg.jd }, h("summary", {}, "Paste a job description"),
          h("textarea", { class: "textarea mt", rows: 5, placeholder: "Paste the JD: the interviewer will tailor questions to it (AI mode).", oninput: (e) => { cfg.jd = e.target.value; } }, cfg.jd)))),

      step(8, "How you'll answer", "", h("div", { class: "card" },
        h("div", { class: "row row-wrap", style: "gap:18px;align-items:flex-start" },
          h("div", { class: "field" }, h("label", {}, "Answer mode"),
            seg([["voice", "Speak"], ["type", "Type"]], mode, (v) => { mode = v; prefs.set("mode", v); rerender(); })),
          mode === "voice" ? h("div", { class: "field" }, h("label", {}, "Turn-taking"),
            seg([[true, "Hands-free"], [false, "Push to talk"]], handsFree, (v) => { handsFree = v; prefs.set("handsFree", v); }),
            h("span", { class: "hint" }, handsFree ? `Auto-submits after ${(settings.silence_ms / 1000).toFixed(1)}s of silence` : "Press the mic or Space to start and stop")) : null,
          h("div", { class: "field" }, h("label", {}, "Camera self-view"), toggle(camera, (v) => { camera = v; prefs.set("camera", v); }, camera ? "On" : "Off"))),
        h("div", { class: "divider" }),
        h("div", { class: "row row-wrap", style: "gap:12px" },
          h("button", { class: "btn", type: "button", onclick: async (e) => {
            const btn = e.currentTarget;
            if (testing) { stopSpeaking(); return; }
            testing = true; btn.disabled = true; unlockAudio();
            const text = `Hello, I'm ${persona.name.replace("Dr. ", "")}. Am I audible? Shall we start?`;
            await speak(text, { gender: persona.gender, persona: personaKey, voiceName: persona.gender === "female" ? settings.voice_female : settings.voice_male, rate: settings.speech_rate });
            testing = false; btn.disabled = false;
          } }, icon("volume"), "Hear the interviewer"),
          mode === "voice" ? h("button", { class: "btn", type: "button", onclick: micTest }, icon("mic"), "Test microphone") : null,
          h("div", { class: "grow meter", style: "min-width:160px;max-width:260px", id: "mic-meter" }, h("i")),
          h("span", { class: "muted small", id: "mic-msg" }, "")))),
    );
    renderSummary();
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
    } catch (e) {
      msg.textContent = "Microphone blocked or missing. You can still type answers.";
      toast(e.message, "err");
    }
  }
  ctx.onLeave(() => { cancelAnimationFrame(meterRaf); stopSpeaking(); });

  function renderSummary() {
    const personaKey = cfg.persona === "auto" ? autoPersona(cfg) : cfg.persona;
    const p = meta.personas[personaKey];
    const c = meta.companies[cfg.company];
    summary.replaceChildren(h("div", { class: "card" },
      h("div", { class: "row" }, avatar(p, "md"), h("div", {}, h("b", {}, p.name), h("div", { class: "muted small" }, titleFor(p, cfg.domain)))),
      h("p", { class: "muted small mt" }, p.style.split(". ").slice(0, 2).join(". ") + "."),
      h("dl", {},
        h("dt", {}, "Domain"), h("dd", {}, meta.domains[cfg.domain].title),
        h("dt", {}, "Round"), h("dd", {}, meta.rounds[cfg.round].title),
        h("dt", {}, "Company"), h("dd", {}, cfg.custom_company || c.fictional),
        h("dt", {}, "Role"), h("dd", {}, cfg.role),
        h("dt", {}, "Level"), h("dd", {}, `${meta.levels[cfg.level].title} (${meta.levels[cfg.level].years})`),
        h("dt", {}, "Duration"), h("dd", {}, `${cfg.minutes} min · ${cfg.difficulty} · ${cfg.pressure}`),
        cfg.focus_topics.length ? [h("dt", {}, "Focus"), h("dd", {}, cfg.focus_topics.join(", "))] : null,
        h("dt", {}, "Engine"), h("dd", {}, meta.provider === "offline" ? "Offline interviewer" : meta.provider_labels[meta.provider])),
      h("button", { class: "btn btn-primary btn-lg", style: "width:100%", id: "start-btn", onclick: startInterview }, icon("play"), "Start interview"),
      h("p", { class: "tiny muted mt", style: "text-align:center" }, "Headphones on · quiet room · treat it like the real one")));
    startbar.replaceChildren(avatar(p, "sm"),
      h("div", { class: "txt" }, h("b", {}, `${meta.domains[cfg.domain].short} · ${meta.rounds[cfg.round].title}`), ` · ${cfg.minutes} min · ${p.name} · ${cfg.custom_company || c.fictional}`),
      h("button", { class: "btn btn-primary", onclick: startInterview }, icon("play"), "Start interview"));
  }

  async function startInterview(e) {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.replaceChildren(h("span", { class: "spinner" }), "Connecting to the interviewer…");
    const body = { ...cfg };
    prefs.set("lastConfig", { ...cfg, jd: "" });
    try {
      const { session, reply } = await api.createSession(body);
      sessionStorage.setItem(`fresh:${session.id}`, "1");
      void reply;
      go(`/room/${session.id}`);
    } catch (err) {
      toast(err.message, "err");
      btn.disabled = false;
      renderSummary();
    }
  }

  rerender();
  root.append(
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "New interview"), h("h1", {}, "Set up your interview"),
      h("p", {}, "Pick the round you're preparing for. Everything else has sensible defaults."))),
    h("div", { class: "setup" }, body, summary), startbar);
  return root;
}
