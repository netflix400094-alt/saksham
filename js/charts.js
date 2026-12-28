// Tiny SVG charts: score ring, radar, trend line.
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function scoreColor(v, max = 100) {
  const r = v / max;
  return r >= 0.68 ? "#34d399" : r >= 0.5 ? "#f5a524" : "#f87171";
}

export function ring(value, size = 170, stroke = 14) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const svg = el("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size });
  svg.append(el("circle", { cx: size / 2, cy: size / 2, r, fill: "none", stroke: "#1b2433", "stroke-width": stroke }));
  const arc = el("circle", {
    cx: size / 2, cy: size / 2, r, fill: "none", stroke: scoreColor(value), "stroke-width": stroke,
    "stroke-linecap": "round", "stroke-dasharray": `${c} ${c}`, "stroke-dashoffset": c,
    transform: `rotate(-90 ${size / 2} ${size / 2})`, style: "transition: stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)",
  });
  svg.append(arc);
  requestAnimationFrame(() => requestAnimationFrame(() => arc.setAttribute("stroke-dashoffset", c * (1 - Math.max(0, Math.min(100, value)) / 100))));
  return svg;
}

export function radar(items, size = 300) {
  // items: [{name, score (0-10)}]
  const n = items.length;
  const padX = 62;
  const svg = el("svg", { viewBox: `${-padX} 0 ${size + 2 * padX} ${size}`, width: "100%", style: `max-width:${size + 2 * padX}px` });
  if (n < 3) return svg;
  const cx = size / 2, cy = size / 2, R = size / 2 - 40;
  const pt = (i, f) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f];
  };
  for (const f of [0.25, 0.5, 0.75, 1]) {
    svg.append(el("polygon", { points: items.map((_, i) => pt(i, f).join(",")).join(" "), fill: "none", stroke: "#222c3d", "stroke-width": 1 }));
  }
  items.forEach((_, i) => { const [x, y] = pt(i, 1); svg.append(el("line", { x1: cx, y1: cy, x2: x, y2: y, stroke: "#222c3d" })); });
  const poly = items.map((it, i) => pt(i, Math.max(0.03, (it.score || 0) / 10)).join(",")).join(" ");
  svg.append(el("polygon", { points: poly, fill: "rgba(245,165,36,.18)", stroke: "#f5a524", "stroke-width": 2, "stroke-linejoin": "round" }));
  items.forEach((it, i) => {
    const [x, y] = pt(i, Math.max(0.03, (it.score || 0) / 10));
    svg.append(el("circle", { cx: x, cy: y, r: 3.5, fill: "#f5a524" }));
    const [lx, ly] = pt(i, 1.2);
    const t = el("text", {
      x: lx, y: ly, fill: "#b6bfcd", "font-size": 13, "text-anchor": Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end",
      "dominant-baseline": "middle", "font-family": "Segoe UI, system-ui, sans-serif",
    });
    const words = it.name.split(" ");
    const lines = [];
    for (const w of words) {
      if (lines.length && (lines[lines.length - 1] + " " + w).length <= 16) lines[lines.length - 1] += " " + w;
      else lines.push(w);
    }
    lines.slice(0, 2).forEach((ln, j) => {
      const ts = el("tspan", { x: lx, dy: j === 0 ? (lines.length > 1 ? -7 : 0) : 15 });
      ts.textContent = ln;
      t.append(ts);
    });
    svg.append(t);
  });
  return svg;
}

export function trendLine(points, { width = 560, height = 150 } = {}) {
  // points: [{v (0-100), label}]
  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, width: "100%", preserveAspectRatio: "none", style: "display:block" });
  const pad = { l: 30, r: 10, t: 12, b: 22 };
  const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  for (const g of [0, 50, 100]) {
    const y = pad.t + H - (g / 100) * H;
    svg.append(el("line", { x1: pad.l, x2: width - pad.r, y1: y, y2: y, stroke: "#1e2737", "stroke-dasharray": g === 0 ? "" : "3 4" }));
    const t = el("text", { x: pad.l - 8, y: y + 4, fill: "#5d687b", "font-size": 10.5, "text-anchor": "end" });
    t.textContent = g;
    svg.append(t);
  }
  if (!points.length) return svg;
  const x = (i) => pad.l + (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v) => pad.t + H - (v / 100) * H;
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.v)}`).join(" ");
  const grad = el("linearGradient", { id: "tl-g", x1: 0, x2: 0, y1: 0, y2: 1 });
  grad.append(el("stop", { offset: "0", "stop-color": "#f5a524", "stop-opacity": ".28" }), el("stop", { offset: "1", "stop-color": "#f5a524", "stop-opacity": "0" }));
  const defs = el("defs"); defs.append(grad); svg.append(defs);
  if (points.length > 1) svg.append(el("path", { d: `${d} L${x(points.length - 1)},${pad.t + H} L${x(0)},${pad.t + H} Z`, fill: "url(#tl-g)" }));
  svg.append(el("path", { d, fill: "none", stroke: "#f5a524", "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }));
  points.forEach((p, i) => {
    const c = el("circle", { cx: x(i), cy: y(p.v), r: 4, fill: "#0a0e15", stroke: scoreColor(p.v), "stroke-width": 2.2 });
    const tt = el("title"); tt.textContent = `${p.label}: ${p.v}`; c.append(tt);
    svg.append(c);
  });
  return svg;
}
