// Interview sessions and loops, kept in IndexedDB with an in-memory cache.
import * as db from "./db.js";
import { now } from "./util.js";

const cache = new Map();

const strip = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith("_")));

export async function save(s) {
  s.updated = now();
  cache.set(s.id, s);
  await db.put("sessions", strip(s));
}

export async function load(id) {
  if (cache.has(id)) return cache.get(id);
  const s = await db.get("sessions", id);
  if (!s) { const e = new Error("Interview not found"); e.code = 404; throw e; }
  cache.set(id, s);
  return s;
}

export async function remove(id) { cache.delete(id); await db.del("sessions", id); }

export async function allSessions() {
  const rows = await db.all("sessions");
  return rows.map((r) => cache.get(r.id) || r);
}

export function row(s) {
  const r = s.report || {};
  return {
    id: s.id, created: s.created, updated: s.updated, status: s.status, config: s.config || {},
    persona: s.persona?.name, company_name: s.company_name,
    turns: (s.transcript || []).filter((t) => t.role === "candidate").length,
    overall: r.overall ?? null, verdict: r.verdict ?? null, headline: r.headline ?? null,
    duration_min: s.created ? Math.round(((s.ended_at || s.updated || 0) - (s.clock0 || s.created)) / 6) / 10 : null,
    topic_scores: r.topic_scores || {},
  };
}

export async function listSessions() {
  return (await allSessions()).map(row).sort((a, b) => (b.created || 0) - (a.created || 0));
}

// ------------------------------------------------------------------ loops

export async function saveLoop(loop) { loop.updated = now(); await db.put("loops", loop); }
export async function loadLoop(id) {
  const l = await db.get("loops", id);
  if (!l) { const e = new Error("Interview loop not found"); e.code = 404; throw e; }
  return l;
}
export async function removeLoop(id) { await db.del("loops", id); }
export async function allLoops() { return (await db.all("loops")).sort((a, b) => (b.created || 0) - (a.created || 0)); }

/** Serialise work on one session (a turn and an end must not interleave). */
const chains = new Map();
export function locked(id, fn) {
  const prev = chains.get(id) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  chains.set(id, next);
  next.catch(() => {}).finally(() => { if (chains.get(id) === next) chains.delete(id); });
  return next;
}
