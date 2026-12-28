import { api } from "../api.js";
import { h, icon, toast } from "../ui.js";

export async function render(ctx) {
  const [p, meta] = await Promise.all([api.profile(), api.meta()]);
  p.projects = p.projects || [];
  p.target_roles = p.target_roles || [];
  let dirty = false;
  const mark = () => { dirty = true; saveBtn.disabled = false; };
  ctx.guard(async () => !dirty || confirm("You have unsaved profile changes. Leave anyway?"));

  const field = (key, label, attrs = {}, hint = "") => h("div", { class: "field" },
    h("label", { for: `f-${key}` }, label),
    h("input", { id: `f-${key}`, class: "input", value: p[key] ?? "", oninput: (e) => { p[key] = attrs.type === "number" ? (e.target.value === "" ? "" : +e.target.value) : e.target.value; mark(); }, ...attrs }),
    hint ? h("span", { class: "hint" }, hint) : null);

  const projWrap = h("div", { class: "stack" });
  const paintProjects = () => {
    projWrap.replaceChildren(...p.projects.map((pr, i) => h("div", { class: "proj" },
      h("div", { class: "row" },
        h("input", { class: "input", style: "font-weight:600", placeholder: "Project name", value: pr.name || "", oninput: (e) => { pr.name = e.target.value; mark(); } }),
        h("button", { class: "btn btn-ghost btn-icon", title: "Remove project", "aria-label": "Remove project", onclick: () => { p.projects.splice(i, 1); mark(); paintProjects(); } }, icon("trash"))),
      h("textarea", { class: "textarea mt", rows: 3, placeholder: "What it does, your exact role, stack, key numbers, the hardest bug and how you fixed it.", oninput: (e) => { pr.summary = e.target.value; mark(); } }, pr.summary || ""))),
    h("button", { class: "btn", onclick: () => { p.projects.push({ name: "", summary: "" }); mark(); paintProjects(); } }, icon("plus"), "Add project"));
  };
  paintProjects();

  const allRoles = [...new Set(Object.values(meta.domains).flatMap((d) => d.roles).concat(["Embedded Engineer", "Robotics Engineer", "ADAS / ARAS Engineer"]))];
  const roleChips = h("div", { class: "row row-wrap", style: "gap:8px" }, allRoles.map((r) => h("span", {
    class: `chip ${p.target_roles.includes(r) ? "on" : ""}`, onclick: (e) => {
      p.target_roles = p.target_roles.includes(r) ? p.target_roles.filter((x) => x !== r) : [...p.target_roles, r];
      e.currentTarget.classList.toggle("on"); mark();
    },
  }, r)));

  const resumeTa = h("textarea", { class: "textarea", rows: 8, placeholder: "Paste your resume text here (copy from your PDF). The interviewer reads it before the interview, like a real panel does.", oninput: (e) => { p.resume_text = e.target.value; mark(); } }, p.resume_text || "");
  const extractBtn = h("button", { class: "btn", onclick: async () => {
    if ((p.resume_text || "").length < 80) { toast("Paste your resume text first."); return; }
    extractBtn.disabled = true; extractBtn.replaceChildren(h("span", { class: "spinner" }), "Reading resume…");
    try {
      const x = await api.extractProfile(p.resume_text);
      for (const k of ["name", "experience_years", "current_role", "current_company", "location", "education", "skills"]) if (x[k] && !p[k]) p[k] = x[k];
      if (Array.isArray(x.projects) && x.projects.length) {
        const have = new Set(p.projects.map((q) => (q.name || "").toLowerCase()));
        p.projects.push(...x.projects.filter((q) => q.name && !have.has(q.name.toLowerCase())));
      }
      mark(); toast("Filled from your resume. Review, then save.", "ok");
      rerenderAll();
    } catch (e) { toast(e.message, "err"); }
    extractBtn.disabled = false; extractBtn.replaceChildren(icon("sparkles"), "Fill profile from resume (AI)");
  } }, icon("sparkles"), "Fill profile from resume (AI)");

  const saveBtn = h("button", { class: "btn btn-primary", disabled: true, onclick: async () => {
    p.projects = p.projects.filter((x) => (x.name || "").trim());
    try { await api.saveProfile(p); dirty = false; saveBtn.disabled = true; toast("Profile saved.", "ok"); paintProjects(); }
    catch (e) { toast(e.message, "err"); }
  } }, icon("check"), "Save profile");

  const fileIn = h("input", { type: "file", accept: ".pdf,.docx,.txt,.md", style: "display:none", onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (dirty && !confirm("Uploading replaces unsaved edits with what's read from the resume. Continue?")) return;
    upBtn.disabled = true; upBtn.replaceChildren(h("span", { class: "spinner" }), "Reading resume…");
    try {
      const out = await api.uploadResume(f);
      Object.keys(p).forEach((k) => delete p[k]);
      Object.assign(p, out.profile);
      p.projects = p.projects || []; p.target_roles = p.target_roles || [];
      dirty = false; saveBtn.disabled = true;
      toast(out.note || "Resume read and saved. Review the fields below.", out.note ? "warn" : "ok");
      rerenderAll();
    } catch (err) { toast(err.message, "err"); }
    upBtn.disabled = false; upBtn.replaceChildren(icon("download"), "Upload resume");
    fileIn.value = "";
  } });
  const upBtn = h("button", { class: "btn btn-primary", onclick: () => fileIn.click() }, icon("download"), "Upload resume");
  const content = h("div", {});
  function rerenderAll() {
    const exp = p.experience || [];
    content.replaceChildren(
      h("div", { class: "card" }, h("div", { class: "row between" }, h("div", {}, h("h3", {}, "Resume"),
        h("p", { class: "sub" }, p.resume_file ? `${p.resume_file}${p.resume_uploaded ? ` · uploaded ${new Date(p.resume_uploaded * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}` : "PDF, DOCX or TXT. The panel reads it and questions you on it.")), upBtn),
        exp.length ? h("div", { class: "mt" }, h("label", { class: "small muted" }, "Work history"), exp.map((e) => h("div", { class: "probe" }, icon("briefcase"),
          h("span", {}, h("b", {}, e.role || ""), e.company ? ` · ${e.company}` : "", e.from || e.to ? h("span", { class: "faint" }, `  ${e.from || ""}–${e.to || "now"}`) : "",
            e.highlights && e.highlights.length ? h("div", { class: "small muted" }, [].concat(e.highlights).slice(0, 3).join(" · ")) : null)))) : null,
        (p.achievements || []).length ? h("div", { class: "mt" }, h("label", { class: "small muted" }, "Achievements"), h("ul", { class: "list", style: "--c:var(--green)" }, p.achievements.slice(0, 6).map((x) => h("li", {}, x)))) : null,
        (p.probe_points || []).length ? h("div", { class: "mt" }, h("label", { class: "small muted" }, "What a panel will dig into"), p.probe_points.map((x) => h("div", { class: "probe" }, icon("target"), h("span", {}, x)))) : null),
      h("div", { class: "card mt" }, h("h3", {}, "Basics"), h("p", { class: "sub" }, "HR and managers use these just like a real loop: expect questions on CTC and notice period."),
        h("div", { class: "grid g2 mt" },
          field("name", "Full name", { placeholder: "e.g. Rahul Sharma" }),
          field("location", "Current location", { placeholder: "e.g. Bengaluru" }),
          field("current_role", "Current designation", { placeholder: "e.g. Embedded Software Engineer" }),
          field("current_company", "Current company", { placeholder: "Optional" }),
          field("experience_years", "Total experience (years)", { type: "number", min: 0, max: 40, step: 0.5 }),
          field("notice_days", "Notice period (days)", { type: "number", min: 0, max: 180 }),
          field("current_ctc_lpa", "Current CTC (LPA)", { placeholder: "e.g. 8.5" }, "Only used for the HR negotiation practice. Stays on this computer."),
          field("expected_ctc_lpa", "Expected CTC (LPA)", { placeholder: "e.g. 13" }),
          field("education", "Education", { placeholder: "e.g. B.E. Electronics, 2021" }))),
      h("div", { class: "card mt" }, h("h3", {}, "Target roles"), h("div", { class: "mt" }, roleChips)),
      h("div", { class: "card mt" }, h("h3", {}, "Skills"), h("p", { class: "sub" }, "Comma-separated. Interviewers probe anything you list here."),
        h("textarea", { class: "textarea mt", rows: 3, oninput: (e) => { p.skills = e.target.value; mark(); } }, p.skills || "")),
      h("div", { class: "card mt" }, h("div", { class: "row between" }, h("div", {}, h("h3", {}, "Projects"),
        h("p", { class: "sub" }, "The project deep-dive is where most Indian panels decide. Be specific: numbers, your role, the hardest bug."))),
        h("div", { class: "mt" }, projWrap)),
      h("details", { class: "card mt details" }, h("summary", {}, "Resume text (paste instead of uploading)"),
        h("div", { class: "mt" }, resumeTa), h("div", { class: "row mt" }, extractBtn, meta.provider === "offline" ? h("span", { class: "muted small" }, "Needs an AI key (Settings)") : null)));
    paintProjects();
  }
  rerenderAll();

  return h("div", { class: "page page-narrow" }, fileIn,
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "Profile"), h("h1", {}, "What the panel knows about you"),
      h("p", {}, "Saved only on this computer. The interviewer uses it to cross-question your own work.")), saveBtn),
    content,
    h("div", { class: "row mt", style: "justify-content:flex-end" }, h("button", { class: "btn btn-primary btn-lg", onclick: () => saveBtn.click() }, "Save profile")));
}
