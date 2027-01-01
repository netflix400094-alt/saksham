// The interview room: a video-call screen with the panel's tiles, voices, hands-free turn-taking, a round
// countdown, captions, a shared code editor (no compiler, like a shared doc in a real panel) and the transcript.
import { api } from "../api.js";
import { go, prefs } from "../router.js";
import { avatar, confirmBox, fmtClock, h, icon, toast } from "../ui.js";
import { createSTT, mic, speak, stopSpeaking, takeVoiceNotice, unlockAudio, voiceLevel } from "../voice.js";
import { codeEditor } from "../editor.js";

export const fullscreen = true;

const FILLERS = ["Okay.", "Hmm, okay.", "Right.", "Hmm."];
const firstOf = (name) => name.replace(/^Dr\.\s*/, "").split(" ")[0];

export async function render(ctx) {
  const sid = ctx.params[0];
  const [session, settings] = await Promise.all([api.session(sid), api.settings()]);
  if (session.status !== "active") {
    setTimeout(() => go(session.config.loop_id ? `/loop/${session.config.loop_id}` : `/report/${sid}`, { replace: true, force: true }), 0);
    return h("div");
  }
  const meta = await api.meta();
  const panel = session.panel || { lead: session.persona };
  const cand = session.candidate_name || "You";
  const isPhone = session.config.round === "screening";
  const touch = matchMedia("(pointer: coarse)").matches;
  // auto: Whisper (better with accents and technical terms) when a Groq key is set, else the browser's recogniser
  let sttMode = settings.stt_mode === "auto" ? (settings.groq_key_set ? "whisper" : "browser") : settings.stt_mode;
  const voiceOf = (who) => {
    const P = panel[who] || panel.lead;
    return { gender: P.gender, persona: P.key, voiceName: P.gender === "female" ? settings.voice_female : settings.voice_male, rate: settings.speech_rate || 1 };
  };

  // ------------------------------------------------------------ state
  const st = {
    mode: prefs.get("mode"), handsFree: prefs.get("handsFree"), captions: prefs.get("captions"),
    camera: prefs.get("camera"), side: prefs.get("side"), sideTab: "transcript",
    phase: "gate", // gate | lobby | speaking | thinking | listening | idle | ended
    item: session.item, progress: session.progress, idx: session.idx, stages: session.stages,
    lastSay: null, transcript: sessionStorage.getItem(`fresh:${sid}`) ? [] : session.transcript.slice(), listenStart: 0, typedStart: 0, stt: null, code: "", codeFor: null,
    ended: false, sending: false, speaker: session.item?.who || "lead", present: new Set(session.present || ["lead"]),
    silenceCount: 0, fillers: {},
    lang: prefs.get(`padLang.${session.config.domain}`) || meta.domains?.[session.config.domain]?.lang || "cpp",
  };
  const lastInt = [...session.transcript].reverse().find((t) => t.role === "interviewer");
  st.lastSay = lastInt ? { who: lastInt.who || "lead", text: lastInt.text } : null;
  let alive = true;
  let camStream = null;

  // ------------------------------------------------------------ elements
  const timerEl = h("span", { class: "timer", title: "Time left in this round" }, "--:--");
  const stageBar = h("div", { class: "stages" });
  const tiles = {};
  const tilesWrap = h("div", { class: "tiles" });
  function makeTile(who) {
    const P = panel[who];
    const stateEl = h("div", { class: "state" });
    const ring1 = h("div", { class: "ring" }), ring2 = h("div", { class: "ring r2" });
    const glow = h("div", { class: "glow" });
    const el = h("div", { class: "tile", style: `--h:${P.hue}` },
      h("div", { class: "face" }, glow, ring1, ring2, avatar(P, "lg")),
      h("div", { class: "who" }, icon("micOff", "mute"), h("b", {}, P.name), h("span", { class: "muted" }, `· ${P.title}`)),
      h("div", { class: "cam-off" }, icon("videoOff"), "Camera off"),
      stateEl);
    tiles[who] = { el, stateEl, glow };
    return el;
  }
  const levelBars = h("div", { class: "mic-level" }, [0, 1, 2, 3, 4].map(() => h("i")));
  const selfTile = h("div", { class: "self" });
  const captions = h("div", { class: "captions", "aria-live": "polite" });
  const youLive = h("div", { class: "you-live" });
  const codeFloat = h("div", { class: "code-float" });
  const typeArea = h("textarea", { class: "textarea", placeholder: touch ? "Type your answer…" : "Type your answer… (Ctrl+Enter to send)", rows: 2 });
  const typeBox = h("div", { class: "typebox" }, typeArea,
    h("button", { class: "btn btn-primary", style: "height:52px", onclick: () => submit() }, icon("send"), "Send"));
  tilesWrap.append(selfTile);
  const stageArea = h("div", { class: "stage-area" }, tilesWrap, captions, youLive, codeFloat, typeBox);
  const sideTabs = h("div", { class: "side-tabs" });
  const sidePane = h("div", { class: "side-pane" });
  const side = h("aside", { class: "side" }, sideTabs, sidePane);
  const bodyEl = h("div", { class: "room-body" }, stageArea, side);
  const micBtn = h("button", { class: "ctl mic", "aria-label": "Answer", onclick: () => onMic() }, icon("mic"));
  const ctlLabel = h("div", { class: "ctl-label" });
  const ctl = (ic, tip, fn, extra = {}) => h("button", { class: "ctl", "data-tip": tip, "aria-label": tip, onclick: fn, ...extra }, icon(ic));
  const camBtn = ctl(st.camera ? "video" : "videoOff", "Camera", () => toggleCamera());
  const ccBtn = ctl("cc", "Captions", () => { st.captions = !st.captions; prefs.set("captions", st.captions); paint(); }, { class: "ctl ctl-cc" });
  const sideBtn = ctl("list", "Transcript & code", () => { st.side = !st.side; prefs.set("side", st.side); paint(); });
  const kbBtn = ctl("keyboard", "Type instead", () => { setMode(st.mode === "voice" ? "type" : "voice"); });
  const controls = h("div", { class: "controls" }, ctlLabel,
    ctl("repeat", "Ask to repeat", () => action("repeat", "Sorry, could you please repeat the question?")),
    ctl("bulb", "Ask for a hint", () => action("hint", "Could you give me a small hint?")),
    micBtn,
    ctl("skip", "I don't know / skip", () => action("skip", "Sorry, I don't know this one."), { class: "ctl ctl-skip" }),
    kbBtn,
    h("div", { class: "ctl-right" }, ccBtn, isPhone ? null : camBtn, sideBtn,
      h("button", { class: "btn btn-danger leave", "aria-label": "Leave the call", onclick: () => endEarly() }, icon("phone"), h("span", { class: "leave-t" }, "Leave"))));

  const rnd = meta.rounds[session.config.round];
  // live conduct feedback: what a real panel would have noticed (shown only once something happens)
  const conductChip = h("span", { class: "badge conduct-chip", style: "display:none", title: "How the panel sees your conduct so far" });
  const paintConduct = (c) => {
    if (!c || (!c.warnings && !c.offtrack)) return;
    conductChip.style.display = "";
    conductChip.className = `badge conduct-chip ${c.warnings ? "bad" : "meh"}`;
    conductChip.textContent = c.warnings ? `${c.warnings} conduct warning${c.warnings > 1 ? "s" : ""}` : `${c.offtrack} off-track repl${c.offtrack > 1 ? "ies" : "y"}`;
  };
  paintConduct(session.conduct);
  const loopTag = session.config.loop_id != null ? ` · Round ${(session.config.loop_step || 0) + 1} of 4` : "";
  const root = h("div", { class: `room ${isPhone ? "phone" : ""}` },
    h("div", { class: "room-top" },
      h("span", { class: "live" }, isPhone ? "CALL" : "LIVE"),
      h("div", { class: "co" }, h("b", {}, session.company_name), h("span", {}, `${rnd.title}${loopTag} · ${session.config.role}`)),
      h("div", { class: "grow" }),
      session.provider === "offline" ? h("span", { class: "badge engine-chip", title: "Interview engine" }, "Offline interviewer") : null,
      conductChip,
      timerEl),
    stageBar, bodyEl, controls);

  // ------------------------------------------------------------ painting
  function paintTiles() {
    const want = Object.keys(panel).filter((w) => st.present.has(w));
    for (const w of want) if (!tiles[w]) tilesWrap.insertBefore(makeTile(w), selfTile);
    tilesWrap.classList.toggle("two", want.length > 1);
    for (const [w, t] of Object.entries(tiles)) {
      const P = panel[w];
      const fn = firstOf(P.name);
      const speaking = st.phase === "speaking" && st.speaker === w;
      t.el.classList.toggle("speaking", speaking);
      t.el.classList.toggle("active", st.speaker === w);
      const label = speaking ? [icon("volume"), `${fn} is speaking`]
        : st.phase === "thinking" && st.speaker === w ? (st.noting ? [icon("pen"), "Making notes…"] : [h("span", { class: "thinking-dots" }, h("i"), h("i"), h("i"))])
          : st.phase === "listening" && st.speaker === w ? [icon("mic"), "Listening"]
            : st.phase === "lobby" ? ["Connecting…"] : st.phase === "ended" ? ["Left the call"] : null;
      t.stateEl.replaceChildren(...(label || []));
      t.stateEl.classList.toggle("hide", !label);
    }
  }

  function paint() {
    paintCode();
    let qn = 0;
    const SCORED = ["question", "output", "code", "design", "debug", "behavioural", "hr", "resume", "ctc", "offer", "joining"];
    stageBar.replaceChildren(...st.stages.map((s, i) => {
      const scored = SCORED.includes(s.kind);
      if (scored) qn++;
      const open = ["hr", "ctc", "offer", "joining", "candidate_qs"].includes(s.kind);  // the HR agenda is no secret
      const text = i <= st.idx ? (s.kind === "question" && s.topic ? s.topic : s.label) : scored && !open ? `Q${qn}` : s.label;
      return h("span", { class: `stage ${i < st.idx ? "done" : i === st.idx ? "cur" : ""}`, title: i <= st.idx ? (s.topic || s.label) : s.label }, h("i"), text);
    }));
    stageBar.querySelector(".cur")?.scrollIntoView({ inline: "center", block: "nearest" });
    paintTiles();
    captions.classList.toggle("off", !st.captions);
    ccBtn.classList.toggle("off", !st.captions);
    camBtn.replaceChildren(icon(st.camera ? "video" : "videoOff"));
    camBtn.classList.toggle("off", !st.camera);
    kbBtn.classList.toggle("on", st.mode === "type");
    kbBtn.dataset.tip = st.mode === "type" ? "Switch to voice" : "Type instead";
    kbBtn.setAttribute("aria-label", kbBtn.dataset.tip);
    bodyEl.classList.toggle("no-side", !st.side);
    bodyEl.classList.toggle("side-open", st.side);
    sideBtn.classList.toggle("on", st.side);
    const busy = st.phase === "thinking" || st.phase === "speaking" || st.phase === "gate" || st.phase === "lobby";
    micBtn.className = `ctl mic ${st.phase === "listening" ? "listening" : busy ? "busy" : ""}`;
    micBtn.replaceChildren(icon(st.phase === "listening" || st.mode === "type" ? "send" : "mic"));
    const tip = st.mode === "type" ? "Send answer (Ctrl+Enter)" : st.phase === "listening" ? "Done answering (Space)" : "Start answering (Space)";
    micBtn.setAttribute("aria-label", tip);
    micBtn.dataset.tip = tip;
    ctlLabel.replaceChildren(...hintLine());
    typeBox.classList.toggle("hide", st.mode !== "type" || st.phase === "gate" || st.phase === "lobby" || st.ended);
    paintSide();
    paintSelf();
  }

  function hintLine() {
    if (touch) {
      if (st.mode === "type") return ["Typing mode · tap Send when you're done"];
      if (st.phase === "listening") return [st.handsFree ? "Pause when you're done; it sends automatically" : "Tap the mic when you're done"];
      if (st.phase === "idle") return ["Tap the mic to answer"];
      if (st.phase === "speaking") return ["Tap the mic to skip the voice"];
      return [""];
    }
    if (st.mode === "type") return ["Typing mode · ", h("span", { class: "kbd" }, "Ctrl"), " + ", h("span", { class: "kbd" }, "Enter"), " to send"];
    if (st.phase === "listening") return st.handsFree ? ["Pause for a moment when you're done; it sends automatically"] : ["Press ", h("span", { class: "kbd" }, "Space"), " when you're done"];
    if (st.phase === "idle") return ["Press ", h("span", { class: "kbd" }, "Space"), " or the mic to answer"];
    if (st.phase === "speaking") return ["Press ", h("span", { class: "kbd" }, "Esc"), " to skip the voice"];
    return [""];
  }

  function itemLeft() {
    const it = st.item;
    if (!it?.mins || !st.progress?.item_started) return null;
    return it.mins * 60 - (Date.now() / 1000 - st.progress.item_started);
  }

  function paintCode() {
    const it = st.item;
    codeFloat.replaceChildren();
    const padItem = !!(it && (it.expects_code || it.kind === "design"));
    stageArea.classList.toggle("compact", !!(it && it.code && !it.expects_code) || padItem);
    bodyEl.classList.toggle("wide-side", padItem);
    if (it && it.code && !it.expects_code) {
      codeFloat.append(h("div", { class: "codebox" }, h("div", { class: "bar" }, h("span", {}, `${it.label} · shared on screen`), h("span", {}, it.topic || "")), h("pre", {}, it.code)));
    }
    if (it && (it.expects_code || it.kind === "design") && st.codeFor !== it.id) {
      st.codeFor = it.id;
      st.code = it.code || "";
      st.sideTab = "code";
      st.side = true;
    }
  }

  const itemClock = h("span", { class: "item-clock" });
  let edCache = { id: null, el: null };
  function paintSide() {
    const it = st.item;
    const pad = it && (it.expects_code || it.kind === "design");
    const hasCode = it && (pad || it.code);
    sideTabs.replaceChildren(
      h("button", { class: st.sideTab === "transcript" ? "on" : "", onclick: () => { st.sideTab = "transcript"; paintSide(); } }, icon("list"), "Transcript"),
      h("button", { class: st.sideTab === "code" ? "on" : "", onclick: () => { st.sideTab = "code"; paintSide(); } }, icon("code"), it?.expects_code ? "Editor" : it?.kind === "design" ? "Scratchpad" : "Code",
        hasCode ? h("span", { class: "badge amber" }, "•") : null));
    if (st.sideTab === "transcript") {
      sidePane.replaceChildren(...st.transcript.filter((t) => t.action !== "silence").map((t) => {
        const P = panel[t.who || "lead"] || panel.lead;
        return h("div", { class: `msg ${t.role === "interviewer" ? "ai" : "me"}` },
          h("div", { class: "h" }, h("b", {}, t.role === "interviewer" ? firstOf(P.name) : cand.split(" ")[0] || "You"),
            t.ts ? h("span", {}, new Date(t.ts * 1000).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })) : null,
            t.action ? h("span", { class: "badge" }, t.action) : null),
          h("div", { class: "b" }, t.text || h("i", { class: "muted" }, "(no words)")),
          t.code ? h("pre", { class: "codebox", style: "padding:10px;font-size:12.5px;white-space:pre-wrap" }, t.code) : null);
      }));
      sidePane.scrollTop = sidePane.scrollHeight;
    } else if (pad) {
      // keep the same editor while the question stays: a repaint mid-typing must not lose the caret or the output
      if (edCache.id !== it.id || !edCache.el) edCache = { id: it.id, el: editor() };
      if (sidePane.childNodes.length !== 1 || sidePane.firstChild !== edCache.el) sidePane.replaceChildren(edCache.el);
    } else if (it?.code) {
      sidePane.replaceChildren(h("div", { class: "codebox" }, h("div", { class: "bar" }, h("span", {}, it.label)), h("pre", {}, it.code)),
        h("p", { class: "muted small mt" }, "Read it carefully and explain your reasoning out loud, line by line."));
    } else {
      sidePane.replaceChildren(h("div", { class: "empty" }, icon("code"), h("p", {}, "Code questions show up here. For coding questions you'll get an editor.")));
    }
  }

  function editor() {
    const design = st.item.kind === "design";
    if (design) {
      const ta = h("textarea", { spellcheck: "false", "aria-label": "Scratchpad", placeholder: "Sketch your design: blocks, data flow, rates, interfaces, failure handling…" });
      ta.value = st.code;
      const ln = h("div", { class: "ln" });
      const lines = () => { ln.textContent = Array.from({ length: Math.max(14, ta.value.split("\n").length) }, (_, i) => i + 1).join("\n"); };
      ta.addEventListener("input", () => { st.code = ta.value; st.lastTyping = performance.now(); lines(); });
      ta.addEventListener("scroll", () => { ln.scrollTop = ta.scrollTop; });
      ta.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); shareCode(); } });
      lines();
      return h("div", { class: "stack" },
        h("div", { class: "row between" }, h("span", { class: "muted small" }, st.item.topic || "Design", " · jot the design while you explain it"), itemClock),
        h("div", { class: "editor" }, ln, ta),
        h("div", { class: "row" }, h("button", { class: "btn btn-primary grow", onclick: () => shareCode() }, icon("send"), "Share scratchpad"),
          h("span", { class: "tiny muted" }, "Ctrl+Enter")));
    }
    const ed = codeEditor({ value: st.code, lang: st.lang, label: "Code editor", placeholder: "// write your solution here",
      onChange: (v) => { st.code = v; st.lastTyping = performance.now(); }, onSubmit: () => shareCode() });
    ed.el.classList.add("pad-ed");
    const LANGS = [["c", "C"], ["cpp", "C++"], ["python", "Python"], ["java", "Java"], ["r", "R"], ["sql", "SQL"]];
    return h("div", { class: "stack" },
      h("div", { class: "row between" }, h("span", { class: "muted small" }, st.item.topic || "Coding", " · talk through your approach while you write"), itemClock),
      ed.el,
      h("div", { class: "row", style: "gap:10px" },
        h("select", { class: "select", style: "width:auto", "aria-label": "Language", onchange: (e) => { st.lang = e.target.value; prefs.set(`padLang.${session.config.domain}`, st.lang); ed.setLang(st.lang); } },
          LANGS.map(([id, label]) => h("option", { value: id, selected: id === st.lang }, label))),
        h("span", { class: "tiny muted grow" }, "No compiler, like a shared doc in a real panel: expect to dry-run it on an example and talk edge cases.")),
      h("div", { class: "row" }, h("button", { class: "btn btn-primary grow", onclick: () => shareCode() }, icon("send"), "Share code with interviewer"),
        h("span", { class: "tiny muted" }, "Ctrl+Enter")));
  }

  function paintSelf() {
    const parts = [];
    if (st.camera && camStream) {
      const v = h("video", { autoplay: true, muted: true, playsinline: true });
      v.srcObject = camStream;
      parts.push(v);
    } else {
      parts.push(h("div", { class: "avatar md", style: "--h:210" }, (cand.match(/\b\w/g) || ["Y"]).slice(0, 2).join("").toUpperCase()));
    }
    parts.push(h("span", { class: "lbl" }, `${cand.split(" ")[0] || "You"} (you)`), levelBars);
    selfTile.replaceChildren(...parts);
  }

  function setCaption(who, text) {
    captions.replaceChildren(h("span", { class: "spk" }, `${who}:`), text);
  }

  // ------------------------------------------------------------ clocks, meters
  let t0 = (session.clock0 || session.created) * 1000;
  const total = session.config.minutes * 60;
  let joined = false;
  const tick = setInterval(() => {
    // before joining, the clock shows where it stopped (a fresh call: the full round)
    const left = total - ((joined ? Date.now() : (session.updated || session.created) * 1000) - t0) / 1000;
    timerEl.textContent = left >= 0 ? `${fmtClock(left)} left` : `+${fmtClock(-left)} over`;
    timerEl.classList.toggle("warn", left < 300 && left >= 0);
    timerEl.classList.toggle("over", left < 0);
    const il = itemLeft();
    if (st.item?.expects_code || st.item?.kind === "design") {
      itemClock.textContent = il == null ? "" : il >= 0 ? `${fmtClock(il)} for this question` : `${fmtClock(-il)} over time`;
      itemClock.classList.toggle("over", il != null && il < 0);
    }
    silenceWatch();
  }, 500);
  let raf = 0;
  const bars = [...levelBars.children];
  const meterLoop = () => {
    const lv = st.phase === "listening" ? mic.level() : 0;
    bars.forEach((b, i) => { b.style.height = `${3 + Math.max(0, lv * 16 - Math.abs(2 - i) * 3)}px`; });
    const t = tiles[st.speaker];
    if (t) t.glow.style.transform = `scale(${1 + (st.phase === "speaking" ? voiceLevel() * 0.35 : 0)})`;
    raf = requestAnimationFrame(meterLoop);
  };
  meterLoop();

  // a real interviewer doesn't wait forever in silence
  function silenceWatch() {
    if (!st.handsFree || st.mode !== "voice" || st.phase !== "listening" || !st.stt || st.stt.firstAt) return;
    if (st.item?.expects_code || st.item?.kind === "design") return; // they're writing
    if (st.silenceCount >= 2) return;
    const quiet = (performance.now() - st.listenStart) / 1000;
    if (quiet > 28) {
      st.silenceCount++;
      st.stt.cancel(); st.stt = null; youLive.replaceChildren();
      submit({ action: "silence", silent: Math.round(quiet) });
    }
  }

  // ------------------------------------------------------------ voice flow
  let sayId = 0;
  async function sayLines(lines) {
    if (!alive) return;
    const id = ++sayId;
    for (let i = 0; i < lines.length; i++) {
      const u = lines[i];
      if (!alive || id !== sayId) return;
      if (u.join && !st.present.has(u.who)) {
        await new Promise((r) => setTimeout(r, 900));
        st.present.add(u.who);
        chime(true);
        toast(`${panel[u.who].name} joined the meeting`);
        paint();
        await new Promise((r) => setTimeout(r, 1500));
        if (!alive || id !== sayId) return;
      }
      st.speaker = u.who;
      st.lastSay = u;
      if (u.log) { st.transcript.push({ role: "interviewer", text: u.text, who: u.who, ts: Date.now() / 1000 }); u.log = false; }
      st.phase = "speaking"; paint();
      setCaption(firstOf((panel[u.who] || panel.lead).name), u.text);
      await speak(u.text, voiceOf(u.who));
      voiceNote();
      if (!alive || id !== sayId || st.phase !== "speaking") { // an action or a repeat took over
        for (const r of lines) if (r.log) { st.transcript.push({ role: "interviewer", text: r.text, who: r.who, ts: Date.now() / 1000 }); r.log = false; }
        return;
      }
      if (i < lines.length - 1) await new Promise((r) => setTimeout(r, 450));
    }
    afterSpeak();
  }

  let voiceNoted = false;
  function voiceNote() { // an AI voice failed: say so once; the device voice already took over
    const n = takeVoiceNotice();
    if (n && !voiceNoted) { voiceNoted = true; toast(`${n} Using this device's voice for now.`, "err"); }
  }

  function afterSpeak() {
    if (st.ended) { finish(); return; }
    st.listenStart = performance.now();
    st.typedStart = 0;
    if (st.mode === "voice" && st.handsFree) startListening();
    else { st.phase = "idle"; paint(); if (st.mode === "type") typeArea.focus(); }
  }

  function startListening() {
    if (!alive || st.ended) return;
    st.stt?.cancel();
    st.stt = createSTT(sttMode, {
      silenceMs: settings.silence_ms || 2600, domain: session.config.domain,
      onUpdate: (fin, interim) => youLive.replaceChildren(fin ? h("span", {}, fin + " ") : "", interim ? h("span", { class: "interim" }, interim) : ""),
      onSilence: () => { if (st.handsFree) submit(); },
      onError: (msg, code) => {
        const blocked = code === "network" || code === "not-allowed" || code === "service-not-allowed";
        if (blocked && sttMode === "browser" && settings.groq_key_set && window.MediaRecorder) {
          sttMode = "whisper";
          toast("This browser's speech recognition isn't available here. Using Whisper for your answers.", "warn");
          startListening();
          return;
        }
        toast(msg, "err");
        if (blocked) setMode("type");
        else { st.phase = "idle"; paint(); }
      },
    });
    if (!st.stt) { toast("Voice input isn't supported in this browser. Switching to typing.", "err"); setMode("type"); return; }
    youLive.replaceChildren(h("span", { class: "interim" }, "Listening…"));
    st.phase = "listening"; paint();
    // a real panel cuts in when an answer runs past ~2.5 minutes
    clearInterval(st.rambleTimer);
    const sttRef = st.stt;
    st.rambleTimer = setInterval(() => {
      if (st.stt !== sttRef || st.phase !== "listening") { clearInterval(st.rambleTimer); return; }
      if (st.handsFree && sttRef.firstAt && performance.now() - sttRef.firstAt > 150000) {
        clearInterval(st.rambleTimer);
        submit({ cutIn: true });
      }
    }, 1000);
    Promise.resolve(st.stt.start()).catch((e) => { toast(`Microphone: ${e.message}`, "err"); setMode("type"); });
  }

  function onMic() {
    if (st.phase === "gate" || st.phase === "lobby" || st.ended) return;
    if (st.phase === "speaking") { stopSpeaking(); return; }
    if (st.mode === "type") { submit(); return; }
    if (st.phase === "listening") { submit(); return; }
    if (st.phase === "idle") startListening();
  }

  function setMode(m) {
    st.mode = m; prefs.set("mode", m);
    if (m === "type") { st.stt?.cancel(); st.stt = null; youLive.replaceChildren(); if (st.phase === "listening") st.phase = "idle"; paint(); typeArea.focus(); }
    else { paint(); if (st.phase === "idle" && st.handsFree) startListening(); }
  }

  async function collectAnswer() {
    if (st.mode === "type") {
      const text = typeArea.value.trim();
      return { text, meta: { latency_s: st.typedStart ? (st.typedStart - st.listenStart) / 1000 : null } };
    }
    if (!st.stt) return { text: "", meta: {} };
    const stt = st.stt; st.stt = null;
    const startedAt = stt.firstAt;
    const text = await stt.finish();
    const now = performance.now();
    return { text, meta: { stt: stt.kind, speak_s: startedAt ? (now - startedAt) / 1000 : null, latency_s: startedAt ? (startedAt - st.listenStart) / 1000 : null } };
  }

  // a short "Okay." / "Hmm." while the interviewer thinks, like a person on a call
  let fillerAt = 0;
  async function maybeFiller() {
    const who = st.speaker;
    const pool = st.fillers[who];
    if (!pool || !pool.length || Math.random() < 0.4 || performance.now() - fillerAt < 9000) return null;
    const f = pool[Math.floor(Math.random() * pool.length)];
    fillerAt = performance.now();
    speak(f.text, { ...voiceOf(who), onStart: () => { tiles[who]?.el.classList.add("speaking"); } })
      .then(() => tiles[who]?.el.classList.remove("speaking"));
    return f.text;
  }

  async function submit(extra = {}) {
    if (st.sending || st.ended || st.phase === "gate" || st.phase === "lobby" || st.phase === "thinking") return;
    st.sending = true;
    const wasListening = st.phase === "listening";
    st.phase = "thinking"; paint();
    let ans = { text: "", meta: {} };
    let filler = null;
    const voiced = !extra.action && st.mode === "voice" && st.stt?.firstAt;
    if (voiced) filler = await maybeFiller();
    if (!extra.action || extra.useSpeech) ans = await collectAnswer();
    if (extra.cutIn) ans.meta.cut_in = true;
    if (extra.silent) ans.meta.silent_s = extra.silent;
    ans.meta.camera = isPhone ? null : !!(st.camera && camStream);
    if (filler) ans.meta.filler = filler;
    let text = (extra.text ? `${ans.text ? ans.text + " " : ""}${extra.text}` : ans.text).trim();
    if (!text && !extra.code && extra.action !== "silence") {
      st.sending = false;
      youLive.replaceChildren(h("span", { class: "interim" }, "I didn't catch that. Try again, or type your answer."));
      if (wasListening && st.mode === "voice") { startListening(); } else { st.phase = "idle"; paint(); }
      return;
    }
    youLive.replaceChildren();
    if (st.mode === "type" && !extra.action) typeArea.value = "";
    if (extra.action !== "silence") {
      st.transcript.push({ role: "candidate", text, code: extra.code || "", action: extra.action || "", ts: Date.now() / 1000 });
      setCaption("You", text.length > 220 ? text.slice(0, 220) + "…" : text);
      st.silenceCount = extra.action ? st.silenceCount : 0;
    }
    paint();
    const started = performance.now();
    st.noting = false;
    const noteTimer = setTimeout(() => { if (st.phase === "thinking") { st.noting = true; paintTiles(); } }, 5000);
    try {
      const reply = await api.turn(sid, { text, code: extra.code || "", action: extra.action || "", meta: ans.meta });
      // people take a beat before replying; a reply that comes back instantly feels robotic
      const wait = 700 + Math.random() * 500 - (performance.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      clearTimeout(noteTimer); st.noting = false;
      if (!alive) return;
      st.item = reply.item; st.progress = reply.progress; st.idx = reply.progress.index;
      if (st.stages[st.idx] && reply.item?.topic) st.stages[st.idx].topic = reply.item.topic;
      st.ended = reply.ended;
      const lines = reply.says?.length ? reply.says : [{ who: reply.speaker || "lead", text: reply.say }];
      for (const u of lines) u.log = true; // added to the transcript as each one is spoken
      st.sending = false;
      if (reply.notice) toast(reply.notice, "warn");
      if (reply.conduct) { toast(reply.conduct.text, reply.conduct.level === "warning" ? "err" : "warn"); paintConduct(reply.conduct_count); }
      if (st.item?.who && st.item.who !== st.speaker && !lines.some((u) => u.who === st.item.who)) st.speaker = st.item.who;
      await sayLines(lines);
    } catch (e) {
      clearTimeout(noteTimer); st.noting = false;
      st.sending = false;
      toast(`Couldn't reach the interviewer: ${e.message}`, "err");
      if (extra.action !== "silence") st.transcript.pop();
      if (st.mode === "type") typeArea.value = text;
      st.phase = "idle"; paint();
    }
  }

  function action(kind, text) {
    if (st.phase === "thinking" || st.phase === "gate" || st.phase === "lobby" || st.ended) return;
    stopSpeaking();
    submit({ action: kind, text, useSpeech: st.phase === "listening" });
  }

  function shareCode() {
    if (!st.code.trim()) { toast("Write some code first."); return; }
    stopSpeaking();
    const design = st.item?.kind === "design";
    submit({ code: st.code, text: design ? "I've sketched the design in the scratchpad." : "I've written the code. Please have a look.",
      useSpeech: st.phase === "listening", action: "" });
  }

  async function toggleCamera() {
    st.camera = !st.camera; prefs.set("camera", st.camera);
    if (st.camera && !camStream) {
      try { camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } }); }
      catch { toast("Camera not available.", "err"); st.camera = false; }
    }
    if (!st.camera && camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
    paint();
  }

  async function endEarly() {
    if (st.ended) return;
    const ok = await confirmBox("Leave the interview now?", "In a real interview this ends the round. You'll get feedback on what you answered so far; unanswered questions won't be scored.", "Leave and get feedback", "btn-danger");
    if (!ok) return;
    st.ended = true;
    stopSpeaking(); st.stt?.cancel();
    finish();
  }

  async function finish() {
    st.phase = "ended"; paint();
    chime(false);
    ctx.guard(null);
    cleanup();
    const loopId = session.config.loop_id;
    const lead = panel.lead;
    const overlay = h("div", { class: "overlay-start" }, h("div", { class: "card" },
      h("div", { class: "writing", style: "min-height:auto" }, h("div", {},
        h("div", { class: "pen" }, icon("pen")),
        h("h2", {}, "You left the meeting"),
        h("p", { class: "muted mt" }, loopId ? "The panel is discussing your round…" : `${firstOf(lead.name)} is filling the feedback form…`),
        h("div", { class: "row mt", style: "justify-content:center" }, h("span", { class: "spinner" }))))));
    root.append(overlay);
    try { await api.end(sid); } catch (e) { toast(e.message, "err"); }
    go(loopId ? `/loop/${loopId}` : `/report/${sid}`, { replace: true, force: true });
  }

  // join / leave sounds, like a meeting app
  function chime(up) {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const notes = up ? [660, 880] : [660, 440];
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, ac.currentTime + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.12, ac.currentTime + i * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.14 + 0.22);
        o.connect(g).connect(ac.destination);
        o.start(ac.currentTime + i * 0.14); o.stop(ac.currentTime + i * 0.14 + 0.25);
      });
      setTimeout(() => ac.close().catch(() => {}), 900);
    } catch { /* no audio */ }
  }

  // ------------------------------------------------------------ keyboard
  function onKey(e) {
    if (e.target.matches?.("textarea, input")) {
      if (e.target === typeArea && e.key === "Enter" && e.ctrlKey) { e.preventDefault(); submit(); }
      return;
    }
    if (e.code === "Space") { e.preventDefault(); onMic(); }
    else if (e.key === "Escape") { if (st.phase === "speaking") stopSpeaking(); }
  }
  typeArea.addEventListener("input", () => { if (!st.typedStart) st.typedStart = performance.now(); });
  document.addEventListener("keydown", onKey);

  // ------------------------------------------------------------ lifecycle
  function cleanup() {
    clearInterval(tick); cancelAnimationFrame(raf); clearInterval(st.rambleTimer);
    document.removeEventListener("keydown", onKey);
    st.stt?.cancel(); stopSpeaking();
    camStream?.getTracks().forEach((t) => t.stop()); camStream = null;
    mic.close();
  }
  ctx.onLeave(() => { alive = false; cleanup(); });
  ctx.guard(async () => {
    if (st.ended) return true;
    return confirmBox("Leave the interview?", "The interview stays open in History and you can resume it later.", "Leave", "btn-danger");
  });

  // pre-join screen (the click also unlocks audio in the browser)
  const fresh = sessionStorage.getItem(`fresh:${sid}`);
  const lead = panel[session.item?.who === "hr" && !session.present ? "hr" : (session.present || ["lead"])[0]] || panel.lead;
  const preview = h("div", { class: "prejoin-cam" });
  const gate = h("div", { class: "overlay-start" }, h("div", { class: "card prejoin" },
    h("div", { class: "eyebrow" }, isPhone ? "Telephonic round" : "Video interview"),
    h("h2", { class: "mt", style: "margin-top:8px" }, fresh ? `${rnd.title} · ${session.company_name}` : "Rejoin your interview"),
    h("p", { class: "muted", style: "margin-top:6px" }, `${session.config.role} · ${session.config.minutes} min${loopTag}`),
    isPhone ? null : preview,
    h("p", { class: "small mt", style: "color:var(--text-2)" }, st.mode === "voice"
      ? "Answer out loud once the interviewer finishes speaking. Headphones on, quiet room. Allow the microphone when asked."
      : "You're in typing mode. You can switch to voice with the keyboard button any time."),
    h("div", { class: "row mt", style: "justify-content:center;gap:10px" },
      h("button", { class: "btn btn-ghost", onclick: () => go("/") }, "Not now"),
      h("button", { class: "btn btn-primary btn-lg", id: "join", onclick: join }, icon(isPhone ? "phone" : "video"), isPhone ? "Answer call" : "Join now"))));
  stageArea.append(gate);
  if (!isPhone && st.camera) {
    navigator.mediaDevices?.getUserMedia({ video: { width: 640, height: 480 } }).then((s) => {
      if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
      camStream = s;
      const v = h("video", { autoplay: true, muted: true, playsinline: true }); v.srcObject = s; preview.replaceChildren(v);
    }).catch(() => { st.camera = false; preview.replaceChildren(h("div", { class: "muted small" }, "Camera unavailable")); });
  } else if (!isPhone) {
    preview.replaceChildren(h("div", { class: "muted small row", style: "gap:8px;justify-content:center" }, icon("videoOff"), "Camera is off · interviewers usually ask you to turn it on"));
  }

  // natural fillers for each panel member, synthesised in the background
  function loadFillers() {
    for (const who of Object.keys(panel)) st.fillers[who] = FILLERS.map((text) => ({ text }));
  }

  async function join() {
    sessionStorage.removeItem(`fresh:${sid}`);
    unlockAudio();
    gate.remove();
    try { // the round clock starts now (and time away from an unfinished call is not counted)
      const j = await api.join(sid);
      t0 = j.clock0 * 1000;
      if (j.progress) st.progress = j.progress;
    } catch { /* keep the old clock */ }
    joined = true;
    if (st.mode === "voice") { try { await mic.open(); } catch { toast("Microphone blocked: switching to typing.", "err"); st.mode = "type"; } }
    if (st.camera && !camStream && !isPhone) { try { camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } }); } catch { st.camera = false; } }
    st.present = new Set(session.present || [st.lastSay?.who || "lead"]);
    // real interviewers join a little late
    if (fresh) {
      st.phase = "lobby"; paint();
      captions.replaceChildren(h("span", { class: "muted" }, isPhone ? "Ringing…" : `Waiting for ${lead.name} to join…`));
      await new Promise((r) => setTimeout(r, 2500 + Math.random() * 3500));
      if (!alive) return;
      chime(true);
      captions.replaceChildren();
    }
    loadFillers();
    if (!st.transcript.length) st.transcript = session.transcript.slice();
    st.phase = "idle"; paint();
    if (session.start_notice && session.transcript.length <= 1) toast(session.start_notice, "warn");
    const last = st.transcript[st.transcript.length - 1];
    if (last && last.role === "interviewer") {
      // a fresh call plays the panel's opening line(s); on a rejoin the interviewer repeats only the question
      const tail = [];
      for (let i = st.transcript.length - 1; i >= 0 && st.transcript[i].role === "interviewer"; i--) tail.unshift(st.transcript[i]);
      if (!fresh) tail.splice(0, tail.length - 1);
      const lines = [];
      for (const t of tail) {
        lines.push({ who: t.who || "lead", text: t.text });
      }
      await sayLines(lines);
    } else afterSpeak();
  }

  paint();
  return root;
}
