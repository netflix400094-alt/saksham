// One interview loop: the rounds so far, the panel's decision after each, the next call, and the offer at the end.
import { api } from "../api.js";
import { designationFor } from "../core/catalog.js";
import { go } from "../router.js";
import { avatar, confirmBox, fmtDate, h, icon, scoreClass, toast } from "../ui.js";
import { negotiationCard, offerLetter } from "../offer.js";

export async function render(ctx) {
  const lid = ctx.params[0];
  const [loop, meta] = await Promise.all([api.loop(lid), api.meta()]);
  const cfg = loop.config;
  const co = loop.company_name || cfg.custom_company || meta.companies[cfg.company]?.fictional || "the company";
  const cur = loop.steps[loop.current];
  const lastDone = [...loop.steps].reverse().find((x) => x.state === "done");

  // the decision is revealed after a short "panel discussion", the first time only
  const seenKey = `loopseen:${lid}:${loop.current}:${loop.status}`;
  const reveal = ["next", "rejected", "offered", "no_offer", "practice_done"].includes(loop.status) && !sessionStorage.getItem(seenKey);

  const stepRow = (st, i) => {
    const cls = st.state === "done" ? (st.passed ? "done" : "fail") : i === loop.current ? "cur" : "";
    const right = st.state === "done"
      ? h("div", { class: "row", style: "gap:8px" }, h("span", { class: `score-pill ${scoreClass(st.overall)}`, style: "min-width:44px;height:26px;font-size:13px" }, st.overall ?? "–"),
        h("a", { class: "btn btn-sm", href: `/report/${st.session_id}`, "data-link": true }, "Feedback"))
      : st.state === "active" ? h("a", { class: "btn btn-sm btn-primary", href: `/room/${st.session_id}`, "data-link": true }, icon("video"), "Rejoin")
        : st.state === "ending" ? h("a", { class: "btn btn-sm", href: `/report/${st.session_id}`, "data-link": true }, "Feedback")
          : h("span", { class: "tiny faint" }, `${st.minutes} min`);
    return h("div", { class: `tl-step ${cls}` },
      h("div", { class: "dotn" }, st.state === "done" ? icon(st.passed ? "check" : "x") : i + 1),
      h("div", {}, h("b", {}, st.title),
        h("div", { class: "small muted" }, st.state === "done"
          ? `${st.persona || ""} · ${st.verdict || ""}${st.ended_early ? " · left early" : ""}${st.passed ? " · cleared" : " · not cleared"}`
          : st.state === "active" ? "In progress" : st.state === "ending" ? "Feedback being written" : i === loop.current + 1 && loop.status === "next" ? "Up next" : "Not started")),
      right);
  };

  async function nextRound(practice, btn) {
    btn.disabled = true;
    btn.replaceChildren(h("span", { class: "spinner" }), "Connecting you to the next interviewer…");
    try {
      const { session } = await api.nextRound(lid, practice);
      sessionStorage.setItem(`fresh:${session.id}`, "1");
      go(`/room/${session.id}`);
    } catch (e) { toast(e.message, "err"); btn.disabled = false; }
  }

  function decision() {
    const nxt = loop.steps[loop.current + 1];
    if (loop.status === "active") {
      if (cur.state === "active") return h("div", { class: "card" }, h("h3", {}, `${cur.title} is in progress`),
        h("p", { class: "muted mt" }, "Rejoin the call. The interviewer picks up where you left off."),
        h("a", { class: "btn btn-primary mt", href: `/room/${cur.session_id}`, "data-link": true }, icon("video"), "Rejoin the call"));
      if (cur.state === "ending") return h("div", { class: "card" }, h("h3", {}, "The feedback form is being written"),
        h("p", { class: "muted mt" }, "Open the round's feedback to finish it."), h("a", { class: "btn mt", href: `/report/${cur.session_id}`, "data-link": true }, "Open feedback"));
      return null;
    }
    if (loop.status === "next") {
      return h("div", { class: "card decision ok" },
        h("div", { class: "eyebrow", style: "color:var(--green)" }, "Shortlisted"),
        h("h2", { class: "mt", style: "margin-top:6px" }, `You've cleared ${lastDone?.title || "the round"}.`),
        h("p", { class: "muted mt" }, `Hi ${(loop.candidate || "").split(" ")[0] || "there"}, thanks for your time today. The panel would like to take you to the ${nxt.title.toLowerCase()}. `
          + `It's a ${nxt.minutes}-minute call with a new interviewer who has read the previous feedback, so expect them to probe what was weak.`),
        lastDone?.headline ? h("p", { class: "small mt", style: "color:var(--text-2)" }, h("b", {}, "From the last feedback form: "), lastDone.headline) : null,
        h("div", { class: "row row-wrap mt", style: "gap:10px" },
          h("button", { class: "btn btn-primary btn-lg", onclick: (e) => nextRound(false, e.currentTarget) }, icon("video"), `Join ${nxt.title}`),
          h("a", { class: "btn btn-lg", href: "/", "data-link": true }, "Take a break, continue later")));
    }
    if (loop.status === "rejected") {
      return h("div", { class: "card decision no" },
        h("div", { class: "eyebrow", style: "color:var(--red)" }, "Update on your application"),
        h("p", { class: "mt", style: "font-size:15.5px;line-height:1.65" }, `Dear ${(loop.candidate || "candidate").split(" ")[0]},`, h("br"),
          `Thank you for taking the time to interview with ${co} for the ${cfg.role} position. After careful consideration, the panel has decided not to move forward with your application at this time. `
          + "We appreciate your interest and encourage you to apply again in six months."),
        h("p", { class: "muted small mt" }, `What the panel saw in ${lastDone?.title || "the round"}: ${lastDone?.verdict || ""}, ${lastDone?.overall ?? "–"}/100. ${lastDone?.headline || ""}`),
        h("div", { class: "row row-wrap mt", style: "gap:10px" },
          lastDone ? h("a", { class: "btn btn-primary", href: `/report/${lastDone.session_id}`, "data-link": true }, icon("target"), "See what to fix") : null,
          nxt ? h("button", { class: "btn", onclick: (e) => nextRound(true, e.currentTarget) }, icon("arrowRight"), `Practise ${nxt.title} anyway`) : null),
        nxt ? h("p", { class: "tiny muted mt" }, "Practising on marks the loop as practice: no offer at the end.") : null);
    }
    if (loop.status === "offered") {
      return h("div", {},
        h("div", { class: "card decision ok" },
          h("div", { class: "eyebrow", style: "color:var(--green)" }, "Selected"),
          h("h2", { class: "mt", style: "margin-top:6px" }, `Congratulations. ${co} is making you an offer.`),
          h("p", { class: "muted mt" }, `You cleared all ${loop.steps.length} rounds with an average of ${loop.final_score}/100. The offer letter below is what the HR team would email you.`)),
        offerLetter(loop.offer_letter), negotiationCard(loop.negotiation));
    }
    if (loop.status === "no_offer") {
      const d = loop.deal || {};
      return h("div", {},
        h("div", { class: "card decision no" },
          h("div", { class: "eyebrow", style: "color:var(--yellow)" }, "No offer"),
          h("h2", { class: "mt", style: "margin-top:6px" }, d.status === "declined" ? "You turned the offer down." : "The HR round didn't close."),
          h("p", { class: "muted mt" }, d.status === "declined" ? "That's a valid outcome if the number didn't work for you. Check below how close HR could have gone."
            : "Either the HR round wasn't cleared or no number was agreed. Read the HR feedback, then try the HR round again.")),
        negotiationCard(loop.negotiation));
    }
    if (loop.status === "practice_done") {
      return h("div", {},
        h("div", { class: "card decision" },
          h("div", { class: "eyebrow" }, "Practice loop complete"),
          h("h2", { class: "mt", style: "margin-top:6px" }, "You went through every round."),
          h("p", { class: "muted mt" }, `An earlier round wasn't cleared, so a real company would have stopped there. Average across rounds: ${loop.final_score ?? "–"}/100. Fix the weakest round and run a fresh loop.`)),
        negotiationCard(loop.negotiation));
    }
    return null;
  }

  const content = h("div", {});
  const showDecision = () => content.replaceChildren(decision() || h("div"));
  if (reveal) {
    const faces = loop.steps.filter((x) => x.persona).map((x) => Object.values(meta.personas).find((p) => p.name === x.persona)).filter(Boolean);
    content.replaceChildren(h("div", { class: "card discuss" },
      h("div", { class: "hero-faces", style: "justify-content:center;padding-left:14px" }, [...new Set(faces)].map((p) => avatar(p))),
      h("h3", { class: "mt" }, loop.status === "offered" || loop.status === "no_offer" || loop.status === "practice_done" ? "HR is preparing the paperwork…"
        : "The panel is discussing your round…"),
      h("p", { class: "muted small mt" }, "Comparing notes on the feedback form"), h("div", { class: "row mt", style: "justify-content:center" }, h("span", { class: "spinner" }))));
    const t = setTimeout(() => { sessionStorage.setItem(seenKey, "1"); showDecision(); }, 3200 + Math.random() * 1500);
    ctx.onLeave(() => clearTimeout(t));
  } else showDecision();

  return h("div", { class: "page page-narrow" },
    h("div", { class: "row between", style: "margin-bottom:18px" },
      h("a", { class: "btn btn-ghost", href: "/real", "data-link": true }, icon("arrowLeft"), "Real interview"),
      h("button", { class: "btn btn-ghost btn-sm", onclick: async () => {
        if (await confirmBox("Delete this loop?", "The rounds' reports stay in History; only the loop record is removed.", "Delete", "btn-danger")) { await api.deleteLoop(lid); go("/real"); }
      } }, icon("trash"), "Delete loop")),
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, `Interview loop · started ${fmtDate(loop.created)}`),
      h("h1", {}, co), h("p", {}, `${cfg.role} · ${designationFor(cfg.level, cfg.domain)} · ${meta.domains[cfg.domain]?.title || ""}`))),
    h("div", { class: "card" }, h("div", { class: "timeline" }, loop.steps.map(stepRow))),
    h("div", { class: "mt" }, content));
}
