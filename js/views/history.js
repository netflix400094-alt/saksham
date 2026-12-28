import { api } from "../api.js";
import { go } from "../router.js";
import { confirmBox, h, icon, seg, toast } from "../ui.js";
import { sessionRow } from "./home.js";

export async function render() {
  const [meta, rows] = await Promise.all([api.meta(), api.sessions()]);
  let filter = "all";
  const list = h("div", {});
  const paint = () => {
    const shown = rows.filter((r) => filter === "all" || r.config.domain === filter);
    list.replaceChildren(shown.length
      ? h("div", { class: "card", style: "padding:8px" }, shown.map((r) => h("div", { class: "row", style: "gap:4px" },
        h("div", { class: "grow" }, sessionRow(r, meta)),
        h("button", { class: "btn btn-ghost btn-icon", title: "Delete", "aria-label": "Delete interview", onclick: async (e) => {
          e.stopPropagation();
          if (!(await confirmBox("Delete this interview?", "Its report and transcript will be removed from this device.", "Delete", "btn-danger"))) return;
          await api.deleteSession(r.id);
          rows.splice(rows.indexOf(r), 1);
          toast("Deleted.");
          paint();
        } }, icon("trash")))))
      : h("div", { class: "card empty" }, icon("clock"), h("h3", {}, rows.length ? "No interviews in this domain yet" : "Nothing here yet"),
        h("p", {}, "Finished interviews and their reports show up here."),
        h("button", { class: "btn btn-primary mt", onclick: () => go("/real") }, "Start a real interview")));
  };
  paint();
  return h("div", { class: "page" },
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "History"), h("h1", {}, "Your interviews"),
      h("p", {}, `${rows.length} interview${rows.length === 1 ? "" : "s"} · tap one to open its report`)),
      seg([["all", "All"], ...Object.entries(meta.domains).map(([k, d]) => [k, d.short])], filter, (v) => { filter = v; paint(); })),
    list);
}
