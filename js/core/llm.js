// AI providers, called straight from the browser with the user's own key (Groq, Gemini and Anthropic all allow
// browser requests). Every provider exposes the same call: chatJson(system, user) -> [object, providerName].
// Order for provider "auto": Claude (if an Anthropic key is set), Groq, Gemini, any OpenAI-compatible endpoint.
// With no key at all the app runs its built-in offline interviewer instead (see engine.js).
import { settingsNow } from "./settings.js";
import { AppError, sleep } from "./util.js";

const GROQ_BASE = "https://api.groq.com/openai/v1";
const GROQ_CHAT_PREFS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"];
const GROQ_STT_PREFS = ["whisper-large-v3-turbo", "whisper-large-v3"];

export const PROVIDER_LABELS = {
  claude: "Claude (Anthropic)", groq: "Groq", gemini: "Google Gemini", openai: "OpenAI-compatible", offline: "Offline interviewer",
};

// learned from Groq's answers, kept for this page's lifetime (and the rest-until times across reloads)
const RL_KEY = "saksham.ratelimits";
const rl = (() => { try { return JSON.parse(localStorage.getItem(RL_KEY) || "{}"); } catch { return {}; } })();
rl.resting ||= {}; rl.daily ||= {}; rl.dead ||= {}; rl.otpm ||= {};
const saveRl = () => { try { localStorage.setItem(RL_KEY, JSON.stringify(rl)); } catch { /* ignore */ } };
const t = () => Date.now() / 1000;

export const LLMError = AppError;

// ------------------------------------------------------------------ helpers

/** Pull the first JSON object out of a model reply (handles ``` fences and stray prose). */
export function parseJson(text) {
  if (!text) return null;
  text = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  text = text.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
  try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { /* fall through */ }
  let start = text.indexOf("{");
  while (start !== -1) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try { const v = JSON.parse(text.slice(start, i + 1)); if (v && typeof v === "object") return v; } catch { /* next */ }
          break;
        }
      }
    }
    start = text.indexOf("{", start + 1);
  }
  return null;
}

export function availableProviders(s = settingsNow()) {
  const out = [];
  if (s.anthropic_key) out.push("claude");
  if (s.groq_key) out.push("groq");
  if (s.gemini_key) out.push("gemini");
  if (s.openai_key && s.openai_base && s.openai_model) out.push("openai");
  return out;
}

export function activeProvider(s = settingsNow()) {
  const avail = availableProviders(s);
  const want = s.provider || "auto";
  if (want === "offline") return "offline";
  if (want !== "auto") return avail.includes(want) ? want : (avail[0] || "offline");
  return avail[0] || "offline";
}

/** Non-empty when every usable AI is known to be out of quota for now (learned from earlier refusals). */
export function quotaNote(s = settingsNow()) {
  const avail = availableProviders(s);
  if (avail.length !== 1 || avail[0] !== "groq") return "";
  const prefs = s.groq_model ? [s.groq_model] : GROQ_CHAT_PREFS;
  const live = prefs.filter((m) => !rl.dead[m]);
  if (live.length && live.every((m) => rl.daily[m] && (rl.resting[m] || 0) > t())) {
    const mins = Math.floor((Math.min(...live.map((m) => rl.resting[m])) - t()) / 60) + 1;
    return `Today's free Groq allowance on this key is used up (some returns in about ${mins} min). This interview uses ` +
      "the offline interviewer. A Gemini or Claude key in Settings avoids this.";
  }
  return "";
}

async function post(url, body, headers, timeoutMs = 60000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(url, { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body), signal: ctl.signal,
      headers: body instanceof FormData ? headers : { "Content-Type": "application/json", ...headers } });
  } catch (e) {
    if (e.name === "AbortError") throw new LLMError("The AI took too long to answer.", 0, true);
    throw new LLMError(navigator.onLine === false ? "You're offline. Check the internet connection." : "Could not reach the AI service (network error).", 0, true);
  } finally { clearTimeout(timer); }
}

// ------------------------------------------------------------------ providers

