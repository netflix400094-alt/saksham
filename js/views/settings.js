import { api, exportData, importData, wipeAll } from "../api.js";
import { loadSettings } from "../core/settings.js";
import { applySetupCode, setupCode } from "../setupcode.js";
import { shareUrl } from "../site.js";
import { go, prefs } from "../router.js";
import { confirmBox, download, h, icon, seg, toast, toggle } from "../ui.js";
import { GROQ_TERMS_URL, GROQ_VOICES, IS_IOS, SARVAM_DEFAULT, SARVAM_SPEAKERS, browserSttSupported, deviceVoicesRobotic, listVoices, speak, stopSpeaking, takeVoiceNotice, ttsEngine, unlockAudio, voiceQuality } from "../voice.js";

const PROVIDERS = [
  { id: "groq", name: "Groq", key: "groq_key", model: "groq_model", modelHint: "Leave empty for automatic (gpt-oss-120b → Qwen → gpt-oss-20b → Llama)", link: "https://console.groq.com/keys", note: "Free tier, very fast. Also enables Whisper speech-to-text." },
  { id: "claude", name: "Claude (Anthropic)", key: "anthropic_key", model: "claude_model", modelHint: "claude-opus-5-5", link: "https://console.anthropic.com/settings/keys", note: "Most natural interviewer and the sharpest feedback." },
  { id: "gemini", name: "Google Gemini", key: "gemini_key", model: "gemini_model", modelHint: "gemini-2.5-flash", link: "https://aistudio.google.com/apikey", note: "Free tier available." },
  { id: "openai", name: "OpenAI-compatible", key: "openai_key", model: "openai_model", modelHint: "Model name at your endpoint", note: "OpenRouter, LM Studio, Ollama or any /v1/chat/completions endpoint." },
];

