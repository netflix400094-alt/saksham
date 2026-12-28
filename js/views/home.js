import { api } from "../api.js";
import { trendLine } from "../charts.js";
import { go } from "../router.js";
import { pasteSetupCode } from "../setupcode.js";
import { IS_LOCAL, IS_STANDALONE } from "../site.js";
import { DOMAIN_ICON, avatar, fmtDate, greeting, h, icon, scoreClass } from "../ui.js";

export function sessionRow(r, meta) {
  const d = meta.domains[r.config.domain] || {};
  const rnd = meta.rounds[r.config.round] || {};
  const active = r.status === "active";
  return h("div", {
    class: "session-row", role: "link", tabindex: "0",
    onclick: () => go(active ? `/room/${r.id}` : `/report/${r.id}`),
    onkeydown: (e) => e.key === "Enter" && go(active ? `/room/${r.id}` : `/report/${r.id}`),
  },
    h("div", { class: `score-pill ${scoreClass(r.overall)}` }, r.overall ?? "–"),
    h("div", { class: "grow" },
      h("div", { class: "title" }, `${d.short || r.config.domain} · ${rnd.title || r.config.round}`),
      h("div", { class: "meta" }, `${r.persona || ""} · ${r.company_name || ""} · ${fmtDate(r.created)}`)),
    active ? h("span", { class: "badge amber" }, "In progress · resume")
      : r.verdict ? h("span", { class: "badge" }, r.verdict) : h("span", { class: "badge" }, "No report"),
    icon("chevronRight"));
}

