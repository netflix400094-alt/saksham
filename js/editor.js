// A small code editor: a textarea over a syntax-highlighted copy of the text, line numbers, Tab / auto-indent.
// The shared coding pad in live rounds (like a shared doc: the interviewer reads it, nothing is compiled).
import { h } from "./ui.js";

const KW = {
  c: "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t",
  cpp: "auto break case char const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public return short signed sizeof static static_cast struct switch template this throw true try typedef typename union unsigned using virtual void volatile while bool class override final string vector map set queue deque array pair std cout cin endl uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t",
  python: "and as assert break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield print len range int str list dict set tuple self",
  java: "abstract boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch synchronized this throw throws try void volatile while true false var String List ArrayList Map HashMap Set HashSet Integer System out println",
  r: "if else repeat while function for in next break TRUE FALSE NULL Inf NaN NA library require return c list data.frame vector matrix apply sapply lapply print paste",
  sql: "select from where group by order having join inner left right full outer on as and or not in is null like between distinct count sum avg min max over partition row_number rank dense_rank lag lead with case when then else end limit union all insert update delete create table values desc asc",
};
const KWSET = Object.fromEntries(Object.entries(KW).map(([k, v]) => [k, new Set(k === "sql" ? [...v.split(" "), ...v.toUpperCase().split(" ")] : v.split(" "))]));

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Turn code into highlighted HTML (comments, strings, preprocessor lines, numbers, keywords). */
export function highlight(code, lang = "c") {
  const py = lang === "python" || lang === "r" || lang === "sql"; // no preprocessor lines
  const re = lang === "sql"
    ? /(--.*)|('(?:''|[^'\n])*'|"(?:[^"\n])*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g
    : py
    ? /(#.*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b)|([A-Za-z_]\w*)/g
    : /(\/\/.*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#[ \t]*\w+)|(\b(?:0[xX][0-9a-fA-F]+[uUlL]*|\d+(?:\.\d+)?[uUlLfF]*)\b)|([A-Za-z_]\w*)/gm;
  const kws = KWSET[lang] || KWSET.c;
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const t = esc(m[0]);
    if (m[1]) out += `<span class="tk-c">${t}</span>`;
    else if (m[2]) out += `<span class="tk-s">${t}</span>`;
    else if (py ? false : m[3]) out += `<span class="tk-p">${t}</span>`;
    else if (py ? m[3] : m[4]) out += `<span class="tk-n">${t}</span>`;
    else {
      const w = m[0];
      const next = code.slice(re.lastIndex).match(/^\s*\(/);
      out += kws.has(w) ? `<span class="tk-k">${t}</span>` : next ? `<span class="tk-f">${t}</span>` : t;
    }
    last = re.lastIndex;
    if (m[0] === "") re.lastIndex++;
  }
  return out + esc(code.slice(last));
}

/**
 * codeEditor({ value, lang, onChange, onPaste, onSubmit, placeholder, readOnly })
 * returns { el, getValue(), setValue(v), setLang(l), focus() }
 */
export function codeEditor(opts = {}) {
  let lang = opts.lang || "c";
  const ta = h("textarea", { class: "ed-src", spellcheck: "false", autocapitalize: "off", autocomplete: "off",
    "aria-label": opts.label || "Code editor", placeholder: opts.placeholder || "" });
  ta.value = opts.value || "";
  if (opts.readOnly) ta.readOnly = true;
  const code = h("code");
  const hl = h("pre", { class: "ed-hl", "aria-hidden": "true" }, code);
  const ln = h("div", { class: "ed-ln", "aria-hidden": "true" });
  const el = h("div", { class: "ed" }, ln, h("div", { class: "ed-wrap" }, hl, ta));

  const paint = () => {
    code.innerHTML = highlight(ta.value, lang) + "\n ";
    const n = Math.max(1, ta.value.split("\n").length);
    if (ln.childElementCount !== n) ln.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
    sync();
  };
  const sync = () => { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; ln.scrollTop = ta.scrollTop; };
  const changed = () => { paint(); opts.onChange?.(ta.value); };

  ta.addEventListener("input", changed);
  ta.addEventListener("scroll", sync);
  ta.addEventListener("paste", (e) => opts.onPaste?.(e));
  ta.addEventListener("keydown", (e) => {
    e.stopPropagation(); // the page's own shortcuts (Space for the mic, etc.) don't apply while typing code
    if (opts.readOnly) return;
    const s = ta.selectionStart, end = ta.selectionEnd, v = ta.value;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); opts.onSubmit?.(); return; }
    if (e.key === "Tab") {
      e.preventDefault();
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      if (s !== end || e.shiftKey) { // indent / unindent the selected lines
        const block = v.slice(lineStart, end);
        const lines = block.split("\n");
        const out = lines.map((l) => (e.shiftKey ? l.replace(/^( {1,4}|\t)/, "") : "    " + l)).join("\n");
        ta.setRangeText(out, lineStart, end, "select");
      } else ta.setRangeText("    ", s, end, "end");
      changed();
    } else if (e.key === "Enter") {
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const indent = v.slice(lineStart, s).match(/^[ \t]*/)[0];
      const prev = v.slice(lineStart, s).trimEnd();
      const opens = lang === "python" ? prev.endsWith(":") : prev.endsWith("{");
      e.preventDefault();
      if (lang !== "python" && prev.endsWith("{") && v[end] === "}") { // {|} -> block with the cursor inside
        ta.setRangeText(`\n${indent}    \n${indent}`, s, end, "start");
        ta.selectionStart = ta.selectionEnd = s + indent.length + 5;
      } else ta.setRangeText("\n" + indent + (opens ? "    " : ""), s, end, "end");
      changed();
    } else if (e.key === "}" && lang !== "python") { // dedent a closing brace typed on an indent-only line
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const before = v.slice(lineStart, s);
      if (/^ {4,}$/.test(before) && s === end) {
        e.preventDefault();
        ta.setRangeText(before.slice(4) + "}", lineStart, s, "end");
        changed();
      }
    }
  });
  paint();
  return {
    el,
    getValue: () => ta.value,
    setValue: (v) => { ta.value = v; paint(); },
    setLang: (l) => { lang = l; paint(); },
    focus: () => ta.focus(),
    textarea: ta,
  };
}