async function groq(s, system, user, maxTokens, temperature, patience = 25, minOut = 0) {
  const prefs = s.groq_model ? [s.groq_model] : GROQ_CHAT_PREFS;
  let last = null, plain = false;
  const room = {}; // model -> output tokens that fit, learned from a 413
  const t0 = t();
  for (let attempt = 0; attempt < 10; attempt++) {
    const n = t();
    const big = prefs.filter((m) => !rl.dead[m] && (rl.otpm[m] ?? 1e9) - 50 >= minOut);
    if (!big.length) {
      if (minOut) throw new LLMError("No Groq model can return a reply this long on the free tier.", 413);
      throw new LLMError("No Groq chat model is available on this key.", 404);
    }
    const cands = big.filter((m) => (rl.resting[m] || 0) <= n);
    if (!cands.length) {
      if (big.every((m) => rl.daily[m] && (rl.resting[m] || 0) > n))
        throw new LLMError("Groq's free daily request limit is used up on this key (it resets within 24 hours). Add a Gemini or Claude key in Settings to keep going.", 429);
      const wait = Math.min(...big.map((m) => rl.resting[m] || n + 5)) - n;
      if (wait > patience - (t() - t0) || attempt > 6) throw new LLMError("Groq's free per-minute limit is used up for the moment.", 429);
      await sleep(Math.max(1000, wait * 1000));
      continue;
    }
    const model = cands[0];
    let out = maxTokens;
    if (room[model]) out = Math.min(out, room[model]);
    if (rl.otpm[model]) out = Math.min(out, rl.otpm[model] - 50);
    const body = {
      model, temperature, max_completion_tokens: out,
      messages: [{ role: "system", content: system + "\n\nReply with one JSON object only." }, { role: "user", content: user }],
    };
    if (!plain) {
      body.response_format = { type: "json_object" };
      if (model.includes("gpt-oss")) body.reasoning_effort = "low";
      else if (model.includes("qwen3")) body.reasoning_effort = "none"; // no hidden thinking: faster, saves quota
    }
    let r;
    try { r = await post(`${GROQ_BASE}/chat/completions`, body, { Authorization: `Bearer ${s.groq_key}` }); }
    catch (e) { last = e; await sleep(1500); continue; }
    const text = await r.text();
    if (r.status === 200) {
      let data = {};
      try { data = JSON.parse(text); } catch { /* not json */ }
      const ch = (data.choices || [{}])[0] || {};
      const obj = parseJson(ch.message?.content || "");
      if (obj) { obj._model ??= model; return obj; }
      if (ch.finish_reason === "length") maxTokens = Math.min(Math.round(out * 1.8), 12000);
      plain = attempt >= 2;
      last = new LLMError("Groq returned text that was not JSON.", 500, true);
      continue;
    }
    const msg = text.slice(0, 700).toLowerCase();
    if (r.status === 401) throw new LLMError("Groq rejected the API key. Paste it again in Settings.", 401);
    if ((r.status === 400 || r.status === 404) && msg.includes("model") && /not found|does not exist|decommission|not supported|no longer/.test(msg)) {
      rl.dead[model] = 1; saveRl(); continue;
    }
    if (r.status === 400 && /json|response_format|reasoning/.test(msg)) { plain = true; continue; }
    if ((r.status === 413 || r.status === 429) && msg.includes("output tokens per minute") && msg.includes("too large")) {
      const m = msg.match(/limit\s*(\d+),\s*requested\s*(\d+)/);
      if (m) { rl.otpm[model] = +m[1]; saveRl(); continue; }
    }
    if (r.status === 429) {
      const ra = parseFloat(r.headers.get("retry-after") || "");
      const secs = Number.isFinite(ra) ? ra : 20;
      if (msg.includes("per day")) { rl.daily[model] = 1; rl.resting[model] = t() + Math.min(Math.max(secs, 60), 6 * 3600); }
      else rl.resting[model] = t() + Math.min(Math.max(secs, 3), 120);
      saveRl();
      continue;
    }
    if (r.status === 413 && msg.includes("tokens per minute")) {
      const m = msg.match(/limit\s*(\d+),\s*requested\s*(\d+)/);
      if (m) {
        const fits = +m[1] - (+m[2] - out) - 150;
        if (fits >= 700) { room[model] = fits; continue; }
      }
      throw new LLMError("This request is too large for Groq's free per-minute token limit.", 413);
    }
    if (r.status === 413 || (msg.includes("context") && msg.includes("length"))) throw new LLMError("The interview transcript is too long for this model.", 413);
    if (r.status >= 500) { last = new LLMError("Groq is busy right now.", r.status, true); await sleep(2000); continue; }
    throw new LLMError(`Groq error ${r.status}: ${text.slice(0, 200)}`, r.status);
  }
  throw last || new LLMError("Groq did not answer.", 0, true);
}

const CLAUDE_FALLBACK_MODELS = ["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"];