export async function render() {
  const [s, meta] = await Promise.all([api.settings(), api.meta(true)]);
  const draft = {};
  const set = (k, v) => { draft[k] = v; s[k] = v; };
  const status = h("span", {});

  const saveAll = async (quiet = false) => {
    if (!Object.keys(draft).length) return;
    try {
      const out = await api.saveSettings(draft);
      Object.keys(draft).forEach((k) => delete draft[k]);
      Object.assign(s, out);
      if (!quiet) toast("Settings saved.", "ok");
      window.dispatchEvent(new Event("engine-changed"));
      paintStatus();
      paintProviders();
    } catch (e) { toast(e.message, "err"); }
  };

  async function paintStatus() {
    const m = await api.meta(true);
    status.replaceChildren(h("span", { class: `badge ${m.provider === "offline" ? "amber" : "green"}` },
      m.provider === "offline" ? "Offline interviewer" : `Active: ${m.provider_labels[m.provider]}`));
  }
  paintStatus();

  const provWrap = h("div", { class: "stack" });
  function paintProviders() {
    provWrap.replaceChildren(...PROVIDERS.map((p) => {
      const result = h("span", { class: "small" });
      const keyIn = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: s[`${p.key}_set`] ? `Saved (${s[p.key]}). Paste a new key to replace` : "Paste your API key", oninput: (e) => set(p.key, e.target.value.trim()) });
      return h("div", { class: "proj" },
        h("div", { class: "row between" }, h("div", {}, h("b", {}, p.name), " ", s[`${p.key}_set`] ? h("span", { class: "badge green" }, "Key saved") : null,
          h("div", { class: "muted small" }, p.note, p.link ? [" ", h("a", { href: p.link, target: "_blank", rel: "noopener", style: "color:var(--primary-2)" }, "Get a key ↗")] : null)),
        h("div", { class: "row" },
          s[`${p.key}_set`] ? h("button", { class: "btn btn-sm btn-ghost", onclick: async () => { set(p.key, ""); await saveAll(true); toast(`${p.name} key removed.`); } }, "Remove") : null,
          h("button", { class: "btn btn-sm", onclick: async (e) => {
            const b = e.currentTarget; b.disabled = true;
            await saveAll(true);
            result.textContent = "Testing…";
            const r = await api.testProvider(p.id);
            result.replaceChildren(r.ok ? h("span", { style: "color:var(--green)" }, `✓ Works · ${r.model || ""} · ${r.ms} ms`) : h("span", { style: "color:var(--red)" }, `✗ ${r.error}`));
            b.disabled = false;
          } }, "Test"))),
        h("div", { class: "grid g2 mt" }, keyIn,
          h("input", { class: "input", placeholder: p.modelHint, value: s[p.model] || "", oninput: (e) => set(p.model, e.target.value.trim()) })),
        p.id === "openai" ? h("input", { class: "input mt", placeholder: "Base URL, e.g. https://openrouter.ai/api/v1", value: s.openai_base || "", oninput: (e) => set("openai_base", e.target.value.trim()) }) : null,
        h("div", { class: "mt" }, result));
    }));
  }
  paintProviders();

  // voices
  const voices = await listVoices();
  const robotic = await deviceVoicesRobotic();
  const SAMPLE = {
    male: "Hello, good evening. Am I audible? Okay, good. So, please introduce yourself, and then we'll go to your projects.",
    female: "Hi, good afternoon. Thanks for joining. Could you share your current CTC breakup, and what you're expecting?",
  };
  const voiceCard = h("div", { class: "card mt" });
  async function sample(gender, btn) {
    btn.disabled = true; unlockAudio(); stopSpeaking();
    const real = await loadSettings();
    const eng = ttsEngine(real);
    await speak(SAMPLE[gender], { gender, persona: gender === "male" ? "rajesh" : "priya", voiceName: s[gender === "male" ? "voice_male" : "voice_female"], rate: s.speech_rate, settings: real });
    const note = takeVoiceNotice();
    if (note) toast(`${note} This sample used the device voice.`, "err");
    else if (eng !== "device") toast(`That was ${eng === "sarvam" ? "Sarvam" : "Groq"}'s voice.`, "ok");
    btn.disabled = false;
  }
  const playBtn = (gender, label) => h("button", { class: "btn btn-sm", onclick: (e) => sample(gender, e.currentTarget) }, icon("volume"), label);
  const select = (key, options, auto) => h("select", { class: "select", onchange: async (e) => { set(key, e.target.value); await saveAll(true); } },
    h("option", { value: "" }, auto), options.map(([v, label]) => h("option", { value: v, selected: s[key] === v }, label)));

  function paintVoice() {
    const eng = s.tts_engine || "auto";
    const effective = eng === "auto" ? (s.sarvam_key_set ? "sarvam" : "device") : eng;
    const sarvamKey = h("input", { class: "input", type: "password", autocomplete: "off", placeholder: s.sarvam_key_set ? `Saved (${s.sarvam_key}). Paste a new key to replace` : "Paste your Sarvam API key", oninput: (e) => set("sarvam_key", e.target.value.trim()) });
    const parts = [
      h("h3", {}, "Interviewer voice"),
      h("p", { class: "sub" }, "How the interviewers sound. The AI voices sound like a real person on a call; the device voices are free and work offline."),
      h("div", { class: "field mt" }, h("label", {}, "Voice engine"),
        seg([["auto", "Auto"], ["device", "This device"], ["sarvam", "Sarvam (Indian AI voices)"], ["groq", "Groq (American AI voices)"]], eng, async (v) => { set("tts_engine", v); await saveAll(true); paintVoice(); }),
        h("span", { class: "hint" }, "Auto uses Sarvam when its key is saved, otherwise the best natural voice on this device.")),
    ];
    if (effective === "sarvam" || eng === "auto") {
      parts.push(h("div", { class: "proj mt" },
        h("div", { class: "row between" }, h("div", {}, h("b", {}, "Sarvam AI voices"), " ", s.sarvam_key_set ? h("span", { class: "badge green" }, "Key saved") : null,
          h("div", { class: "muted small" }, "Natural Indian-English speakers from Bengaluru's Sarvam AI. Sign up, add a little credit (about ₹3 per 1,000 characters: a 45-minute interview uses roughly ₹20-35), then create a key. ",
            h("a", { href: "https://dashboard.sarvam.ai", target: "_blank", rel: "noopener", style: "color:var(--primary-2)" }, "Get a key ↗"))),
          s.sarvam_key_set ? h("button", { class: "btn btn-sm btn-ghost", onclick: async () => { set("sarvam_key", ""); await saveAll(true); toast("Sarvam key removed."); paintVoice(); } }, "Remove") : null),
        h("div", { class: "row mt" }, sarvamKey, h("button", { class: "btn btn-sm btn-primary", onclick: async () => { await saveAll(); paintVoice(); } }, "Save")),
        s.sarvam_key_set ? h("div", { class: "grid g2 mt" },
          h("div", { class: "field" }, h("label", {}, "Male interviewers"), select("sarvam_voice_male", SARVAM_SPEAKERS.map((n) => [n, n[0].toUpperCase() + n.slice(1)]), `Recommended (${SARVAM_DEFAULT.male[0].toUpperCase() + SARVAM_DEFAULT.male.slice(1)})`)),
          h("div", { class: "field" }, h("label", {}, "Female interviewers"), select("sarvam_voice_female", SARVAM_SPEAKERS.map((n) => [n, n[0].toUpperCase() + n.slice(1)]), `Recommended (${SARVAM_DEFAULT.female[0].toUpperCase() + SARVAM_DEFAULT.female.slice(1)})`))) : null));
    }
    if (effective === "groq") {
      parts.push(h("div", { class: "notice mt" }, icon("info"), h("span", {}, "Uses your Groq key. Groq asks you to accept the voice model's terms once: ",
        h("a", { href: GROQ_TERMS_URL, target: "_blank", rel: "noopener" }, "open Groq's playground ↗"), " and accept them. These voices are very expressive but have an American accent.")),
        h("div", { class: "grid g2 mt" },
          h("div", { class: "field" }, h("label", {}, "Male interviewers"), select("groq_voice_male", GROQ_VOICES.male.map((n) => [n, n[0].toUpperCase() + n.slice(1)]), "Automatic")),
          h("div", { class: "field" }, h("label", {}, "Female interviewers"), select("groq_voice_female", GROQ_VOICES.female.map((n) => [n, n[0].toUpperCase() + n.slice(1)]), "Automatic"))));
    }
    if (effective === "device") {
      if (robotic) parts.push(h("div", { class: "notice mt" }, icon("info"), h("span", {}, IS_IOS
        ? "This iPhone only has basic voices. For a natural one: Settings → Accessibility → Spoken Content → Voices → English → India → download Rishi or Isha (Enhanced), then reopen Saksham."
        : /Android/.test(navigator.userAgent) ? "For the most natural voice: Android Settings → Speech / Text-to-speech output → Google engine → Install voice data → English (India), and pick a high-quality voice."
          : "This browser only has basic voices, which sound robotic. Open Saksham in Microsoft Edge: it has natural Indian-English voices (Prabhat, Neerja). Or use Sarvam above.")));
      const label = (v) => `${v.name} (${v.lang})${voiceQuality(v) >= 30 ? " · natural" : voiceQuality(v) < 10 ? " · robotic" : ""}`;
      const voiceSel = (key, gender) => h("div", { class: "field" }, h("label", {}, gender === "male" ? "Male interviewers" : "Female interviewers"),
        select(key, voices.map((v) => [v.name, label(v)]), "Automatic (most natural voice)"));
      parts.push(h("div", { class: "grid g2 mt" }, voiceSel("voice_male", "male"), voiceSel("voice_female", "female")));
    }
    parts.push(
      h("div", { class: "row row-wrap mt", style: "gap:10px" }, playBtn("male", "Play a male interviewer"), playBtn("female", "Play a female interviewer")),
      h("div", { class: "field mt" }, h("label", {}, `Speaking rate · ${(+s.speech_rate).toFixed(2)}×`),
        h("input", { type: "range", min: 0.8, max: 1.3, step: 0.05, value: s.speech_rate, oninput: (e) => { set("speech_rate", +e.target.value); e.target.previousSibling.textContent = `Speaking rate · ${(+e.target.value).toFixed(2)}×`; }, onchange: () => saveAll(true) })));
    voiceCard.replaceChildren(...parts);
  }
  paintVoice();

  return h("div", { class: "page page-narrow" },
    h("div", { class: "page-head" }, h("div", {}, h("div", { class: "eyebrow" }, "Settings"), h("h1", {}, "Settings"),
      h("p", {}, "Keys and preferences are stored only on this device, in this browser.")), status),

    h("div", { class: "card" }, h("h3", {}, "Interview engine"),
      h("p", { class: "sub" }, "With an AI key the interviewer listens, follows up on what you actually said and writes a detailed feedback form. Without one, the offline interviewer uses the question bank and keyword rubrics."),
      h("div", { class: "field mt" }, h("label", {}, "Use"),
        seg([["auto", "Auto"], ["claude", "Claude"], ["groq", "Groq"], ["gemini", "Gemini"], ["openai", "Custom"], ["offline", "Offline"]], s.provider, (v) => { set("provider", v); saveAll(true); }),
        h("span", { class: "hint" }, "Auto uses the first provider with a key: Claude, then Groq, Gemini, custom. If one fails mid-interview, the next one takes over.")),
      h("div", { class: "mt" }, provWrap),
      h("div", { class: "row mt", style: "justify-content:flex-end" }, h("button", { class: "btn btn-primary", onclick: () => saveAll() }, icon("check"), "Save keys"))),

    voiceCard,

    h("div", { class: "card mt" }, h("h3", {}, "Your voice (speech-to-text)"),
      h("div", { class: "field mt" }, h("label", {}, "Recogniser"),
        seg([["auto", "Auto"], ["browser", "Browser (live captions)"], ["whisper", "Whisper via Groq (more accurate)"]], s.stt_mode, (v) => { set("stt_mode", v); saveAll(true); }),
        h("span", { class: "hint" }, browserSttSupported ? "Auto uses Whisper when a Groq key is set, otherwise the browser. Browser recognition works best in Edge or Chrome, set to Indian English. Whisper handles accents and technical terms better but needs a Groq key." : "This browser has no built-in speech recognition: use Whisper (needs a Groq key) or type.")),
      h("div", { class: "field mt" }, h("label", {}, `Auto-submit after silence · ${(s.silence_ms / 1000).toFixed(1)} s`),
        h("input", { type: "range", min: 1200, max: 6000, step: 200, value: s.silence_ms, oninput: (e) => { set("silence_ms", +e.target.value); e.target.previousSibling.textContent = `Auto-submit after silence · ${(e.target.value / 1000).toFixed(1)} s`; }, onchange: () => saveAll(true) }),
        h("span", { class: "hint" }, "Longer if you pause to think mid-answer; shorter for snappy back-and-forth.")),
      h("div", { class: "row row-wrap mt", style: "gap:24px" },
        toggle(prefs.get("handsFree"), (v) => prefs.set("handsFree", v), "Hands-free turn-taking"),
        toggle(prefs.get("captions"), (v) => prefs.set("captions", v), "Captions in the room"),
        toggle(prefs.get("camera"), (v) => prefs.set("camera", v), "Camera self-view"))),

    dataCard(meta));
}

