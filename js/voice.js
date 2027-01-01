// Voice I/O on every device: the interviewer speaks with the most natural voice available (Sarvam's Indian AI
// voices with a Sarvam key; otherwise the device's best one, e.g. Edge "Prabhat/Neerja Online (Natural)", Android's
// Google en-IN voices, an iPhone's Enhanced voices), the candidate answers through Whisper (via the user's Groq key)
// or the browser's speech recogniser, plus mic level metering.
import { api } from "./api.js";
import { loadSettings } from "./core/settings.js";

const UA = navigator.userAgent;
export const IS_IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);

// ------------------------------------------------------------------ one shared audio context
// iOS and most browsers only start audio after a tap, so the context is created inside the "Join" click.
let ac = null;
function audioCtx() {
  try {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume().catch(() => {});
  } catch { ac = null; }
  return ac;
}

// ------------------------------------------------------------------ text to speech
// Three engines: the device's own voices (free, offline), Sarvam's Indian-English AI voices (needs a Sarvam key) and
// Groq's Orpheus voices (expressive, American; uses the Groq key). Device voices are ranked by how human they sound
// first and by accent second: an old robotic Windows voice with an Indian accent sounds worse than a natural one.
const synth = window.speechSynthesis || null;
const IS_ANDROID = /Android/i.test(UA);
const IS_APPLE = IS_IOS || /Macintosh/.test(UA);
let voices = [];
const voicesReady = new Promise((resolve) => {
  if (!synth) { resolve([]); return; }
  const load = () => { voices = synth.getVoices() || []; if (voices.length) resolve(voices); };
  load();
  synth.addEventListener?.("voiceschanged", load);
  if ("onvoiceschanged" in synth && !synth.addEventListener) synth.onvoiceschanged = load;
  setTimeout(() => resolve(voices), 1800);
});

const MALE = /prabhat|ravi|rishi|madhur|hemant|kunal|aarav|rehaan|prakash|x-en[de]-|david|mark|guy|george|ryan|daniel|thomas|james|william|christopher|eric|roger|brian|oliver|arthur|aaron|fred|andrew|davis|tony|jason|steffan|\bmale\b/i;
const FEMALE = /neerja|heera|swara|kalpana|aashi|ananya|kavya|veena|lekha|isha|sangeeta|x-(ena|enc|ahp|cxx)-|zira|aria|jenny|hazel|susan|samantha|karen|sonia|libby|emma|michelle|natasha|moira|tessa|serena|kate|ava|emily|female/i;

const isIN = (v) => /en[-_]IN/i.test(v.lang);

/** How human a device voice sounds (higher is better). */
export function voiceQuality(v) {
  const n = v.name || "";
  if (/novelty|whisper|bells|bad news|boing|bubbles|cellos|jester|organ|trinoids|zarvox|superstar|wobble|albert|bahh|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i.test(n)) return -50; // joke / toy voices
  if (/natural|neural|online/i.test(n)) return 40;   // Edge's neural voices: "Microsoft Neerja Online (Natural)"
  if (/premium|enhanced/i.test(n)) return 34;         // Apple voices the user downloaded
  if (/siri/i.test(n)) return 32;
  if (IS_ANDROID) return 24;                          // Android's Google voices
  if (/^google/i.test(n)) return 22;                  // Chrome's network voices
  if (/^microsoft /i.test(n)) return 2;               // old built-in Windows voices (Ravi, Heera, David): robotic
  if (IS_APPLE) return 14;                            // compact Apple voices (Rishi, Samantha)
  return 10;
}
const accent = (v) => (isIN(v) ? 8 : /en[-_]GB/i.test(v.lang) ? 3 : 1);
const scoreVoice = (v) => voiceQuality(v) + accent(v);