async function claude(s, system, user, maxTokens) {
  const model = s.claude_model || "claude-opus-5-5";
  const headers = {
    "x-api-key": s.anthropic_key, "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  };
  const body = {
    model, max_tokens: Math.max(maxTokens, 2000),
    system: system + "\n\nReply with one JSON object only, no prose before or after it.",
    messages: [{ role: "user", content: user }],
    output_config: { effort: s.claude_effort || "low" },
  };
  if (CLAUDE_FALLBACK_MODELS.includes(model)) {
    // opt in to server-side refusal fallbacks (a declined turn is routed to a fallback model)
    headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
    body.fallbacks = "default";
  }
  const r = await post("https://api.anthropic.com/v1/messages", body, headers, 120000);
  const text = await r.text();
  if (r.status === 401) throw new LLMError("Anthropic rejected the API key. Paste it again in Settings.", 401);
  if (r.status === 429) throw new LLMError("Claude rate limit reached. Wait a moment and try again.", 429, true);
  if (r.status === 400) throw new LLMError(`Claude rejected the request: ${text.slice(0, 200)}`, 400);
  if (r.status !== 200) throw new LLMError(`Claude error ${r.status}.`, r.status, true);
  const data = JSON.parse(text);
  if (data.stop_reason === "refusal") throw new LLMError("Claude declined this turn.", 451, true);
  const obj = parseJson((data.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""));
  if (!obj) throw new LLMError("Claude returned text that was not JSON.", 500, true);
  obj._model ??= data.model || model;
  return obj;
}

async function gemini(s, system, user, maxTokens, temperature) {
  const model = s.gemini_model || "gemini-2.5-flash";
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { responseMimeType: "application/json", maxOutputTokens: Math.max(maxTokens, 2048), temperature },
  };
  const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, body, { "x-goog-api-key": s.gemini_key }, 90000);
  const text = await r.text();
  if (r.status !== 200) {
    if (r.status === 401 || r.status === 403) throw new LLMError("Gemini rejected the key (free tier may need billing on this project).", r.status);
    throw new LLMError(`Gemini error ${r.status}: ${text.slice(0, 200)}`, r.status, [429, 500, 503].includes(r.status));
  }
  const data = JSON.parse(text);
  const parts = data.candidates?.[0]?.content?.parts || [];
  const obj = parseJson(parts.map((p) => p.text || "").join(""));
  if (!obj) throw new LLMError("Gemini returned text that was not JSON.", 500, true);
  obj._model ??= model;
  return obj;
}

async function openaiCompat(s, system, user, maxTokens, temperature) {
  const base = s.openai_base.replace(/\/+$/, "");
  const body = {
    model: s.openai_model, temperature, max_tokens: maxTokens, response_format: { type: "json_object" },
    messages: [{ role: "system", content: system + "\n\nReply with one JSON object only." }, { role: "user", content: user }],
  };
  const headers = { Authorization: `Bearer ${s.openai_key}` };
  let r = await post(`${base}/chat/completions`, body, headers, 120000);
  let text = await r.text();
  if (r.status === 400 && text.includes("response_format")) {
    delete body.response_format;
    r = await post(`${base}/chat/completions`, body, headers, 120000);
    text = await r.text();
  }
  if (r.status !== 200) throw new LLMError(`Endpoint error ${r.status}: ${text.slice(0, 200)}`, r.status, r.status >= 429);
  const ch = (JSON.parse(text).choices || [{}])[0] || {};
  const obj = parseJson(ch.message?.content || "");
  if (!obj) throw new LLMError("The endpoint returned text that was not JSON.", 500, true);
  obj._model ??= s.openai_model;
  return obj;
}

const IMPL = { groq, claude, gemini, openai: openaiCompat };

/** Run one JSON-returning call; falls through to the next available provider on retryable errors.
 *  patience: seconds to wait for Groq's per-minute limit to free up; minOut: skip Groq models whose free-tier
 *  output limit cannot fit a reply this long. */
export async function chatJson(system, user, { maxTokens = 1500, temperature = 0.7, provider = null, patience = 25, minOut = 0 } = {}) {
  const s = settingsNow();
  const firstP = provider || activeProvider(s);
  if (firstP === "offline") throw new LLMError("No AI provider configured.", 0);
  const order = [firstP, ...availableProviders(s).filter((p) => p !== firstP)];
  let last = null;
  for (const name of order) {
    const impl = IMPL[name];
    if (!impl) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = name === "groq" ? await impl(s, system, user, maxTokens, temperature, patience, minOut)
          : await impl(s, system, user, maxTokens, temperature);
        return [out, name];
      } catch (e) {
        if (!(e instanceof AppError)) e = new LLMError(String(e.message || e), 500, true);
        last = e;
        if (e.code === 401 || e.code === 403 || !e.retry) break;
        await sleep(800 * (attempt + 1));
      }
    }
  }
  throw last || new LLMError("No AI provider answered.", 0);
}

