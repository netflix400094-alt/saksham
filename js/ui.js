// Small DOM toolkit: element builder, icons, toasts, modals and formatters.

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "href" && typeof v === "string" && /^\/(?!\/)/.test(v)) el.setAttribute(k, "#" + v); // in-app route
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  mic: '<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3.5"/>',
  micOff: '<path d="m3 3 18 18"/><path d="M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V5.5a3 3 0 0 0-5.7-1.3"/><path d="M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8"/><path d="M12 18v3.5"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/>',
  videoOff: '<path d="m3 3 18 18"/><path d="M15.5 11V8.5A2.5 2.5 0 0 0 13 6H9M5 6.2A2.5 2.5 0 0 0 2.5 8.5v7A2.5 2.5 0 0 0 5 18h8a2.5 2.5 0 0 0 2.3-1.5"/><path d="m15.5 10.5 6-3.5v10l-3-1.7"/>',
  phone: '<path d="M21 15.5v3a2 2 0 0 1-2.2 2A19 19 0 0 1 3.5 5.2 2 2 0 0 1 5.5 3h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L9.5 10.8a16 16 0 0 0 3.7 3.7l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" transform="rotate(135 12 12)"/>',
  repeat: '<path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 11V9.5A3.5 3.5 0 0 1 7 6h13.5"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 13v1.5A3.5 3.5 0 0 1 17 18H3.5"/>',
  bulb: '<path d="M9 18h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-4 11.6c.6.5 1 1.2 1 2V16h6v-.1c0-.8.4-1.5 1-2A6.5 6.5 0 0 0 12 2.5z"/>',
  skip: '<path d="m5 5 10 7-10 7z"/><path d="M19 5v14"/>',
  keyboard: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6.5 9.5h1M10.5 9.5h1M14.5 9.5h1M17.5 9.5h.5M6.5 13h.5M9.5 13h5M17.5 13h.5M8 16h8"/>',
  cc: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10.5 10.2a2.5 2.5 0 1 0 0 3.6M17 10.2a2.5 2.5 0 1 0 0 3.6"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.5M3.5 12h.5M3.5 18h.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
  bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4.5M9 13h.01M15 13h.01M9.5 16h5"/><circle cx="12" cy="3.5" r="1"/><path d="M2 12.5v3M22 12.5v3"/>',
  car: '<path d="M5 16.5V12l2-5h10l2 5v4.5"/><path d="M3.5 16.5h17v2.5H3.5z"/><circle cx="7.5" cy="13.5" r="1"/><circle cx="16.5" cy="13.5" r="1"/><path d="M6 19v2M18 19v2"/>',
  dna: '<path d="M7 3c0 4.5 10 6.5 10 10.5S7 17.5 7 21M17 3c0 4.5-10 6.5-10 10.5S17 17.5 17 21"/><path d="M8.5 6.5h7M9.5 10h5M9.5 14h5M8.5 17.5h7"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16l3.5-4 3 2.5L20 8"/><circle cx="20" cy="8" r="1"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1M16 3h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5M10 10.5v6M14 10.5v6"/>',
  download: '<path d="M12 3.5v12M7 10.5l5 5 5-5M4 20.5h16"/>',
  printer: '<path d="M7 9V3.5h10V9"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  send: '<path d="M21 3 10 14"/><path d="M21 3 14.5 21l-4.5-7-7-4.5z"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V8H16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flame: '<path d="M12 21.5c4 0 7-2.8 7-6.8 0-4.2-3.4-6.2-4.6-10.2-2.4 1.6-3 4-2.9 6-1.3-.8-2-2.3-2-3.7C7 8.6 5 11.4 5 14.7c0 4 3 6.8 7 6.8z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  trend: '<path d="M3 17.5 9 11.5l4 4 8-8"/><path d="M15 7.5h6v6"/>',
  layers: '<path d="m12 3 9.5 5L12 13 2.5 8z"/><path d="m2.5 13 9.5 5 9.5-5"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V4.5h6V7M3 12.5h18"/>',
  eye: '<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.5 11.5 9-9M17 6l3 3M14.5 8.5l2 2"/>',
  wave: '<path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 10.5v3"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM18 14h2.5M14 18v2.5"/>',
  share: '<path d="M12 3.5v11M8 7l4-3.5L16 7"/><path d="M8.5 10.5H7A2.5 2.5 0 0 0 4.5 13v5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-5a2.5 2.5 0 0 0-2.5-2.5h-1.5"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  phone2: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6.5 7S5 18.5 4 16l-1.5-3.5a1.5 1.5 0 0 1 2.6-1.4L8 14"/>',
};

export function icon(name, cls = "") {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("fill", "none");
  s.setAttribute("stroke", "currentColor");
  s.setAttribute("stroke-width", "1.8");
  s.setAttribute("stroke-linecap", "round");
  s.setAttribute("stroke-linejoin", "round");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("width", "18");
  s.setAttribute("height", "18");
  if (cls) s.setAttribute("class", cls);
  s.innerHTML = P[name] || P.info;
  return s;
}