export async function listVoices() {
  await voicesReady;
  return voices.filter((v) => /^en/i.test(v.lang)).sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

/** True when this device has no human-sounding voice (the Settings page suggests a fix). */
export async function deviceVoicesRobotic() {
  const list = await listVoices();
  return !list.length || voiceQuality(list[0]) < 20;
}

// each interviewer gets their own voice where the device has several, and a slightly different pace
const STYLE = {
  rajesh: { rate: 0.96, n: 0 }, venkatesh: { rate: 1.05, n: 1 }, arjun: { rate: 1.06, n: 2 }, sanjay: { rate: 0.98, n: 1 },
  priya: { rate: 1.0, n: 0 }, kavitha: { rate: 0.97, n: 1 }, sneha: { rate: 1.02, n: 2 }, meera: { rate: 0.99, n: 1 },
};

export async function pickVoice(gender, preferredName = "", persona = "") {
  const list = await listVoices();
  if (preferredName) {
    const v = list.find((x) => x.name === preferredName);
    if (v) return v;
  }
  const want = gender === "female" ? FEMALE : MALE;
  const avoid = gender === "female" ? MALE : FEMALE;
  const isWanted = (v) => want.test(v.name) && !(gender !== "female" && /female/i.test(v.name));
  // pools in order: clearly the right gender, then not clearly the wrong one, then anything
  const pools = [list.filter(isWanted), list.filter((v) => !avoid.test(v.name) || isWanted(v)), list];
  const best = pools.find((p) => p.length) || [];
  if (!best.length) return null;
  // a voice of the right gender that sounds human beats the wrong gender; among those, the best accent
  const top = best.filter((v) => scoreVoice(v) >= scoreVoice(best[0]) - 1);
  return top[(STYLE[persona]?.n || 0) % top.length];
}

/** Make written text sound right when spoken, the way Indian engineers read it aloud. (No look-behind: older iPhones.) */
export function speakable(text) {
  return String(text)
    // big-O before brackets become asides: O(n log n) is said "O of n log n"
    .replace(/\bO\(\s*([^()]{1,20})\s*\)/g, (m, x) => `O of ${x.replace(/\^\s*2/g, " squared").replace(/\*/g, " ")}`)
    .replace(/\s*\(([^()]{1,80})\)\s*/g, ", $1, ")   // spoken asides instead of brackets
    .replace(/\s*;\s*/g, ", ")
    .replace(/,\s*([.?!])/g, "$1")
    .replace(/\be\.g\.,?/gi, "for example,")
    .replace(/\bi\.e\.,?/gi, "that is,")
    .replace(/\betc\./gi, "etcetera")
    .replace(/\bvs\.?(?=\s)/gi, "versus")
    .replace(/\bapprox\./gi, "approximately")
    .replace(/(\d)\s*%/g, "$1 percent")
    .replace(/~\s*(?=\d)/g, "about ")
    .replace(/\bkm\/h\b/gi, "kilometres per hour")
    .replace(/\bm\/s\b/g, "metres per second")
    .replace(/\bI\/O\b/g, "I O")
    .replace(/\b([A-Za-z]{3,})\/([A-Za-z]{3,})\b/g, "$1 or $2")
    .replace(/->/g, " arrow ")
    .replace(/\+\+/g, " plus plus ")
    .replace(/--(?=\w)/g, " minus minus ")
    .replace(/(\w)--/g, "$1 minus minus ")
    .replace(/==/g, " equals equals ")
    .replace(/!=/g, " not equals ")
    .replace(/&&/g, " and ")
    .replace(/\|\|/g, " or ")
    .replace(/<</g, " left shift ")
    .replace(/>>/g, " right shift ")
    .replace(/\*\s*(?=[A-Za-z_(])/g, " star ")
    .replace(/&(?=[A-Za-z_])/g, " address of ")
    .replace(/#define/g, "hash define")
    .replace(/#include/g, "hash include")
    .replace(/\bscRNA-seq\b/gi, "single-cell RNA seq")
    .replace(/\b(RNA|ChIP|ATAC|DNA|Hi-C)-seq\b/gi, "$1 seq")
    .replace(/\bk-mers?\b/gi, (m) => (m.endsWith("s") ? "k mers" : "k mer"))
    .replace(/\bp-values?\b/gi, (m) => (m.endsWith("s") ? "p values" : "p value"))
    .replace(/\bFASTQ\b/g, "fast Q")
    .replace(/\bFASTA\b/g, "fasta")
    .replace(/\bGWAS\b/g, "G WAS")
    .replace(/\bDESeq2\b/g, "DE seq 2")
    .replace(/\bSCTransform\b/g, "S C transform")
    .replace(/\bhg(19|38)\b/gi, "H G $1")
    .replace(/\bGRCh(37|38)\b/g, "G R C H $1")
    .replace(/\bSNPs\b/g, "snips").replace(/\bSNP\b/g, "snip")
    .replace(/\bSNVs?\b/g, (m) => (m.endsWith("s") ? "S N Vs" : "S N V"))
    .replace(/\bt-SNE\b/gi, "T snee")
    .replace(/\bUMAP\b/g, "U map")
    .replace(/\bk-NN\b/gi, "K N N")
    .replace(/\bXGBoost\b/gi, "X G boost")
    .replace(/\bLightGBM\b/gi, "Light G B M")
    .replace(/\bNoSQL\b/gi, "No SQL")
    .replace(/\bBWA-MEM\b/g, "B W A mem")
    .replace(/\bGATK\b/g, "G A T K")
    .replace(/\bscikit-learn\b/gi, "scikit learn")
    .replace(/\bPyTorch\b/g, "Pie torch")
    .replace(/\bNumPy\b/g, "Num pie")
    .replace(/\bLPA\b/g, "L P A")
    .replace(/\bCTC\b/g, "C T C")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split into pieces of at most `max` characters at sentence (then comma) boundaries, merging short sentences. */
export function chunkText(text, max) {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [text];
  const out = [];
  let cur = "";
  const push = (t) => { t = t.trim(); if (t) out.push(t); };
  for (let sn of sentences) {
    sn = sn.trim();
    while (sn.length > max) { // a very long sentence: break at a comma or a space
      let cut = sn.lastIndexOf(", ", max);
      if (cut < max * 0.4) cut = sn.lastIndexOf(" ", max);
      if (cut < 1) cut = max;
      push(cur); cur = "";
      push(sn.slice(0, cut + 1));
      sn = sn.slice(cut + 1).trim();
    }
    if ((cur + " " + sn).trim().length > max) { push(cur); cur = sn; }
    else cur = `${cur} ${sn}`.trim();
  }
  push(cur);
  return out;
}

let unlocked = false;
/** Call inside a tap/click (e.g. "Join now"): unlocks audio and speech on iOS/Android. */
export function unlockAudio() {
  const ctx = audioCtx();
  if (ctx && !unlocked) { // a silent buffer: iOS then lets this page play audio later without a tap
    try { const b = ctx.createBuffer(1, 1, 22050); const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch { /* ignore */ }
  }
  if (synth && !unlocked) {
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      synth.speak(u);
    } catch { /* ignore */ }
  }
  unlocked = true;
}

let speakToken = 0;
let speakingNow = false;
let cloudNodes = [];       // sources playing now (cloud voices)
let outAnalyser = null, outBuf = null;

/** Loudness of the interviewer's voice right now (0..1), for the speaking animation. */
export function voiceLevel() {
  if (!speakingNow) return 0;
  if (cloudNodes.length && outAnalyser) {
    outAnalyser.getFloatTimeDomainData(outBuf);
    let sum = 0;
    for (const x of outBuf) sum += x * x;
    return Math.min(1, Math.sqrt(sum / outBuf.length) * 5);
  }
  return 0.25 + 0.2 * Math.abs(Math.sin(performance.now() / 140)); // device voices can't be metered: a gentle pulse
}

export function stopSpeaking() {
  speakToken++;
  speakingNow = false;
  for (const n of cloudNodes) { try { n.onended = null; n.stop(); } catch { /* ignore */ } }
  cloudNodes = [];
  try { synth?.cancel(); } catch { /* ignore */ }
}

// ---------------------------------------------------------- cloud voices
export const SARVAM_SPEAKERS = ["ratan", "ishita", "aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya", "amit", "dev", "shreya", "varun", "manan", "sumit", "roopa", "kabir", "aayan", "shubh", "ashutosh", "advait", "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay", "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali"];
export const SARVAM_DEFAULT = { male: "ratan", female: "ishita" };   // Sarvam's recommended English (India) voices
export const GROQ_VOICES = { male: ["austin", "daniel", "troy"], female: ["hannah", "diana", "autumn"] };
const GROQ_TTS_MODEL = "canopylabs/orpheus-v1-english";
export const GROQ_TERMS_URL = "https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english";

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

async function fetchCloud(engine, text, voiceId, rate, s) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    if (engine === "sarvam") {
      const r = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST", signal: ctl.signal,
        headers: { "api-subscription-key": s.sarvam_key, "Content-Type": "application/json" },
        body: JSON.stringify({ text, language_code: "en-IN", model: "bulbul:v3", speaker: voiceId, pace: Math.max(0.6, Math.min(1.6, rate)), speech_sample_rate: 24000, output_audio_codec: "mp3" }),
      });
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "Sarvam rejected the key." : r.status === 402 ? "Sarvam credits are used up." : r.status === 429 ? "Sarvam is rate-limiting for a moment." : `Sarvam voice error ${r.status}.`);
      const j = await r.json();
      return (j.audios || []).map(b64ToBytes);
    }
    const r = await fetch("https://api.groq.com/openai/v1/audio/speech", {
      method: "POST", signal: ctl.signal,
      headers: { Authorization: `Bearer ${s.groq_key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: GROQ_TTS_MODEL, voice: voiceId, input: text, response_format: "wav", speed: rate }),
    });
    if (!r.ok) {
      let msg = `Groq voice error ${r.status}.`;
      try { const j = await r.json(); if (j?.error?.code === "model_terms_required") msg = "Groq's voice model needs its terms accepted once (see Settings)."; else if (r.status === 429) msg = "Groq's voice limit is reached for now."; } catch { /* ignore */ }
      throw new Error(msg);
    }
    return [await r.arrayBuffer()];
  } finally { clearTimeout(timer); }
}

const cache = new Map(); // text+voice -> Promise<AudioBuffer[]> (fillers and repeats play instantly)
function cloudClip(engine, text, voiceId, rate, s) {
  const key = `${engine}|${voiceId}|${rate}|${text}`;
  if (cache.has(key)) return cache.get(key);
  const p = fetchCloud(engine, text, voiceId, rate, s).then((bufs) => Promise.all(bufs.map((b) => audioCtx().decodeAudioData(b))));
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return p;
}

/** Which engine speaks: "auto" uses Sarvam when its key is set, else the device. */
export function ttsEngine(s) {
  const e = s?.tts_engine || "auto";
  if (e === "sarvam") return s.sarvam_key ? "sarvam" : "device";
  if (e === "groq") return s.groq_key ? "groq" : "device";
  if (e === "auto") return s?.sarvam_key ? "sarvam" : "device";
  return "device";
}

function cloudVoice(engine, gender, persona, s) {
  if (engine === "sarvam") return (gender === "female" ? s.sarvam_voice_female : s.sarvam_voice_male) || SARVAM_DEFAULT[gender === "female" ? "female" : "male"];
  const pool = GROQ_VOICES[gender === "female" ? "female" : "male"];
  const chosen = gender === "female" ? s.groq_voice_female : s.groq_voice_male;
  return chosen || pool[(STYLE[persona]?.n || 0) % pool.length];
}

let lastCloudError = "";
async function speakCloud(engine, text, { gender, persona, rate, s, token, onStart }) {
  const ctx = audioCtx();
  if (!ctx || !window.fetch) throw new Error("This browser can't play AI voices.");
  if (!outAnalyser) {
    outAnalyser = ctx.createAnalyser(); outAnalyser.fftSize = 512; outBuf = new Float32Array(outAnalyser.fftSize);
    outAnalyser.connect(ctx.destination);
  }
  const voiceId = cloudVoice(engine, gender, persona, s);
  const r = Math.round((STYLE[persona]?.rate || 1) * rate * 100) / 100;
  // the first sentence goes alone so the voice starts quickly; the rest are fetched while it plays
  const pieces = chunkText(text, engine === "groq" ? 190 : 480);
  const [firstS, ...rest] = pieces;
  const parts = engine === "sarvam" && rest.length ? [firstS, rest.join(" ")] : pieces;
  const clips = parts.map((t) => cloudClip(engine, t, voiceId, r, s));
  let at = 0, started = false;
  for (let i = 0; i < clips.length; i++) {
    let bufs;
    try { bufs = await clips[i]; }
    catch (e) { if (i === 0) throw e; lastCloudError = e.message; break; } // later piece failed: stop there
    if (token !== speakToken) return;
    for (const b of bufs) {
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(outAnalyser);
      at = Math.max(at, ctx.currentTime + 0.02);
      src.start(at);
      at += b.duration;
      cloudNodes.push(src);
      if (!started) { started = true; onStart?.(); }
    }
  }
  // wait until the last clip has played (or a stop)
  while (token === speakToken && ctx.currentTime < at) await new Promise((res) => setTimeout(res, 60));
  cloudNodes = [];
}

function speakDeviceOnce(p, voice, rate, pitch, token) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(p);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-IN";
    u.rate = Math.max(0.6, Math.min(1.6, rate));
    u.pitch = pitch;
    let guard = null, hardStop = 0, started = false;
    const done = () => { clearTimeout(guard); u.onend = u.onerror = u.onstart = null; resolve(); };
    u.onend = done;
    u.onerror = done;
    // Safety net in case the engine drops the end event (common on Android and iOS). It must not fire while the
    // voice is still talking (that would open the mic over the interviewer), so it checks the engine first.
    const expected = 1200 + (p.length * 75) / u.rate;
    const check = () => {
      if (token !== speakToken) { done(); return; }
      if (synth.speaking && Date.now() < hardStop) guard = setTimeout(check, 300);
      else done();
    };
    hardStop = Date.now() + 25000 + expected;
    guard = setTimeout(() => { if (!started && !synth.speaking) done(); else check(); }, 9000 + expected);
    u.onstart = () => { started = true; clearTimeout(guard); guard = setTimeout(check, expected + 600); };
    try { synth.speak(u); } catch { done(); }
  });
}

/** Cloud-voice problem to show once (then the device voice carries on). */
export function takeVoiceNotice() { const m = lastCloudError; lastCloudError = ""; return m; }

/** Speak one line. Natural device voices get the whole line in one go (no robotic gaps between sentences); Chrome's
 * network voices, which cut off long utterances, get sentence groups. Resolves when done or stopped. */
export async function speak(text, { gender = "male", voiceName = "", rate = 1, persona = "", engine = null, settings = null, onStart, onEnd } = {}) {
  const token = ++speakToken;
  for (const n of cloudNodes) { try { n.onended = null; n.stop(); } catch { /* ignore */ } }
  cloudNodes = [];
  if (!text) { onEnd?.(); return; }
  const s = settings || (await loadSettings().catch(() => ({})));
  const eng = engine || ttsEngine(s);
  const say = speakable(text);
  if (eng !== "device") {
    try {
      speakingNow = true;
      await speakCloud(eng, say, { gender, persona, rate, s, token, onStart });
      if (token === speakToken) { speakingNow = false; onEnd?.(); }
      return;
    } catch (e) {
      lastCloudError = e.message || "The AI voice isn't reachable.";
      if (token !== speakToken) return;
      // fall through to the device voice for this line
    }
  }
  if (!synth) { speakingNow = false; onEnd?.(); return; }
  try { synth.cancel(); } catch { /* ignore */ }
  if (synth.paused) try { synth.resume(); } catch { /* ignore */ }
  const voice = await pickVoice(gender, voiceName, persona);
  const q = voice ? voiceQuality(voice) : 10;
  const r = (STYLE[persona]?.rate || 1) * rate;
  const pitch = q >= 20 ? 1 : gender === "female" ? 1.04 : 0.96; // neural voices sound processed when re-pitched
  const networkVoice = voice && voice.localService === false && !/natural|online/i.test(voice.name);
  const parts = chunkText(say, networkVoice ? 160 : IS_IOS ? 260 : 900);
  onStart?.();
  speakingNow = true;
  for (const part of parts) {
    if (token !== speakToken) break;
    await speakDeviceOnce(part, voice, r, pitch, token);
  }
  if (token === speakToken) { speakingNow = false; onEnd?.(); }
}

// ------------------------------------------------------------------ microphone
export const mic = {
  stream: null, analyser: null, buf: null, src: null,
  async open() {
    if (this.stream && this.stream.getAudioTracks().some((t) => t.readyState === "live")) return this.stream;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the microphone here (it needs https). You can type your answers.");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const ctx = audioCtx();
    if (ctx) {
      try {
        this.src?.disconnect();
        this.src = ctx.createMediaStreamSource(this.stream);
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.buf = new Float32Array(this.analyser.fftSize);
        this.src.connect(this.analyser);
      } catch { this.analyser = null; }
    }
    return this.stream;
  },
  level() {
    if (!this.analyser) return this.stream ? 0.12 : 0;
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (const x of this.buf) sum += x * x;
    return Math.min(1, Math.sqrt(sum / this.buf.length) * 6);
  },
  /** Stop the microphone between answers. On iPhones an open mic routes speech to the quiet earpiece. */
  release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    try { this.src?.disconnect(); } catch { /* ignore */ }
    this.stream = this.src = this.analyser = null;
  },
  close() { this.release(); },
};

// ------------------------------------------------------------------ speech to text
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const browserSttSupported = !!SR;
export const whisperSupported = !!window.MediaRecorder;

class BrowserSTT {
  constructor(o) { Object.assign(this, o); this.kind = "browser"; }
  start() {
    this.final = ""; this.interim = ""; this.active = true; this.firstAt = null; this.startedAt = performance.now();
    this._open();
  }
  _open() {
    const r = new SR();
    r.lang = "en-IN"; r.continuous = !IS_IOS; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) this.final = `${this.final} ${res[0].transcript.trim()}`.trim();
        else interim += res[0].transcript;
      }
      this.interim = interim.trim();
      if (!this.firstAt) this.firstAt = performance.now();
      this._arm();
      this.onUpdate?.(this.final, this.interim);
    };
    r.onerror = (e) => {
      if (["no-speech", "aborted"].includes(e.error)) return;
      this.active = false;
      const msg = e.error === "not-allowed" || e.error === "service-not-allowed"
        ? "The browser blocked speech recognition (microphone or speech service). Allow the microphone, choose Whisper in Settings, or type your answers."
        : e.error === "network" ? "This browser's speech service is unreachable. Switch to Whisper in Settings, or type."
          : `Speech recognition error: ${e.error}`;
      this.onError?.(msg, e.error);
    };
    r.onend = () => {
      if (this.interim) { this.final = `${this.final} ${this.interim}`.trim(); this.interim = ""; }
      if (this.active) { try { this._open(); } catch { /* ignore */ } }
      else this._ended?.();
    };
    try { r.start(); } catch (err) { this.onError?.(String(err)); }
    this.rec = r;
  }
  _arm() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.active && `${this.final}${this.interim}`.trim()) this.onSilence?.();
    }, this.silenceMs);
  }
  async finish() {
    this.active = false;
    clearTimeout(this.timer);
    await new Promise((res) => { this._ended = res; try { this.rec?.stop(); } catch { res(); } setTimeout(res, 1300); });
    return `${this.final} ${this.interim}`.trim();
  }
  cancel() { this.active = false; clearTimeout(this.timer); try { this.rec?.abort(); } catch { /* ignore */ } }
}

function recorderType() {
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return "";
}

class WhisperSTT {
  constructor(o) { Object.assign(this, o); this.kind = "whisper"; }
  async start() {
    const stream = await mic.open();
    this.chunks = []; this.active = true; this.firstAt = null; this.lastVoice = 0; this.startedAt = performance.now();
    const type = recorderType();
    this.mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    this.mr.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.mr.start(250);
    this.onUpdate?.("", "Recording… speak naturally");
    const metered = !!mic.analyser;
    let floor = 0.02; // running background-noise level (fans, traffic), so steady noise doesn't count as speech
    this.poll = setInterval(() => {
      const now = performance.now();
      if (!metered) { // no level meter on this device: count it as speech, the candidate taps the mic when done
        if (!this.firstAt && now - this.startedAt > 600) this.firstAt = now;
        return;
      }
      const lv = mic.level();
      const thr = Math.max(0.09, floor * 2.5);
      if (lv > thr) { if (!this.firstAt) this.firstAt = now; this.lastVoice = now; }
      else floor = floor * 0.95 + lv * 0.05;
      if (this.firstAt && this.active && now - this.lastVoice > this.silenceMs) { this.active = false; this.onSilence?.(); }
    }, 100);
  }
  async finish() {
    this.active = false;
    clearInterval(this.poll);
    if (!this.mr) return "";
    await new Promise((res) => { this.mr.onstop = res; try { this.mr.stop(); } catch { res(); } setTimeout(res, 2500); });
    const blob = new Blob(this.chunks, { type: (this.mr.mimeType || "audio/webm").split(";")[0] });
    if (IS_IOS) mic.release();
    if (!this.firstAt || blob.size < 2000) return "";
    this.onUpdate?.("", "Transcribing…");
    try { return ((await api.stt(blob, this.domain || "")).text || "").trim(); } catch (e) { this.onError?.(e.message); return ""; }
  }
  cancel() {
    this.active = false;
    clearInterval(this.poll);
    try { if (this.mr?.state !== "inactive") this.mr?.stop(); } catch { /* ignore */ }
    if (IS_IOS) mic.release();
  }
}

export function createSTT(mode, opts) {
  if (mode === "whisper" && window.MediaRecorder) return new WhisperSTT(opts);
  if (SR) return new BrowserSTT(opts);
  if (window.MediaRecorder) return new WhisperSTT(opts);
  return null;
}
