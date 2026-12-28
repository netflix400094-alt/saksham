import { api } from "../api.js";
import { radar, ring, scoreColor } from "../charts.js";
import { go, prefs } from "../router.js";
import { avatar, confirmBox, download, fmtDate, h, icon, scoreClass, toast, verdictClass } from "../ui.js";
import { negotiationCard, offerLetter } from "../offer.js";
import { speak, stopSpeaking, unlockAudio } from "../voice.js";

export async function render(ctx) {
  const sid = ctx.params[0];
  let s = await api.session(sid);
  const meta = await api.meta();
  if (s.status === "active") { setTimeout(() => go(`/room/${sid}`, { replace: true, force: true }), 0); return h("div"); }
  if (!s.report) {
    const wrap = h("div", { class: "page writing" }, h("div", {}, h("div", { class: "pen" }, icon("pen")),
      h("h2", {}, "Writing your feedback"), h("p", { class: "muted mt" }, "The panel is reviewing every answer…"),
      h("div", { class: "row mt", style: "justify-content:center" }, h("span", { class: "spinner" }))));
    api.end(sid).then(() => go(`/report/${sid}`, { replace: true, force: true })).catch((e) => toast(e.message, "err"));
    return wrap;
  }
  ctx.onLeave(() => stopSpeaking());
  const r = s.report;
  const m = r.meta || {};
  const P = s.persona;
  const panel = s.panel || { lead: P };
  const nameOf = (t) => (panel[t.who || "lead"] || P).name;
  const dom = meta.domains[s.config.domain];
  const rnd = meta.rounds[s.config.round];
  const comps = (r.competencies || []).filter((c) => c.name);
  const qs = r.questions || [];
  const met = r.metrics || {};

  const bar = (name, score, comment) => h("div", { class: "bar-row" },
    h("div", { class: "name" }, name), h("div", { class: "val", style: `color:${scoreColor(score, 10)}` }, (+score).toFixed(1)),
    h("div", { class: "track" }, h("i", { style: `width:${score * 10}%;background:${scoreColor(score, 10)}` })),
    comment ? h("div", { class: "cm" }, comment) : null);

  const tile = (v, k) => h("div", { class: "metric" }, h("div", { class: "v" }, v ?? "–"), h("div", { class: "k" }, k));
  const NEXT = { screening: "tech1", tech1: "tech2", coding: "tech2", tech2: "managerial", managerial: "hr" };
  const passed = ["Strong Hire", "Hire", "Lean Hire"].includes(r.verdict) && !m.ended_early;
  const nextRound = NEXT[s.config.round];
  async function continueLoop(e) {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.replaceChildren(h("span", { class: "spinner" }), "Setting up the next round…");
    try {
      const { session } = await api.createSession({ ...s.config, round: nextRound, persona: "auto", focus_topics: [],
        minutes: meta.rounds[nextRound].minutes, prev_id: sid });
      sessionStorage.setItem(`fresh:${session.id}`, "1");
      go(`/room/${session.id}`);
    } catch (err) { toast(err.message, "err"); btn.disabled = false; }
  }
  const loopCard = s.config.loop_id
    ? h("div", { class: "notice teal mt no-print", style: "padding:16px 18px" }, icon("layers"),
      h("span", { class: "grow" }, h("b", {}, `Round ${(s.config.loop_step || 0) + 1} of 4 in your interview loop. `),
        "The panel's decision and the next step are on the loop page."),
      h("a", { class: "btn btn-primary", href: `/loop/${s.config.loop_id}`, "data-link": true }, icon("arrowRight"), "Back to the loop"))
    : r.offer_letter ? null
    : s.config.round === "hr" && passed
    ? h("div", { class: "notice teal mt" }, icon("sparkles"), h("span", { class: "grow" }, h("b", {}, "That's the full loop cleared. "),
      "In a real process this is where the offer letter and the joining-date discussion come in."))
    : nextRound && passed
      ? h("div", { class: "notice teal mt", style: "padding:16px 18px" }, icon("sparkles"),
        h("span", { class: "grow" }, h("b", {}, `Shortlisted for ${meta.rounds[nextRound].title}. `),
          `${s.company_name} would schedule this next. The new panel reads this round's feedback form and may probe your weak areas.`),
        h("button", { class: "btn btn-primary no-print", onclick: continueLoop }, icon("arrowRight"), `Start ${meta.rounds[nextRound].title}`))
      : nextRound && !m.ended_early
        ? h("div", { class: "notice mt" }, icon("info"), h("span", { class: "grow" },
          "In a real loop this is where you'd get the polite \"we'll get back to you\" email. Fix the gaps below and try this round again."))
        : null;
  const weakTopics = [...new Set(qs.filter((q) => q.score < 6 && q.topic && !["Resume / projects", "Resume"].includes(q.topic)).map((q) => q.topic))];

  function transcriptMd() {
    const lines = [`# ${rnd.title} — ${s.company_name}`, `${dom.title} · ${s.config.role} · ${fmtDate(s.created)}`, "",
      `**Score:** ${r.overall}/100 · **Verdict:** ${r.verdict}`, "", `> ${r.panel_note}`, "", "## Transcript", ""];
    for (const t of s.transcript) {
      if (t.action === "silence") continue;
      lines.push(`**${t.role === "interviewer" ? nameOf(t) : "Me"}:** ${t.text}`);
      if (t.code) lines.push("```c", t.code, "```");
      lines.push("");
    }
    lines.push("## Model answers", "");
    for (const q of qs) lines.push(`### ${q.question}`, "", `Score ${q.score}/10. ${q.ideal_answer}`, "");
    return lines.join("\n");
  }

  const qBlock = (q, i) => h("details", { class: "qa" },
    h("summary", {},
      h("div", { class: `score-pill ${scoreClass(q.score, 10)}` }, q.score),
      h("div", {}, h("div", { class: "qt" }, q.question),
        h("div", { class: "qm" }, `${q.label}${q.topic ? ` · ${q.topic}` : ""}${q.verdict ? ` · ${q.verdict}` : ""}${q.hints ? ` · ${q.hints} hint${q.hints > 1 ? "s" : ""}` : ""}`)),
      icon("chevronRight")),
    h("div", { class: "body" },
      q.code ? h("div", { class: "codebox" }, h("pre", {}, q.code)) : null,
      h("div", {}, h("h4", {}, "What you said"), h("p", { class: "muted" }, q.your_answer_summary)),
      (q.missed || []).length ? h("div", {}, h("h4", {}, "What was missing"), h("ul", { class: "list", style: "--c:var(--red)" }, q.missed.map((x) => h("li", {}, x)))) : null,
      h("div", {}, h("h4", { class: "row between" }, "A strong answer",
        h("button", { class: "btn btn-sm btn-ghost", onclick: () => { unlockAudio(); speak(q.ideal_answer, { gender: P.gender, persona: P.key }); } }, icon("volume"), "Listen")),
        h("div", { class: "ideal" }, q.ideal_answer)),
      q.tip ? h("div", { class: "notice", style: "padding:10px 14px" }, icon("bulb"), h("span", {}, q.tip)) : null));

  const page = h("div", { class: "page" },
    h("div", { class: "row between no-print", style: "margin-bottom:18px" },
      h("a", { class: "btn btn-ghost", href: "/history", "data-link": true }, icon("arrowLeft"), "All interviews"),
      h("div", { class: "row" },
        h("button", { class: "btn", onclick: () => download(`interview-${sid}.md`, transcriptMd(), "text/markdown") }, icon("download"), "Transcript"),
        h("button", { class: "btn", onclick: () => window.print() }, icon("printer"), "Print"),
        r.mode !== "ai" && meta.provider !== "offline" ? h("button", { class: "btn", onclick: async (e) => {
          e.currentTarget.disabled = true; toast("Regenerating with the AI panel…");
          await api.end(sid, true); go(`/report/${sid}`, { replace: true, force: true });
        } }, icon("refresh"), "AI review") : null)),

    h("div", { class: "card", style: "padding:26px" },
      h("div", { class: "report-head" },
        h("div", { class: "ring-wrap" }, ring(r.overall || 0), h("div", { class: "num" }, h("div", {}, h("b", {}, r.overall ?? 0), h("span", {}, "out of 100")))),
        h("div", {},
          h("div", { class: "row row-wrap", style: "gap:10px" },
            h("span", { class: `verdict ${verdictClass(r.verdict)}` }, r.verdict),
            r.next_round && s.config.round !== "full" && !s.loop_id ? h("span", { class: "badge" }, `Next round: ${r.next_round}`) : null,
            m.ended_early ? h("span", { class: "badge amber" }, "Ended early") : null,
            r.mode === "ai" ? h("span", { class: "badge teal" }, "AI panel review") : h("span", { class: "badge" }, "Offline review")),
          h("h1", { style: "margin-top:12px;font-size:24px" }, r.headline || ""),
          h("p", { class: "muted mt", style: "margin-top:8px" }, `${dom.title} · ${rnd.title} · ${s.config.role} · ${s.company_name} · ${fmtDate(s.created)} · ${m.duration_min ?? "?"} min`)))),

    loopCard,
    r.offer_letter ? h("div", { class: "section-title" }, h("h2", {}, "Your offer letter"), h("span", { class: "muted small" }, "What lands in your inbox two days later")) : null,
    offerLetter(r.offer_letter),
    r.offer_on_hold ? h("div", { class: "notice mt", style: "padding:16px 18px;border-color:rgba(250,204,21,.4)" }, icon("alert"),
      h("span", { class: "grow" }, h("b", {}, "Offer on hold. "),
        `HR discussed numbers with you, but the panel's written feedback came in below the hiring bar (${r.verdict}). In a real company this is where HR goes quiet or writes that "the position is on hold": no offer letter is released.`)) : null,
    negotiationCard(r.negotiation),
    s.prev_round ? h("p", { class: "muted small mt" }, `Previous round: ${s.prev_round.round} with ${s.prev_round.persona} (${s.prev_round.verdict}, ${s.prev_round.overall}/100).`) : null,
    h("div", { class: "grid g2 mt" },
      h("div", { class: "card" },
        h("div", { class: "row", style: "gap:12px;margin-bottom:14px" }, Object.values(panel).map((x) => avatar(x, "sm")),
          h("div", {}, h("b", {}, Object.values(panel).map((x) => x.name).join(" & ")), h("div", { class: "muted small" }, `${Object.keys(panel).length > 1 ? "Panel" : P.title} · interview feedback form`))),
        h("div", { class: "quote" }, r.panel_note || ""),
        r.hr_notes ? h("p", { class: "mt small", style: "color:var(--text-2)" }, h("b", {}, "HR notes: "), r.hr_notes) : null),
      h("div", { class: "card" }, h("h3", {}, "Competencies"),
        comps.length >= 3 ? h("div", { class: "row", style: "justify-content:center" }, radar(comps.map((c) => ({ name: c.name, score: c.score })), 300)) : null,
        h("div", { class: "bars mt" }, comps.map((c) => bar(c.name, c.score, c.comment))))),

    h("div", { class: "grid g2 mt" },
      h("div", { class: "card" }, h("h3", { class: "row" }, icon("check"), "What went well"),
        (r.strengths || []).length ? h("ul", { class: "list mt", style: "--c:var(--green)" }, r.strengths.map((x) => h("li", {}, x))) : h("p", { class: "muted mt" }, "Nothing stood out yet. Keep going.")),
      h("div", { class: "card" }, h("h3", { class: "row" }, icon("target"), "What to fix before the real one"),
        (r.improvements || []).length ? h("ul", { class: "list mt", style: "--c:var(--primary)" }, r.improvements.map((x) => h("li", {}, x))) : h("p", { class: "muted mt" }, "No major gaps."))),

    (r.red_flags || []).length ? h("div", { class: "card mt", style: "border-color:rgba(248,113,113,.4)" },
      h("h3", { class: "row", style: "color:var(--red)" }, icon("alert"), "Red flags a real panel would note"),
      h("ul", { class: "list mt", style: "--c:var(--red)" }, r.red_flags.map((x) => h("li", {}, x)))) : null,

    h("div", { class: "card mt" }, h("div", { class: "row between" }, h("h3", {}, "Communication"),
      r.communication?.score != null ? h("span", { class: `score-pill ${scoreClass(r.communication.score, 10)}` }, `${r.communication.score}/10`) : null),
      h("div", { class: "metric-tiles mt" },
        tile(met.wpm ? `${met.wpm}` : "–", "Words per minute"),
        tile(met.filler_per_100 ?? 0, "Fillers per 100 words"),
        tile(met.avg_latency_s != null ? `${met.avg_latency_s}s` : "–", "Avg. time to start"),
        tile(met.avg_answer_words, "Avg. words per answer"),
        tile(met.hints ?? 0, "Hints used"),
        tile(met.dont_know ?? 0, "\"Don't know\"")),
      Object.keys(met.fillers || {}).length ? h("p", { class: "small muted mt" }, "Most used fillers: ",
        Object.entries(met.fillers).map(([k, v]) => `"${k}" ×${v}`).join(", ")) : null,
      (r.communication?.notes || []).length ? h("ul", { class: "list mt", style: "--c:var(--indigo)" }, r.communication.notes.map((x) => h("li", {}, x))) : null),

    (r.time_use || []).length > 1 ? h("details", { class: "card mt details" }, h("summary", {}, "Time spent on each question vs. the plan"),
      h("div", { class: "bars mt" }, r.time_use.map((t) => {
        const over = t.planned && t.used > t.planned * 1.4;
        const pct = Math.min(100, (t.used / Math.max(t.planned || 1, t.used, 0.1)) * 100);
        return h("div", { class: "bar-row" }, h("div", { class: "name" }, t.topic ? `${t.label} · ${t.topic}` : t.label),
          h("div", { class: "val", style: `color:${over ? "var(--red)" : "var(--text-2)"}` }, `${t.used}/${t.planned || "–"}m`),
          h("div", { class: "track" }, h("i", { style: `width:${pct}%;background:${over ? "var(--red)" : "var(--teal)"}` })));
      }))) : null,
    h("div", { class: "section-title" }, h("h2", {}, `Question by question (${qs.length})`), h("span", { class: "muted small" }, "Open each one for the model answer")),
    qs.length ? qs.map(qBlock) : h("div", { class: "card empty" }, h("p", {}, "No scored questions were answered.")),

    (r.study_plan || []).length ? h("div", { class: "card mt" }, h("h3", {}, "Your study plan"),
      h("div", { class: "mt" }, r.study_plan.map((p, i) => h("div", { class: "plan-item" }, h("div", { class: "n" }, i + 1),
        h("div", {}, h("b", {}, p.topic), p.why ? h("div", { class: "muted small" }, p.why) : null, p.what ? h("div", { class: "small", style: "margin-top:4px" }, p.what) : null))))) : null,

    h("div", { class: "card mt no-print", style: "display:flex;gap:12px;flex-wrap:wrap;align-items:center" },
      h("div", { class: "grow" }, h("h3", {}, "Go again"), h("p", { class: "muted small" }, "Repetition is what makes the real one feel easy.")),
      weakTopics.length ? h("button", { class: "btn btn-primary", onclick: () => {
        prefs.set("lastConfig", { ...s.config, focus_topics: weakTopics });
        go(`/new?keepfocus=1&focus=${encodeURIComponent(weakTopics.join("|"))}&domain=${s.config.domain}`);
      } }, icon("target"), "Drill my weak topics") : null,
      h("button", { class: "btn", onclick: () => { prefs.set("lastConfig", { ...s.config, focus_topics: [] }); go("/new"); } }, icon("refresh"), "Same setup, new questions"),
      h("button", { class: "btn btn-ghost", onclick: async () => {
        if (await confirmBox("Delete this interview?", "The report and transcript will be removed permanently.", "Delete", "btn-danger")) {
          await api.deleteSession(sid); go("/history");
        }
      } }, icon("trash"), "Delete")),

    h("details", { class: "card mt details" }, h("summary", {}, `Full transcript (${s.transcript.length} turns)`),
      h("div", { class: "mt" }, s.transcript.filter((t) => t.action !== "silence").map((t) => h("div", { class: `msg ${t.role === "interviewer" ? "ai" : "me"}` },
        h("div", { class: "h" }, h("b", {}, t.role === "interviewer" ? nameOf(t) : "You"), t.action ? h("span", { class: "badge" }, t.action) : null),
        h("div", { class: "b" }, t.text), t.code ? h("div", { class: "codebox", style: "margin-top:6px" }, h("pre", {}, t.code)) : null)))));
  return page;
}
