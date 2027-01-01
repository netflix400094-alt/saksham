// The app's data layer. Everything runs on this device: the interviewer engine, question banks, storage
// (IndexedDB) and the report. Only AI calls leave the device, straight to the provider the user configured.
// The method names and reply shapes match the old server API, so the screens did not have to change.
import * as db from "./core/db.js";
import * as store from "./core/store.js";
import * as loopsCore from "./core/loops.js";
import * as resume from "./core/resume.js";
import { allQuestions, loadBanks, topics } from "./core/bank.js";
import { DOMAINS, catalog, familyOf } from "./core/catalog.js";
import { createSession, endSession, joinCall, progress, publicSession, start, turn } from "./core/engine.js";
import { PROVIDER_LABELS, activeProvider, availableProviders, chatJson, testProvider, transcribe, whisperAvailable } from "./core/llm.js";
import { buildReport } from "./core/report.js";
import { SECRET_FIELDS, forget, loadProfile, loadSettings, publicSettings, saveProfile, saveSettings } from "./core/settings.js";
import { escapeRe, now } from "./core/util.js";

export const VERSION = "3.2.0";

// ------------------------------------------------------------------ start-up

let readyP = null;
function ready() {
  readyP ||= (async () => {
    db.persist();
    await Promise.all([loadSettings(), loadProfile(), loadBanks()]);
    await importLegacy();
  })();
  return readyP;
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

/** First start on the PC: bring over the profile, key and interviews saved by the old server version. */
async function importLegacy() {
  if (!LOCAL || (await db.get("kv", "legacy_imported"))) return;
  try {
    const r = await fetch(new URL("../legacy-export.json", import.meta.url), { cache: "no-store" });
    if (!r.ok) { if (r.status === 404) await db.put("kv", now(), "legacy_imported"); return; } // nothing to bring over
    const data = await r.json();
    await importData(data, { keepExisting: true });
    await db.put("kv", now(), "legacy_imported");
  } catch { /* no legacy data: fine */ }
}

const wrap = (fn) => async (...a) => { await ready(); return fn(...a); };

// ------------------------------------------------------------------ helpers

async function sessionOr404(id) {
  try { return await store.load(id); }
  catch { throw new Error("Interview not found. It may have been deleted, or it was taken on another device."); }
}

async function stats() {
  const rows = (await store.listSessions()).filter((r) => r.overall != null);
  const topic = {}, byDomain = {};
  for (const r of rows) {
    (byDomain[r.config.domain || "?"] ||= []).push(r.overall);
    for (const [t, v] of Object.entries(r.topic_scores || {})) (topic[t] ||= []).push(v);
  }
  const day = (t) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  const days = [...new Set(rows.filter((r) => r.created).map((r) => day(r.created)))].sort((a, b) => (a < b ? 1 : -1));
  const daySet = new Set(days);
  let streak = 0, cur = now();
  if (!daySet.has(day(cur))) cur -= 86400; // today not practised yet: the streak can still continue from yesterday
  while (daySet.has(day(cur))) { streak++; cur -= 86400; }
  const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const weak = Object.entries(topic).map(([t, v]) => [t, avg(v), v.length]).sort((a, b) => a[1] - b[1]);
  return {
    count: rows.length, avg: rows.length ? Math.round(avg(rows.map((r) => r.overall))) : null,
    best: rows.length ? Math.max(...rows.map((r) => r.overall)) : null, streak,
    trend: [...rows].sort((a, b) => (a.created || 0) - (b.created || 0)).slice(-20).map((r) => ({ id: r.id, created: r.created, overall: r.overall, domain: r.config.domain, round: r.config.round })),
    by_domain: Object.fromEntries(Object.entries(byDomain).map(([d, v]) => [d, Math.round(avg(v))])),
    weak_topics: weak.slice(0, 8).map(([t, s, n]) => ({ topic: t, score: Math.round(s * 10) / 10, n })),
    strong_topics: [...weak].reverse().slice(0, 5).filter(([, s]) => s >= 6.5).map(([t, s, n]) => ({ topic: t, score: Math.round(s * 10) / 10, n })),
  };
}

async function meta() {
  const s = await loadSettings();
  const p = await loadProfile();
  return {
    version: VERSION, ...catalog(),
    topics: Object.fromEntries(Object.keys(DOMAINS).map((d) => [d, topics(d)])),
    bank_counts: Object.fromEntries([...Object.keys(DOMAINS), "common"].map((d) => [d, allQuestions(d).length])),
    bank_total: allQuestions().length, // the domains share the coding questions: count each once
    provider: activeProvider(s), providers: availableProviders(s), provider_labels: PROVIDER_LABELS,
    profile_ready: !!p.name, whisper: whisperAvailable(s),
  };
}

async function processResumeText(text, filename) {
  const profile = await loadProfile();
  let x = {}, note = "";
  if (activeProvider() !== "offline") {
    try { x = await resume.structure(text); }
    catch (e) { note = `Saved the resume text, but the AI couldn't structure it (${e.message}). The panel still reads it.`; }
  } else note = "Saved the resume text. Add an AI key in Settings so your projects and experience are picked out automatically.";
  await saveProfile(resume.mergeIntoProfile(profile, x, text, filename.slice(0, 120)));
  return { profile: await loadProfile(), extracted: !!Object.keys(x).length, note, chars: text.length };
}

// ------------------------------------------------------------------ backup / transfer

/** Everything on this device as one JSON file (keys only if asked: the file is then a secret). */
export async function exportData({ includeKeys = false } = {}) {
  await ready();
  const settings = await loadSettings();
  if (!includeKeys) for (const k of SECRET_FIELDS) settings[k] = "";
  return { app: "saksham", version: VERSION, exported: now(), settings, profile: await loadProfile(),
    sessions: await store.allSessions(), loops: await store.allLoops() };
}

export async function importData(data, { keepExisting = false } = {}) {
  if (!data || typeof data !== "object" || (data.app && data.app !== "saksham")) throw new Error("That file is not a Saksham backup.");
  let added = 0;
  const have = new Set((await db.all("sessions")).map((s) => s.id));
  for (const s of data.sessions || []) {
    if (!s?.id || !Array.isArray(s.plan) || (keepExisting && have.has(s.id))) continue;
    await db.put("sessions", s); added++;
  }
  for (const l of data.loops || []) if (l?.id && Array.isArray(l.steps)) {
    l.steps = l.steps.filter((st) => st.round !== "oa"); // the online test no longer exists
    if (!l.steps.length) continue;
    l.current = Math.min(l.current || 0, l.steps.length - 1);
    await db.put("loops", l);
  }
  if (data.settings && typeof data.settings === "object") {
    const cur = await loadSettings();
    const upd = {};
    for (const [k, v] of Object.entries(data.settings)) {
      if (SECRET_FIELDS.includes(k)) { if (v && !String(v).startsWith("••") && !cur[k]) upd[k] = v; }
      else if (!keepExisting || cur[k] === undefined) upd[k] = v;
    }
    if (data.settings.provider && !keepExisting) upd.provider = data.settings.provider;
    await saveSettings(upd);
  }
  if (data.profile && typeof data.profile === "object") {
    const cur = await loadProfile();
    if (!keepExisting || !cur.name) await saveProfile(data.profile);
  }
  forget();
  await Promise.all([loadSettings(), loadProfile()]);
  window.dispatchEvent(new Event("engine-changed"));
  return { sessions: added };
}

export async function wipeAll() {
  for (const st of ["sessions", "loops", "kv"]) await db.clear(st);
  await db.put("kv", now(), "legacy_imported"); // don't bring the old version's data back after an erase
  forget();
  localStorage.removeItem("saksham.prefs");
}

// ------------------------------------------------------------------ the API

let metaCache = null;
export const api = {
  meta: wrap(async (fresh = false) => (metaCache && !fresh ? metaCache : (metaCache = await meta()))),
  profile: wrap(() => loadProfile()),
  saveProfile: wrap(async (p) => { const out = await saveProfile(p); metaCache = null; return out; }),
  extractProfile: wrap(async (text) => {
    text = String(text || "").trim();
    if (text.length < 80) throw new Error("Paste the full resume text first.");
    if (activeProvider() === "offline") throw new Error("Reading the resume into fields needs an AI key in Settings.");
    return resume.structure(text);
  }),
  saveResumeText: wrap(async (text) => {
    text = String(text || "").trim();
    if (text.length < 80) throw new Error("Paste the full resume text first.");
    return processResumeText(text.slice(0, 20000), "pasted resume");
  }),
  uploadResume: wrap(async (file) => {
    let text;
    try { text = await resume.extractText(file); }
    catch (e) { throw new Error(e.message); }
    return processResumeText(text, file.name || "resume");
  }),
  settings: wrap(async () => publicSettings(await loadSettings())),
  saveSettings: wrap(async (s) => { await saveSettings(s); metaCache = null; return publicSettings(await loadSettings()); }),
  testProvider: wrap((provider) => testProvider(provider || activeProvider())),

  createSession: wrap(async (cfg) => {
    const s = await createSession(cfg || {});
    const reply = await start(s);
    return { session: publicSession(s), reply };
  }),
  sessions: wrap(() => store.listSessions()),
  session: wrap(async (id) => publicSession(await sessionOr404(id))),
  deleteSession: wrap(async (id) => { await store.remove(id); return { ok: true }; }),
  join: wrap((id) => store.locked(id, async () => {
    const s = await sessionOr404(id);
    const before = s.clock0;
    joinCall(s);
    if (s.clock0 !== before) await store.save(s);
    return { clock0: s.clock0 || s.created, progress: s.status === "active" ? progress(s) : null };
  })),
  turn: wrap((id, body) => store.locked(id, async () => {
    const s = await sessionOr404(id);
    return turn(s, body.text || "", body.code || "", body.action || "", body.meta || {});
  })),
  end: wrap((id, regenerate = false) => store.locked(id, async () => {
    const s = await sessionOr404(id);
    await endSession(s, buildReport, regenerate);
    await loopsCore.onRoundEnd(s);
    return publicSession(s);
  })),
  bank: wrap(async (domain) => (domain ? allQuestions(domain) : allQuestions()).map((q) =>
    Object.fromEntries(["id", "domain", "topic", "lv", "d", "type", "q", "code", "kp", "fu", "ans"].map((k) => [k, q[k] ?? null])))),
  stats: wrap(stats),
  stt: wrap(async (blob, domain = "") => {
    if (!blob || blob.size < 1200) return { text: "" };
    const name = ((await loadProfile()).name || "").trim();
    let text = await transcribe(blob, name ? `My name is ${name}` : "", familyOf(domain));
    for (const part of name.split(/\s+/)) if (part.length >= 3) text = text.replace(new RegExp(`\\b${escapeRe(part)}\\b`, "gi"), part);
    return { text };
  }),

  createLoop: wrap(async (body) => {
    const cfg = Object.fromEntries(["domain", "company", "custom_company", "role", "level", "jd", "pressure", "difficulty"].filter((k) => body[k] != null).map((k) => [k, body[k]]));
    const loop = await loopsCore.create(cfg);
    const s = await createSession(loopsCore.sessionConfig(loop));
    await start(s);
    loop.company_name = s.company_name;
    loop.candidate = s.candidate.name;
    await loopsCore.attach(loop, s.id);
    return { loop: await loopsCore.publicLoop(loop), session: publicSession(s) };
  }),
  loops: wrap(async () => Promise.all((await store.allLoops()).map(loopsCore.publicLoop))),
  loop: wrap(async (id) => loopsCore.publicLoop(await store.loadLoop(id))),
  nextRound: wrap(async (id, practice = false) => {
    const loop = await loopsCore.advance(await store.loadLoop(id), practice);
    const s = await createSession(loopsCore.sessionConfig(loop));
    await start(s);
    await loopsCore.attach(loop, s.id);
    return { loop: await loopsCore.publicLoop(loop), session: publicSession(s) };
  }),
  deleteLoop: wrap(async (id) => {
    await store.loadLoop(id);
    await store.removeLoop(id); // the rounds' reports stay in History
    return { ok: true };
  }),
  // a one-off AI call for small helpers (e.g. the coach's notes)
  ask: wrap((system, user, opts) => chatJson(system, user, opts)),
};