export function hydrateIcons(root = document) {
  $$("i[data-icon]", root).forEach((i) => i.replaceWith(icon(i.dataset.icon)));
}

export function toast(msg, kind = "") {
  const t = h("div", { class: `toast ${kind}` }, msg);
  $("#toasts").append(t);
  const ms = kind === "warn" || kind === "err" ? 7000 : 3600;
  setTimeout(() => { t.style.opacity = "0"; t.style.transition = "opacity .3s"; }, ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function modal({ title, body, actions = [] }) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") close(null); };
    const back = h("div", { class: "modal-back", onclick: (e) => { if (e.target === back) close(null); } },
      h("div", { class: "modal", role: "dialog", "aria-modal": "true" },
        h("h2", {}, title),
        typeof body === "string" ? h("p", { class: "muted" }, body) : body,
        h("div", { class: "actions" }, actions.map((a) =>
          h("button", { class: `btn ${a.cls || ""}`, onclick: () => close(a.value) }, a.label)))));
    document.addEventListener("keydown", onKey);
    document.body.append(back);
    back.querySelector(".actions .btn:last-child")?.focus();
  });
}

export const confirmBox = (title, body, ok = "Confirm", cls = "btn-primary") =>
  modal({ title, body, actions: [{ label: "Cancel", value: false, cls: "btn-ghost" }, { label: ok, value: true, cls }] });

export function avatar(p, size = "") {
  return h("div", { class: `avatar ${size}`, style: `--h:${p?.hue ?? 28}`, title: p?.name || "" }, p?.initials || "?");
}

export function scoreClass(v, max = 100) {
  if (v === null || v === undefined) return "s-na";
  const r = v / max;
  return r >= 0.68 ? "s-hi" : r >= 0.5 ? "s-mid" : "s-lo";
}

export function verdictClass(v) {
  return { "Strong Hire": "v-strong", "Hire": "v-hire", "Lean Hire": "v-lean", "Lean No Hire": "v-leanno", "No Hire": "v-no" }[v] || "v-lean";
}

export function fmtDate(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  const today = new Date();
  const diff = Math.floor((today.setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: diff > 300 ? "numeric" : undefined }) + `, ${time}`;
}

export function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

export function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
}

export function download(name, text, type = "text/plain") {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

export function seg(options, value, onChange) {
  const wrap = h("div", { class: "seg", role: "radiogroup" });
  const render = () => {
    wrap.replaceChildren(...options.map(([v, label]) => h("button", {
      type: "button", class: v === value ? "on" : "", role: "radio", "aria-checked": String(v === value),
      onclick: () => { value = v; render(); onChange(v); },
    }, label)));
  };
  render();
  return wrap;
}

export function toggle(checked, onChange, label) {
  const inp = h("input", { type: "checkbox", onchange: (e) => onChange(e.target.checked) });
  inp.checked = !!checked;
  return h("label", { class: "row", style: "cursor:pointer" }, h("span", { class: "toggle" }, inp, h("span")),
    label ? h("span", {}, label) : null);
}

export const DOMAIN_ICON = { embedded: "chip", robotics: "bot", adas: "car", bio: "dna", datasci: "chart", software: "braces" };
export const ROUND_ICON = { screening: "phone", tech1: "layers", tech2: "target", coding: "code", managerial: "briefcase", hr: "user" };

/** Searchable company field: type a name, pick a real company for this field, or keep any name you typed.
 *  onPick(name, entry|null) fires on a pick (entry from the directory) and on free typing (entry null). */
export function companyPicker({ id, domain, value = "", placeholder = "", search, typeTitle, onPick }) {
  const list = h("div", { class: "cpick-list", role: "listbox", hidden: true });
  let items = [], active = -1;
  const input = h("input", { id, class: "input", autocomplete: "off", placeholder, value, role: "combobox", "aria-expanded": "false",
    oninput: () => { onPick(input.value, null); open(); },
    onfocus: () => open(),
    onblur: () => setTimeout(close, 150),
    onkeydown: (e) => {
      if (list.hidden) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; paint(); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
      else if (e.key === "Escape") close();
    } });
  function pick(c) { input.value = c.name; onPick(c.name, c); close(); }
  function open() { items = search(input.value, domain); active = -1; paint(); list.hidden = !items.length; input.setAttribute("aria-expanded", String(!list.hidden)); }
  function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); }
  function paint() {
    list.replaceChildren(...items.map((c, i) => h("div", { class: `cpick-item ${i === active ? "on" : ""}`, role: "option",
      onmousedown: (e) => { e.preventDefault(); pick(c); } },
      h("b", {}, c.name), h("span", {}, `${typeTitle(c.type)} · ${c.cities}`))));
  }
  return h("div", { class: "cpick" }, input, list);
}
