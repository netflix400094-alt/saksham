// Settings and profile, stored on this device.
import * as db from "./db.js";
import { clone } from "./util.js";

export const DEFAULT_SETTINGS = {
  // "auto" picks the first provider that has a key: claude, groq, gemini, openai; else offline.
  provider: "auto",
  groq_key: "",
  groq_model: "",              // empty = best available, with automatic fallback
  anthropic_key: "",
  claude_model: "claude-opus-5-5",
  claude_effort: "low",        // low keeps the interviewer quick to reply
  gemini_key: "",
  gemini_model: "gemini-2.5-flash",
  openai_key: "",
  openai_base: "",             // any OpenAI-compatible endpoint (OpenRouter, LM Studio, Ollama ...)
  openai_model: "",
  stt_mode: "auto",            // auto (Whisper if a Groq key is set) | browser | whisper
  silence_ms: 2600,
  speech_rate: 1.0,
  voice_male: "",
  voice_female: "",
  tts_engine: "auto",          // auto (Sarvam if its key is set, else this device) | device | sarvam | groq
  sarvam_key: "",
  sarvam_voice_male: "",       // empty = Sarvam's recommended English (India) voice
  sarvam_voice_female: "",
  groq_voice_male: "",
  groq_voice_female: "",
  show_transcript: true,
  camera: false,
};
export const SECRET_FIELDS = ["groq_key", "anthropic_key", "gemini_key", "openai_key", "sarvam_key"];

export const DEFAULT_PROFILE = {
  name: "", experience_years: 2, current_role: "", current_company: "", current_ctc_lpa: "", expected_ctc_lpa: "",
  notice_days: 90, location: "", target_roles: [], education: "", skills: "", resume_text: "", resume_file: "",
  resume_uploaded: null, projects: [], projects_backup: [],
  experience: [],      // from the uploaded resume: company, role, from, to, highlights
  achievements: [],
  probe_points: [],    // what a sharp panel would cross-question on this resume
};

let sCache = null;
let pCache = null;

export async function loadSettings() {
  if (!sCache) sCache = { ...clone(DEFAULT_SETTINGS), ...((await db.get("kv", "settings")) || {}) };
  return clone(sCache);
}
/** Synchronous view once loaded (the engine reads it often). */
export const settingsNow = () => clone(sCache || DEFAULT_SETTINGS);

export async function saveSettings(update) {
  const cur = await loadSettings();
  for (const [k, v] of Object.entries(update || {})) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    if (SECRET_FIELDS.includes(k) && typeof v === "string" && v.startsWith("••")) continue; // masked echo: keep the key
    cur[k] = typeof v === "string" && SECRET_FIELDS.includes(k) ? v.trim() : v;
  }
  sCache = cur;
  await db.put("kv", cur, "settings");
  return clone(cur);
}

export function publicSettings(s) {
  const out = clone(s);
  for (const k of SECRET_FIELDS) {
    const v = out[k] || "";
    out[k] = v ? "••••" + v.slice(-4) : "";
    out[k + "_set"] = !!v;
  }
  return out;
}

export async function loadProfile() {
  if (!pCache) pCache = { ...clone(DEFAULT_PROFILE), ...((await db.get("kv", "profile")) || {}) };
  return clone(pCache);
}

export async function saveProfile(update) {
  const cur = await loadProfile();
  for (const [k, v] of Object.entries(update || {})) if (k in DEFAULT_PROFILE) cur[k] = v;
  pCache = cur;
  await db.put("kv", cur, "profile");
  return clone(cur);
}

export function forget() { sCache = null; pCache = null; }