export async function testProvider(name) {
  const t0 = Date.now();
  try {
    const [out, used] = await chatJson("You are a connectivity check.", 'Return {"ok": true, "say": "namaste"} exactly.', { maxTokens: 400, temperature: 0, provider: name });
    return { ok: true, provider: used, model: out._model, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: e.message, code: e.code };
  }
}

// ------------------------------------------------------------------ speech to text (Whisper on Groq)

const STT_COMMON = "lakhs, CTC, LPA, notice period, fixed and variable, joining bonus.";
const STT_PROMPTS = {
  auto: "Technical interview in Indian English about embedded systems, robotics and ADAS: volatile, ISR, RTOS, " +
    "FreeRTOS, mutex, semaphore, CAN, CAN-FD, LIN, UART, SPI, I2C, DMA, NVIC, AUTOSAR, RTE, MCAL, UDS, DTC, ISO 26262, ASIL, " +
    "MISRA, ESP32, STM32, Cortex-M, ROS2, SLAM, EKF, Kalman filter, LiDAR, radar, FMCW, CFAR, AEB, ACC, LKA, ARAS, TTC, Stanley, " +
    "pure pursuit, PID, MATLAB, Simulink, Stateflow, HIL, SIL, quaternion, Jacobian, A-star, RRT.",
  bio: "Technical interview in Indian English about bioinformatics and big data biology: NGS, Illumina, FASTQ, FASTA, Phred, " +
    "FastQC, Trimmomatic, BWA, Bowtie2, STAR, HISAT2, SAM, BAM, VCF, GATK, HaplotypeCaller, SNP, indel, CNV, ClinVar, gnomAD, ACMG, " +
    "HGVS, RNA-seq, DESeq2, edgeR, FPKM, TPM, fold change, p-value, FDR, Benjamini-Hochberg, PCA, UMAP, t-SNE, single-cell, Seurat, " +
    "Scanpy, GWAS, BLAST, Smith-Waterman, Needleman-Wunsch, k-mer, de Bruijn graph, PDB, AlphaFold, docking, Bioconductor, Nextflow, Snakemake, Spark, pandas.",
  data: "Technical interview in Indian English about data science and machine learning: regression, logistic regression, " +
    "XGBoost, random forest, gradient boosting, overfitting, regularisation, L1, L2, bias-variance, precision, recall, F1, ROC-AUC, " +
    "p-value, A/B test, SQL, window function, pandas, NumPy, scikit-learn, PyTorch, transformer, embeddings, RAG, LLM, feature engineering, data leakage.",
  software: "Technical interview in Indian English about software development: array, hashmap, linked list, binary tree, BST, " +
    "graph, BFS, DFS, dynamic programming, time complexity, O of n, OOP, polymorphism, SOLID, DBMS, SQL, normalisation, indexing, " +
    "transactions, ACID, deadlock, thread, mutex, REST API, microservices, Kafka, Redis, load balancer, caching, sharding, Java, Spring Boot, React.",
};
const TAIL = /\s*(thank you( so much| very much)?|thanks for watching|thank you for watching|bye)[.!]*\s*$/i;

/** Whisper tends to add 'Thank you.' over the trailing silence of a recording; drop it after a real answer. */
function dropTail(text) {
  const m = text.match(TAIL);
  if (m && text.slice(0, m.index).split(/\s+/).filter(Boolean).length >= 6) return text.slice(0, m.index).trimEnd();
  return text;
}

export function whisperAvailable(s = settingsNow()) { return !!s.groq_key; }

export async function transcribe(blob, names = "", family = "auto") {
  const s = settingsNow();
  if (!s.groq_key) throw new LLMError("Whisper transcription needs a Groq key (Settings).", 400);
  const type = blob.type || "audio/webm";
  const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  for (const model of GROQ_STT_PREFS) {
    const f = new FormData();
    f.append("file", blob, `answer.${ext}`);
    f.append("model", model);
    f.append("language", "en");
    f.append("prompt", ((names.trim() ? `${names.trim()}. ` : "") + (STT_PROMPTS[family] || STT_PROMPTS.auto) + " " + STT_COMMON).slice(0, 1000));
    f.append("temperature", "0");
    f.append("response_format", "json");
    const r = await post(`${GROQ_BASE}/audio/transcriptions`, f, { Authorization: `Bearer ${s.groq_key}` }, 90000);
    const text = await r.text();
    if (r.status === 200) { try { return dropTail((JSON.parse(text).text || "").trim()); } catch { return ""; } }
    if ((r.status === 400 || r.status === 404) && text.toLowerCase().includes("model")) continue;
    if (r.status === 401) throw new LLMError("Groq rejected the key.", 401);
    throw new LLMError(`Transcription failed (${r.status}).`, r.status, r.status >= 429);
  }
  throw new LLMError("No Whisper model available on Groq.", 404);
}
