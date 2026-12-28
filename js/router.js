// Hash router (#/real, #/room/<id>) with leave guards, plus small local preferences. Hash routes work on any
// static host and sub-folder, and inside an installed home-screen app.
import { $, $$, h, hydrateIcons, icon } from "./ui.js";
import { reloadIfUpdated } from "./updates.js";

const routes = [];
let cleanup = null;
let guard = null;
let current = ""; // the hash that is on screen

export function route(re, mod, nav) { routes.push({ re, mod, nav }); }

export async function go(path, { replace = false, force = false } = {}) {
  if (!force && guard && !(await guard())) return;
  guard = null;
  const hash = "#" + String(path).replace(/^#/, "");
  if (location.hash === hash) { await render(); return; }
  if (replace) { history.replaceState({}, "", hash); await render(); return; }
  location.hash = hash; // the hashchange listener renders
}

export async function render() {
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  guard = null;
  current = location.hash;
  const [rawPath, search = ""] = (location.hash.replace(/^#/, "") || "/").split("?");
  const path = rawPath.replace(/\/+$/, "") || "/";
  const r = routes.find((x) => x.re.test(path)) || routes[0];
  if (reloadIfUpdated(!!r.mod.fullscreen)) return; // a new version is ready: it opens instead
  const params = path.match(r.re)?.slice(1) || [];
  document.body.classList.toggle("room-mode", !!r.mod.fullscreen);
  $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === r.nav));
  const view = $("#view");
  view.replaceChildren(h("div", { class: "page" }, h("div", { class: "skeleton", style: "height:120px" }),
    h("div", { class: "skeleton mt", style: "height:260px" })));
  const ctx = {
    params, query: new URLSearchParams(search),
    onLeave: (fn) => { cleanup = fn; },
    guard: (fn) => { guard = fn; },
  };
  try {
    const node = await r.mod.render(ctx);
    view.replaceChildren(node);
    hydrateIcons(view);
  } catch (e) {
    console.error(e);
    view.replaceChildren(h("div", { class: "page empty" }, icon("alert"), h("h3", {}, "Something went wrong"),
      h("p", {}, e.message || String(e)), h("button", { class: "btn mt", onclick: () => render() }, "Retry")));
  }
  if (!r.mod.fullscreen) window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

export function start() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-link]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    e.preventDefault();
    go(a.getAttribute("href"));
  });
  window.addEventListener("hashchange", async () => {
    if (location.hash === current) return;
    if (guard && !(await guard())) { history.pushState({}, "", current || "#/"); return; } // stay on the page
    render();
  });
  window.addEventListener("beforeunload", (e) => { if (guard) { e.preventDefault(); e.returnValue = ""; } });
  render();
}

// ------------------------------------------------------------------ local preferences
const NARROW = typeof matchMedia === "function" && matchMedia("(max-width: 900px)").matches;
// on a phone the transcript panel starts closed (it opens by itself for code questions)
const DEFAULT_PREFS = { mode: "voice", handsFree: true, captions: true, camera: false, side: !NARROW, lastConfig: null };
export const prefs = {
  get(k) {
    try { const all = JSON.parse(localStorage.getItem("saksham.prefs") || "{}"); return k in all ? all[k] : DEFAULT_PREFS[k]; }
    catch { return DEFAULT_PREFS[k]; }
  },
  set(k, v) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem("saksham.prefs") || "{}"); } catch { /* ignore */ }
    all[k] = v;
    localStorage.setItem("saksham.prefs", JSON.stringify(all));
  },
};