export async function render() {
  const [meta, stats, sessions, profile, loops] = await Promise.all([api.meta(true), api.stats(), api.sessions(), api.profile(), api.loops().catch(() => [])]);
  const first = (profile.name || "").split(" ")[0];
  const personas = Object.values(meta.personas);
  const total = meta.bank_total;

  const notices = [];
  const live = loops.find((l) => ["active", "next", "rejected"].includes(l.status));
  if (live) {
    const st = live.steps[live.current];
    notices.push(h("a", { class: "notice teal", href: `/loop/${live.id}`, "data-link": true }, icon("layers"),
      h("span", { class: "grow" }, h("b", {}, `Your loop at ${live.company_name || "the company"}: `),
        live.status === "next" ? `cleared ${st.title}, the next round is waiting.` : live.status === "rejected" ? `the panel's decision on ${st.title} is in.` : `${st.title} is in progress.`), icon("arrowRight")));
  }
  if (meta.provider === "offline") {
    // a freshly installed copy (e.g. the iPhone Home Screen app): bring the key over from the other device
    notices.push(h("div", { class: "notice" }, icon("key"),
      h("span", { class: "grow" }, h("b", {}, "Using Saksham on another device too? "), "Bring its AI key here with its setup code."),
      h("button", { class: "btn btn-primary btn-sm", onclick: pasteSetupCode }, icon("copy"), "Paste setup code")));
  }
  if (!(profile.resume_text || "").trim() && !(profile.projects || []).length) {
    notices.push(h("a", { class: "notice", href: "/real", "data-link": true }, icon("user"),
      h("span", { class: "grow" }, h("b", {}, "Upload your resume. "),
        "The panel builds the interview around your own projects and claims, exactly like a real one."), icon("arrowRight")));
  }
  if (meta.provider === "offline") {
    notices.push(h("a", { class: "notice teal", href: "/settings", "data-link": true }, icon("sparkles"),
      h("span", { class: "grow" }, h("b", {}, "Running the offline interviewer. "),
        "Add a free Groq key (or Claude / Gemini) in Settings for a fully conversational AI panel that follows up on every answer."),
      icon("arrowRight")));
  }

  if (!IS_STANDALONE && !IS_LOCAL) {
    notices.push(h("a", { class: "notice", href: "/install", "data-link": true }, icon("phone2"),
      h("span", { class: "grow" }, h("b", {}, "Get the Saksham app. "), "Add it to your home screen: own icon, full screen, updates itself."), icon("arrowRight")));
  }

  const statTile = (v, k, ic) => h("div", { class: "card stat" },
    h("div", { class: "row between" }, h("div", { class: "v" }, v ?? "–"), icon(ic, "faint")), h("div", { class: "k" }, k));

  const domainCards = Object.entries(meta.domains).map(([id, d]) => h("div", {
    class: "domain-card", style: `--c:${d.color}`, role: "link", tabindex: "0",
    onclick: () => go(`/new?domain=${id}`), onkeydown: (e) => e.key === "Enter" && go(`/new?domain=${id}`),
  },
    h("div", { class: "ic" }, icon(DOMAIN_ICON[id] || "chip")),
    h("h3", {}, d.title), h("p", {}, d.blurb),
    h("div", { class: "foot" }, h("span", {}, `${meta.bank_counts[id]} questions`),
      h("span", { class: "row", style: `color:${d.color};gap:6px;font-weight:600` }, "Practice", icon("arrowRight")))));

  const recent = sessions.slice(0, 5);
  const trend = stats.trend.map((t) => ({ v: t.overall, label: `${meta.domains[t.domain]?.short || t.domain} ${meta.rounds[t.round]?.title || ""}` }));

  return h("div", { class: "page" },
    h("section", { class: "hero" },
      h("div", {},
        h("div", { class: "eyebrow" }, "Mock interview studio"),
        h("h1", { class: "mt", style: "margin-top:8px" }, `${greeting()}${first ? `, ${first}` : ""}.`),
        h("p", {}, "Upload your resume and sit a full top-firm interview for Embedded, Robotics and ADAS/ARAS roles: technical rounds on the clock with a panel that grills your own projects, then HR negotiates your CTC. Clear it and you get the offer letter."),
        h("div", { class: "actions" },
          h("a", { class: "btn btn-primary btn-lg", href: "/real", "data-link": true }, icon("briefcase"), "Start a real interview"),
          h("a", { class: "btn btn-lg", href: "/new", "data-link": true }, icon("play"), "Practise one round"))),
      h("div", { class: "stack", style: "align-items:flex-end;gap:12px" },
        h("div", { class: "hero-faces", style: "padding-left:14px" }, personas.map((p) => avatar(p))),
        h("div", { class: "muted small", style: "text-align:right" }, `${personas.length} interviewers · ${total} questions · voice + transcript`))),

    notices.length ? h("div", { class: "stack mt" }, notices) : null,

    h("div", { class: "grid g4 mt-l" },
      statTile(stats.count, "Interviews completed", "layers"),
      statTile(stats.avg, "Average score", "target"),
      statTile(stats.best, "Best score", "trend"),
      statTile(stats.streak ? `${stats.streak}d` : "0", "Practice streak", "flame")),

    stats.count ? h("div", { class: "grid g2 mt" },
      h("div", { class: "card" }, h("h3", {}, "Score trend"), h("div", { class: "sub" }, "Last 20 interviews"),
        h("div", { class: "mt" }, trendLine(trend))),
      h("div", { class: "card" }, h("h3", {}, "Topics to work on"), h("div", { class: "sub" }, "Lowest average scores across interviews"),
        stats.weak_topics.length ? h("div", { class: "stack mt" }, stats.weak_topics.slice(0, 5).map((t) =>
          h("div", { class: "row" },
            h("div", { class: `score-pill ${scoreClass(t.score, 10)}`, style: "min-width:44px;height:26px;font-size:13px" }, t.score),
            h("div", { class: "grow" }, t.topic, h("span", { class: "faint small" }, `  · asked ${t.n}×`)),
            h("button", { class: "btn btn-sm", onclick: () => go(`/new?focus=${encodeURIComponent(t.topic)}`) }, "Practice"))))
          : h("p", { class: "muted mt" }, "Complete an interview to see weak topics."))) : null,

    h("div", { class: "section-title" }, h("h2", {}, "Practice by domain"), h("a", { href: "/library", "data-link": true }, "Browse the question bank →")),
    h("div", { class: "grid g3" }, domainCards),

    h("div", { class: "section-title" }, h("h2", {}, "Recent interviews"), sessions.length ? h("a", { href: "/history", "data-link": true }, "View all →") : null),
    recent.length ? h("div", { class: "card", style: "padding:8px" }, recent.map((r) => sessionRow(r, meta)))
      : h("div", { class: "card empty" }, icon("clock"), h("h3", {}, "No interviews yet"),
        h("p", {}, "Your first one takes 15-45 minutes. Use headphones and treat it like the real thing."),
        h("a", { class: "btn btn-primary mt", href: "/new", "data-link": true }, "Set up an interview")));
}
