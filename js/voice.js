// Voice I/O on every device: the interviewer speaks with the device's own voices (Indian-English where available:
// Edge "Prabhat/Neerja Online", iPhone "Rishi", Android's Google en-IN voices), the candidate answers through
// Whisper (via the user's Groq key) or the browser's speech recogniser, plus mic level metering.
import { api } from "./api.js";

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
const synth = window.speechSynthesis || null;
let voices = [];
const voicesReady = new Promise((resolve) => {
  if (!synth) { resolve([]); return; }
  const load = () => { voices = synth.getVoices() || []; if (voices.length) resolve(voices); };
  load();
  synth.addEventListener?.("voiceschanged", load);
  if ("onvoiceschanged" in synth && !synth.addEventListener) synth.onvoiceschanged = load;
  setTimeout(() => resolve(voices), 1800);
});

const MALE = /prabhat|ravi|rishi|madhur|hemant|kunal|aarav|x-en[de]-|david|mark|guy|george|ryan|daniel|thomas|james|william|christopher|eric|roger|brian|oliver|arthur|aaron|fred|male/i;
const FEMALE = /neerja|heera|swara|kalpana|aashi|ananya|veena|lekha|isha|x-(ena|enc|ahp|cxx)-|zira|aria|jenny|hazel|susan|samantha|karen|sonia|libby|emma|michelle|natasha|moira|tessa|serena|kate|female/i;

const isIN = (v) => /en[-_]IN/i.test(v.lang);

function scoreVoice(v) {
  let s = 0;
  if (isIN(v)) s += 10;
  if (/natural|online|neural|premium|enhanced/i.test(v.name)) s += 4;
  if (/en[-_]GB/i.test(v.lang)) s += 2;
  if (v.localService === false) s += 1;
  if (/novelty|whisper|bells|bad news|boing|bubbles|cellos|jester|organ|trinoids|zarvox|superstar|wobble|albert|bahh/i.test(v.name)) s -= 30; // macOS joke voices
  return s;
}

export async function listVoices() {
  await voicesReady;
  return voices.filter((v) => /^en/i.test(v.lang)).sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

// each interviewer gets their own voice where the device has several, and a slightly different delivery
const STYLE = {
  rajesh: { pitch: 0.92, rate: 0.96, n: 0 }, venkatesh: { pitch: 1.0, rate: 1.04, n: 1 }, arjun: { pitch: 1.04, rate: 1.06, n: 2 },
  priya: { pitch: 1.04, rate: 1.0, n: 0 }, kavitha: { pitch: 0.98, rate: 0.97, n: 1 }, sneha: { pitch: 1.08, rate: 1.02, n: 2 },
};

export async function pickVoice(gender, preferredName = "", persona = "") {
  const list = await listVoices();
  if (preferredName) {
    const v = list.find((x) => x.name === preferredName);
    if (v) return v;
  }
  const want = gender === "female" ? FEMALE : MALE;
  const avoid = gender === "female" ? MALE : FEMALE;
  const pools = [
    list.filter((v) => isIN(v) && want.test(v.name)),
    list.filter((v) => isIN(v) && !avoid.test(v.name)),
    list.filter((v) => want.test(v.name)),
    list.filter((v) => !avoid.test(v.name)),
    list,
  ];
  const pool = pools.find((p) => p.length) || [];
  if (!pool.length) return null;
  // the best voice first; another persona of the same gender takes the next good one (same accent tier)
  const top = pool.filter((v) => scoreVoice(v) >= scoreVoice(pool[0]) - 1);
  return top[(STYLE[persona]?.n || 0) % top.length];
}

/** Make code-ish text pronounceable the way Indian engineers read it aloud. (No look-behind: older iPhones.) */
export function speakable(text) {
  return String(text)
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
    .replace(/\bLPA\b/g, "L P A")
    .replace(/\bCTC\b/g, "C T C")
    .replace(/\s+/g, " ")
    .trim();
}

let unlocked = false;
/** Call inside a tap/click (e.g. "Join now"): unlocks audio and speech on iOS/Android. */
export function unlockAudio() {
  audioCtx();
  if (synth && !unlocked) {
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      synth.speak(u);
      unlocked = true;
    } catch { /* ignore */ }
  }
}

let speakToken = 0;
let speakingNow = false;

/** Loudness of the interviewer's voice right now (0..1), for the speaking animation. */
export function voiceLevel() {
  if (!speakingNow) return 0;
  return 0.25 + 0.2 * Math.abs(Math.sin(performance.now() / 140)); // device voices can't be metered: a gentle pulse
}

export function stopSpeaking() {
  speakToken++;
  speakingNow = false;
  try { synth?.cancel(); } catch { /* ignore */ }
}

/** Speak a line sentence by sentence (avoids Chrome's long-utterance cut-off and lets a stop act quickly).
 * Resolves when done or stopped, even if the device never reports the end of speech. */
export async function speak(text, { gender = "male", voiceName = "", rate = 1, persona = "", onStart, onEnd } = {}) {
  const token = ++speakToken;
  if (!text || !synth) { onEnd?.(); return; }
  try { synth.cancel(); } catch { /* ignore */ }
  if (synth.paused) try { synth.resume(); } catch { /* ignore */ }
  const voice = await pickVoice(gender, voiceName, persona);
  const style = STYLE[persona] || { pitch: gender === "female" ? 1.04 : 0.96, rate: 1 };
  const parts = speakable(text).match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [text];
  onStart?.();
  speakingNow = true;
  for (const part of parts) {
    if (token !== speakToken) break;
    const p = part.trim();
    if (!p) continue;
    await new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(p);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = "en-IN";
      u.rate = Math.max(0.6, Math.min(1.6, rate * style.rate));
      u.pitch = style.pitch;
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
      u.onstart = () => {
        started = true;
        clearTimeout(guard);
        guard = setTimeout(check, expected + 600);
      };
      try { synth.speak(u); } catch { done(); }
    });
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
    try { return ((await api.stt(blob)).text || "").trim(); } catch (e) { this.onError?.(e.message); return ""; }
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
