// Shared renderers for the HR outcome: the negotiation recap and the offer letter.
import { h, icon } from "./ui.js";

const L = (x) => (x == null ? "–" : `${(+x).toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`);

export function negotiationCard(n) {
  if (!n) return null;
  const STATUS = { accepted: "Accepted verbally", offered: "Offer on the table", thinking: "You asked for time",
    declined: "You declined", open: "Not concluded" };
  const steps = [];
  if (n.current != null) steps.push(["Your current CTC", L(n.current)]);
  if (n.expected != null) steps.push(["You asked for", L(n.expected)]);
  (n.offers || []).forEach((o, i) => steps.push([i === 0 ? "HR's first offer" : i === n.offers.length - 1 ? "Final offer" : `Revised offer ${i}`, L(o)]));
  if (n.joining_bonus) steps.push(["Joining bonus", L(n.joining_bonus)]);
  const tips = [];
  if (n.left_on_table > 0.25) tips.push(`HR had approval to go up to ${L(n.hr_max)}. You left about ${L(n.left_on_table)} on the table: anchor higher with a reason (competing offer with numbers, a skill they need) and counter at least once before accepting.`);
  else if (n.final) tips.push("You got close to HR's ceiling for this role. Well negotiated.");
  if (n.gained > 0) tips.push(`Your counter moved the offer up by ${L(n.gained)}.`);
  if (n.notice_days > 60 && !(n.joining_days <= 60)) tips.push("A 90-day notice period weakens your position. Find out about early release or a buyout before the HR round and say it upfront.");
  return h("div", { class: "card mt" },
    h("div", { class: "row between" }, h("h3", { class: "row" }, icon("briefcase"), "The CTC negotiation"),
      h("span", { class: `badge ${n.status === "accepted" ? "teal" : n.status === "declined" ? "" : "amber"}` }, STATUS[n.status] || n.status)),
    h("div", { class: "nego mt" }, steps.map(([k, v]) => h("div", { class: "nego-step" }, h("div", { class: "k" }, k), h("div", { class: "v" }, v)))),
    h("div", { class: "metric-tiles mt" },
      h("div", { class: "metric" }, h("div", { class: "v" }, n.hike_pct != null ? `${n.hike_pct}%` : "–"), h("div", { class: "k" }, "Hike on current CTC")),
      h("div", { class: "metric" }, h("div", { class: "v" }, `${n.band[0]}–${n.band[1]} L`), h("div", { class: "k" }, "Band for this level (revealed now)")),
      h("div", { class: "metric" }, h("div", { class: "v" }, L(n.hr_max)), h("div", { class: "k" }, "HR's ceiling for you")),
      h("div", { class: "metric" }, h("div", { class: "v" }, n.joining_days ? `${n.joining_days}d` : n.notice_days != null ? `${n.notice_days}d` : "–"),
        h("div", { class: "k" }, n.joining_days ? `Joining (notice ${n.notice_days ?? "?"}d)` : "Notice period"))),
    tips.length ? h("ul", { class: "list mt", style: "--c:var(--primary)" }, tips.map((t) => h("li", {}, t))) : null,
    h("p", { class: "tiny muted mt" }, "Bands are practice estimates of the 2026 Indian market for this kind of company, not salary advice."));
}

export function offerLetter(o) {
  if (!o) return null;
  const first = o.candidate.split(" ")[0];
  return h("div", { class: "offer-letter mt" },
    h("div", { class: "lh" },
      h("div", {}, h("b", {}, o.company), h("div", { style: "font-size:12.5px;color:#6b6457;margin-top:4px" }, "Talent Acquisition · Human Resources")),
      h("div", { style: "text-align:right;font-size:12.5px;color:#6b6457" }, h("div", {}, `Ref: ${o.ref}`), h("div", {}, o.date))),
    h("p", {}, `Dear ${o.candidate},`),
    h("h2", { style: "margin:14px 0 6px;font-size:21px" }, "Offer of employment"),
    h("p", {}, `With reference to your interviews with us, we are pleased to offer you the position of `, h("b", {}, `${o.designation} – ${o.role}`),
      ` at our ${o.location} office, on the terms below. Your date of joining will be `, h("b", {}, o.joining_date), "."),
    h("p", {}, `Your annual cost to company (CTC) will be `, h("b", {}, o.ctc), `, made up as follows:`),
    h("table", {},
      h("tr", { style: "color:#6b6457;font-size:12.5px" }, h("td", {}, "Component"), h("td", { style: "text-align:right" }, "Monthly"), h("td", {}, "Annual")),
      o.rows.map((r) => h("tr", {}, h("td", {}, r.label), h("td", { style: "text-align:right;font-weight:400" }, r.monthly), h("td", {}, r.annual))),
      h("tr", {}, h("td", {}, h("b", {}, "Fixed pay (A)")), h("td", { style: "text-align:right" }, o.fixed_monthly), h("td", {}, o.fixed)),
      o.variable ? h("tr", {}, h("td", {}, `Performance-linked variable pay (B), up to ${o.variable_pct}%`), h("td", {}), h("td", {}, o.variable)) : null,
      h("tr", { class: "tot" }, h("td", {}, o.variable ? "Total CTC (A + B)" : "Total CTC"), h("td", {}), h("td", {}, o.ctc))),
    o.joining_bonus ? h("p", {}, `In addition, you will receive a one-time joining bonus of `, h("b", {}, o.joining_bonus),
      `, payable with your first salary and recoverable if you leave within 12 months.`) : null,
    o.esops ? h("p", {}, "You will also be eligible for stock options under the company's ESOP plan; the grant details follow in a separate letter.") : null,
    h("p", {}, `You will be on probation for ${o.probation_months} months. The notice period is 30 days during probation and ${o.notice_after} days after confirmation. `
      + `This offer is subject to satisfactory background and reference checks, and verification of your previous employment documents (relieving letter and the last three payslips).`),
    h("p", {}, `Please confirm your acceptance by replying to this email before `, h("b", {}, o.valid_till), `.`),
    h("p", { style: "margin-top:22px" }, "Warm regards,", h("br"), h("b", {}, o.hr_name), h("br"), o.hr_title, ", ", o.company),
    h("div", { class: "row between", style: "margin-top:14px;align-items:flex-end" },
      h("span", { style: "font-size:12px;color:#6b6457" }, `Approx. in-hand per month: ${o.in_hand_monthly} (after PF and tax, varies with your tax regime)`),
      h("span", { class: "stamp" }, o.accepted ? `ACCEPTED VERBALLY · ${first.toUpperCase()}` : "AWAITING YOUR ACCEPTANCE")),
    h("p", { style: "font-size:11px;color:#8a8273;margin-top:14px;font-family:var(--font)" }, "Practice offer letter generated by Saksham from your mock HR round. Not a real offer."));
}
