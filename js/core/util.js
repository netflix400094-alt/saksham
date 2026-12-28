// Small shared helpers for the in-browser engine.

export const now = () => Date.now() / 1000;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

export class AppError extends Error {
  constructor(msg, code = 0, retry = false) { super(msg); this.code = code; this.retry = retry; }
}

/** Seedable PRNG (mulberry32): rng() -> [0, 1). */
export function makeRng(seed) {
  let a = (seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.choice = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  return rng;
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
/** Ids like the old server's: 261227-153012-ab12 */
export function newId(prefix = "") {
  const d = new Date();
  const hex = Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0");
  return `${prefix}${pad(d.getFullYear() % 100)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${hex}`;
}

export function tod() {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}

/** First name, without honorifics such as 'Dr.'. */
export function first(name) {
  const parts = String(name || "").split(/\s+/).filter((w) => w && !["dr", "mr", "ms", "mrs", "prof"].includes(w.replace(/\.$/, "").toLowerCase()));
  return parts[0] || "";
}

/** Python-style %g for lakhs: 12 -> "12", 12.5 -> "12.5". */
export const g = (x) => String(+(+x).toFixed(2));

export const words = (t) => (String(t || "").match(/\w+/g) || []).length;

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