// ------------------------------------------------------------------ backup, restore, move to another device
function dataCard(meta) {
  const fileIn = h("input", { type: "file", accept: ".json,application/json", style: "display:none", onchange: async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const out = await importData(JSON.parse(await f.text()));
      toast(`Restored. ${out.sessions} interview${out.sessions === 1 ? "" : "s"} added.`, "ok");
      setTimeout(() => location.reload(), 900);
    } catch (err) { toast(err.message || "That file couldn't be read.", "err"); }
  } });
  let withKeys = false;
  const qrBox = h("div", {});
  async function showQr() {
    const data = await exportData({ includeKeys: true });
    const pick = Object.fromEntries(["groq_key", "anthropic_key", "gemini_key", "openai_key", "openai_base", "openai_model", "provider"].filter((k) => data.settings[k]).map((k) => [k, data.settings[k]]));
    if (!pick.groq_key && !pick.anthropic_key && !pick.gemini_key && !pick.openai_key) { toast("Save an AI key first: that's what the code carries.", "warn"); return; }
    const p = data.profile || {};
    pick.profile = Object.fromEntries(["name", "experience_years", "current_role", "current_company", "current_ctc_lpa", "expected_ctc_lpa", "notice_days", "location"].filter((k) => p[k] !== "" && p[k] != null).map((k) => [k, p[k]]));
    const code = setupCode(pick);
    const online = shareUrl();
    const url = `${online || location.origin + location.pathname}#/import?d=${code}`;
    const local = !online;
    const { default: qrcode } = await import("../../vendor/qrcode.mjs");
    const qr = qrcode(0, "L");
    qr.addData(url);
    qr.make();
    qrBox.replaceChildren(h("div", { class: "qr-wrap mt" },
      h("img", { src: qr.createDataURL(4, 2), alt: "QR code with your setup", width: 220, height: 220, style: "image-rendering:pixelated;background:#fff;border-radius:8px" }),
      h("div", { class: "grow" },
        h("p", { class: "small" }, h("b", {}, "Scan with the phone's camera"), local ? " once Saksham is online. Until then this computer's address only works here: on the other device open Saksham's web address and paste the setup code there." : " and open the link. Your AI keys and name are set up there; interviews stay on each device unless you restore a backup."),
        h("div", { class: "row mt", style: "gap:8px" },
          h("button", { class: "btn btn-sm", onclick: async () => { try { await navigator.clipboard.writeText(code); toast("Setup code copied.", "ok"); } catch { toast("Couldn't copy: select the code and copy it.", "warn"); } } }, icon("copy"), "Copy setup code"),
          h("button", { class: "btn btn-sm btn-ghost", onclick: () => qrBox.replaceChildren() }, "Hide")),
        h("p", { class: "tiny muted mt" }, "The code contains your API keys: show it only to your own devices. It is never sent anywhere: the phone reads it from the link itself."))));
  }
  const pasteIn = h("input", { class: "input", placeholder: "Paste a setup code from your other device", autocomplete: "off" });
  return h("div", { class: "card mt" }, fileIn, h("h3", {}, "Your data and other devices"),
    h("p", { class: "sub" }, `Everything stays on this device, in this browser: your profile, keys and ${meta.bank_total} questions work even offline. Back up to move interviews between devices.`),
    h("div", { class: "row row-wrap mt", style: "gap:10px" },
      h("button", { class: "btn", onclick: async () => {
        const data = await exportData({ includeKeys: withKeys });
        download(`saksham-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), "application/json");
      } }, icon("download"), "Back up everything"),
      h("button", { class: "btn", onclick: () => fileIn.click() }, icon("refresh"), "Restore a backup"),
      toggle(false, (v) => { withKeys = v; }, "Include my API keys in the backup")),
    h("div", { class: "divider" }),
    h("h4", {}, "Use Saksham on your phone or another computer"),
    h("p", { class: "small muted" }, "Get the app on your phone or another computer (with simple steps for each), then bring your AI key over with the setup QR code, or paste the setup code inside the installed app."),
    h("div", { class: "row row-wrap mt", style: "gap:10px" },
      h("button", { class: "btn btn-primary", onclick: () => go("/install") }, icon("phone2"), "Get the app"),
      h("button", { class: "btn", onclick: showQr }, icon("grid"), "Show setup QR code"),
      h("div", { class: "row grow", style: "gap:8px;min-width:260px" }, pasteIn,
        h("button", { class: "btn", onclick: async () => {
          try {
            await applySetupCode(pasteIn.value.trim());
            toast("Set up. Your AI keys are saved on this device.", "ok");
            setTimeout(() => location.reload(), 900);
          } catch (err) { toast(err.message, "err"); }
        } }, "Apply"))),
    qrBox,
    h("div", { class: "divider" }),
    h("div", { class: "row row-wrap", style: "gap:10px" },
      h("button", { class: "btn btn-ghost", onclick: async () => {
        const rows = await api.sessions();
        if (!rows.length) { toast("No interviews to delete."); return; }
        if (!(await confirmBox(`Delete all ${rows.length} interviews?`, "Every report and transcript on this device will be removed permanently. This cannot be undone.", "Delete all", "btn-danger"))) return;
        for (const r of rows) await api.deleteSession(r.id);
        toast("All interviews deleted.");
      } }, icon("trash"), "Delete all interviews"),
      h("button", { class: "btn btn-ghost", onclick: async () => {
        if (!(await confirmBox("Erase everything on this device?", "Profile, resume, keys, settings and every interview are removed from this browser. Download a backup first if you want to keep them.", "Erase everything", "btn-danger"))) return;
        await wipeAll();
        location.replace(`${location.pathname}#/`);
        location.reload();
      } }, icon("alert"), "Erase all data on this device")));
}
