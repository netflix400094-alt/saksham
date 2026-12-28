import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon, seg } from "../ui.js";

const TYPE_LABEL = { output: "Output", code: "Coding", design: "Design", debug: "Debugging" };

export async function render() {
  const meta = await api.meta();
  const tabs = [...Object.entries(meta.domains).map(([k, d]) => [k, d.short]), ["common", "HR & managerial"]];
  let domain = "embedded", qs = [], topic = "", query = "", mode = "list", fi = 0, reveal = false;
  const listEl = h("div", {});
  const topicSel = h("select", { class: "select", style: "width:auto;min-width:200px", onchange: (e) => { topic = e.target.value; paint(); } });
  const search = h("input", { class: "input", style: "max-width:300px", placeholder: "Search questions…", oninput: (e) => { query = e.target.value.toLowerCase(); paint(); } });

  async function load() {
    listEl.replaceChildren(h("div", { class: "skeleton", style: "height:300px" }));
    qs = await api.bank(domain);
    const topics = [...new Set(qs.map((q) => q.topic))];
    topic = "";
    topicSel.replaceChildren(h("option", { value: "" }, `All topics (${topics.length})`), ...topics.map((t) => h("option", { value: t }, t)));
    fi = 0; paint();
  }

  const shown = () => qs.filter((q) => (!topic || q.topic === topic) &&
    (!query || `${q.q} ${q.topic} ${(q.kp || []).join(" ")}`.toLowerCase().includes(query)));

  const dots = (d) => h("span", { class: "row", style: "gap:3px", title: `Difficulty ${d}/3` }, [1, 2, 3].map((i) =>
    h("i", { style: `width:6px;height:6px;border-radius:50%;background:${i <= d ? "var(--primary)" : "var(--line-2)"}` })));

  function answerBlock(q) {
    return h("div", { class: "more" },
      q.kp?.length ? h("div", {}, h("div", { class: "label" }, "Key points a strong answer covers"), h("ul", { class: "list mt", style: "--c:var(--teal);gap:6px" }, q.kp.map((k) => h("li", { class: "small" }, k)))) : null,
      q.ans ? h("div", {}, h("div", { class: "label" }, "Model answer"), h("div", { class: "ideal mt small", style: "background:var(--teal-soft);border:1px solid rgba(45,212,191,.25);padding:12px;border-radius:11px" }, q.ans)) : null,
      q.fu?.length ? h("div", {}, h("div", { class: "label" }, "Likely follow-ups"), h("ul", { class: "list mt", style: "--c:var(--indigo);gap:6px" }, q.fu.map((k) => h("li", { class: "small" }, k)))) : null);
  }

  function card(q) {
    let open = false;
    const more = h("div", {});
    const btn = h("button", { class: "btn btn-sm btn-ghost", onclick: () => { open = !open; more.replaceChildren(open ? answerBlock(q) : ""); btn.textContent = open ? "Hide answer" : "Show answer"; } }, "Show answer");
    return h("div", { class: "qcard" },
      h("div", { class: "top" }, h("span", { class: "badge" }, q.topic), q.type ? h("span", { class: "badge amber" }, TYPE_LABEL[q.type] || q.type) : null, dots(q.d || 1),
        h("span", { class: "faint tiny" }, `Levels ${meta.levels[q.lv?.[0] ?? 0].title}–${meta.levels[q.lv?.[1] ?? 4].title}`)),
      h("div", { class: "q" }, q.q),
      q.code ? h("div", { class: "codebox mt" }, h("pre", {}, q.code)) : null,
      h("div", { class: "row mt" }, btn, domain !== "common" ? h("button", { class: "btn btn-sm btn-ghost", onclick: () => go(`/new?domain=${q.domain === "coding" ? domain : q.domain}&focus=${encodeURIComponent(q.topic)}`) }, icon("play"), "Practice this topic") : null),
      more);
  }

  function paint() {
    const items = shown();
    if (mode === "list") {
      listEl.replaceChildren(h("p", { class: "muted small mb" }, `${items.length} question${items.length === 1 ? "" : "s"}`), ...items.map(card));
      return;
    }
    if (!items.length) { listEl.replaceChildren(h("div", { class: "card empty" }, h("p", {}, "No questions match."))); return; }
    fi = (fi + items.length) % items.length;
    const q = items[fi];
    listEl.replaceChildren(h("div", { class: "card flash" },
      h("div", { class: "row", style: "justify-content:center;gap:8px" }, h("span", { class: "badge" }, q.topic), dots(q.d || 1)),
      h("p", { class: "mt-l" }, q.q),
      q.code ? h("div", { class: "codebox mt", style: "text-align:left;font-size:14px" }, h("pre", {}, q.code)) : null,
      reveal ? h("div", { style: "text-align:left;font-size:14.5px", class: "mt" }, answerBlock(q)) : null,
      h("div", { class: "row mt-l", style: "justify-content:center" },
        h("button", { class: "btn", onclick: () => { fi--; reveal = false; paint(); } }, icon("arrowLeft"), "Prev"),
        h("button", { class: "btn btn-primary", onclick: () => { reveal = !reveal; paint(); } }, reveal ? "Hide" : "Reveal answer"),
        h("button", { class: "btn", onclick: () => { fi++; reveal = false; paint(); } }, "Next", icon("arrowRight"))),
      h("p", { class: "faint small mt" }, `${fi + 1} / ${items.length} · say your answer out loud before revealing`)));
  }

  const page = h("div", { class: "page" },
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "Question bank"), h("h1", {}, "Study the questions"),
      h("p", {}, "Every question the interviewers can ask, with what a strong answer covers. Use flashcards to rehearse out loud."))),
    h("div", { class: "toolbar" },
      seg(tabs, domain, (v) => { domain = v; load(); }),
      h("div", { class: "grow" }),
      seg([["list", "List"], ["flash", "Flashcards"]], mode, (v) => { mode = v; reveal = false; paint(); })),
    h("div", { class: "toolbar" }, search, topicSel,
      h("button", { class: "btn btn-ghost", onclick: () => { qs.sort(() => Math.random() - 0.5); fi = 0; paint(); } }, icon("refresh"), "Shuffle")),
    listEl);
  load();
  return page;
}
