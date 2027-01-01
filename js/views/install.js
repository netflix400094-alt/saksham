// "Get the app": Saksham's link and QR code, a one-tap Install where the browser offers one, plain steps for each
// kind of device, and how updates arrive.
import { api, exportData, VERSION } from "../api.js";
import { setupCode } from "../setupcode.js";
import { IS_LOCAL, IS_STANDALONE, PLATFORM, installer, shareUrl } from "../site.js";
import { buildId, checkForUpdate } from "../updates.js";
import { h, icon, toast, toggle } from "../ui.js";

const KEYS = ["groq_key", "anthropic_key", "gemini_key", "openai_key", "openai_base", "openai_model", "provider", "sarvam_key", "tts_engine", "sarvam_voice_male", "sarvam_voice_female"];

/** The setup code (AI keys + profile basics) for another device, or "" when there is no key to carry. */
export async function deviceCode() {
  const data = await exportData({ includeKeys: true });
  const pick = Object.fromEntries(KEYS.filter((k) => data.settings[k]).map((k) => [k, data.settings[k]]));
  if (!pick.groq_key && !pick.anthropic_key && !pick.gemini_key && !pick.openai_key) return "";
  const p = data.profile || {};
  pick.profile = Object.fromEntries(["name", "experience_years", "current_role", "current_company", "current_ctc_lpa", "expected_ctc_lpa", "notice_days", "location"]
    .filter((k) => p[k] !== "" && p[k] != null).map((k) => [k, p[k]]));
  return setupCode(pick);
}

export async function qrImage(text, px = 220) {
  const { default: qrcode } = await import("../../vendor/qrcode.mjs");
  const qr = qrcode(0, "L");
  qr.addData(text);
  qr.make();
  const cell = Math.max(2, Math.floor(px / (qr.getModuleCount() + 4)));
  return h("img", { src: qr.createDataURL(cell, 2), alt: "QR code", width: px, height: px, class: "qr-img" });
}

const STEPS = {
  ios: {
    title: "iPhone or iPad", ic: "phone2",
    steps: [
      ["Point the ", h("b", {}, "Camera"), " at the QR code and tap the link. It opens in Safari."],
      ["Tap ", h("b", {}, "Copy setup code"), " on the page that opens (the Home Screen app keeps its own storage, so it needs your key once)."],
      ["Tap the ", h("b", {}, "Share"), " button ", icon("share", "inline-ic"), " at the bottom, scroll down, tap ", h("b", {}, "Add to Home Screen"), ", then ", h("b", {}, "Add"), "."],
      ["Open ", h("b", {}, "Saksham"), " from your Home Screen and tap ", h("b", {}, "Paste setup code"), ". Done."],
    ],
  },
  android: {
    title: "Android phone", ic: "phone2",
    steps: [
      ["Point the camera (or Google Lens) at the QR code and open the link in ", h("b", {}, "Chrome"), ". Your AI key comes along by itself."],
      ["Tap ", h("b", {}, "Install app"), " on the page, or Chrome's ", h("b", {}, "⋮"), " menu → ", h("b", {}, "Add to Home screen"), " → ", h("b", {}, "Install"), "."],
      ["Open ", h("b", {}, "Saksham"), " from your Home screen or app drawer."],
    ],
  },
  windows: {
    title: "Windows or Linux computer", ic: "monitor",
    steps: [
      ["Open the link in ", h("b", {}, "Edge"), " or ", h("b", {}, "Chrome"), "."],
      ["Click ", h("b", {}, "Install app"), " on the page, or the install icon at the right end of the address bar (Edge: ", h("b", {}, "⋯"), " → ", h("b", {}, "Apps"), " → ", h("b", {}, "Install Saksham"), ")."],
      ["Saksham gets its own window and an icon in the Start menu and taskbar. Right-click the taskbar icon → ", h("b", {}, "Pin"), " to keep it there."],
    ],
  },
  mac: {
    title: "Mac", ic: "monitor",
    steps: [
      ["Open the link in ", h("b", {}, "Safari"), ", then ", h("b", {}, "File"), " → ", h("b", {}, "Add to Dock"), " → ", h("b", {}, "Add"), "."],
      ["Or in Chrome / Edge: click the install icon at the right end of the address bar."],
      ["Open Saksham from the Dock or Launchpad."],
    ],
  },
};
STEPS.linux = STEPS.windows;

export async function render(ctx) {
  const url = shareUrl();
  const fromQr = ctx.query.get("from") === "qr";
  const head = h("div", { class: "page-head" }, h("div", {},
    h("h1", {}, "Get the Saksham app"),
    h("p", {}, "Saksham installs like an app on iPhone, Android, Windows, Mac and Linux, with its own icon. It keeps itself up to date everywhere.")));

  // ---------------------------------------------------------------- this device: install button / setup code
  const here = h("div", {});
  function paintHere() {
    const kids = [];
    if (IS_STANDALONE) {
      kids.push(h("div", { class: "notice teal" }, icon("check"), h("span", { class: "grow" }, h("b", {}, "You're using the installed app. "), "Nothing more to do on this device.")));
    } else if (PLATFORM === "ios" && !IS_LOCAL) {
      const code = sessionStorage.getItem("saksham.setup") || "";
      kids.push(h("div", { class: "card ios-sheet" },
        h("h3", {}, fromQr ? "Almost done: add Saksham to your Home Screen" : "Add Saksham to your Home Screen"),
        h("ol", { class: "steps" },
          code ? h("li", {}, h("span", {}, "Tap ", h("b", {}, "Copy setup code"), ". The Home Screen app needs it once.",
            h("div", { class: "mt" }, h("button", { class: "btn btn-primary", onclick: async () => {
              try { await navigator.clipboard.writeText(code); toast("Copied. Now add Saksham to your Home Screen.", "ok"); } catch { toast("Couldn't copy. Use Settings → Paste setup code later.", "warn"); }
            } }, icon("copy"), "Copy setup code")))) : null,
          h("li", {}, h("span", {}, "Tap ", h("b", {}, "Share"), " ", icon("share", "inline-ic"), " at the bottom of Safari, scroll down and tap ", h("b", {}, "Add to Home Screen"), " → ", h("b", {}, "Add"), ".")),
          h("li", {}, h("span", {}, "Open ", h("b", {}, "Saksham"), " from the Home Screen", code ? [" and tap ", h("b", {}, "Paste setup code"), "."] : ".")))));
    } else if (installer.prompt) {
      kids.push(h("div", { class: "notice teal" }, icon("download"), h("span", { class: "grow" }, h("b", {}, "Install Saksham on this device. "), "It gets its own icon and window."),
        h("button", { class: "btn btn-primary", onclick: async () => {
          const p = installer.prompt;
          installer.prompt = null;
          p.prompt();
          const { outcome } = await p.userChoice;
          if (outcome === "accepted") toast("Installed. Open Saksham from your home screen or Start menu.", "ok");
          paintHere();
        } }, icon("download"), "Install app")));
    }
    here.replaceChildren(...kids);
  }
  paintHere();
  const onReady = () => paintHere();
  window.addEventListener("install-ready", onReady);
  ctx.onLeave(() => window.removeEventListener("install-ready", onReady));

  // ---------------------------------------------------------------- the link and QR code for other devices
  const hasKey = !!(await deviceCode());
  let withKey = hasKey;
  const qrBox = h("div", {});
  async function paintQr() {
    if (!url) {
      qrBox.replaceChildren(h("div", { class: "notice" }, icon("info"), h("span", { class: "grow" },
        h("b", {}, "Saksham isn't online yet. "),
        "Phones can't reach this computer's copy (it only exists on this PC), so Saksham needs a web address first. Once it is published, its link and QR code show up here.")));
      return;
    }
    const code = withKey ? await deviceCode() : "";
    const link = code ? `${url}#/import?d=${code}` : url;
    const phone = PLATFORM === "ios" || PLATFORM === "android";
    qrBox.replaceChildren(h("div", { class: phone ? "qr-wrap qr-one" : "qr-wrap" }, phone ? null : await qrImage(link),
      h("div", { class: "grow stack-sm" },
        h("p", {}, phone ? [h("b", {}, "Saksham's link. "), "Open it on your other devices to add Saksham there too."] : [h("b", {}, "Scan with your phone's camera"), " to open Saksham there."]),
        h("a", { class: "link-out", href: url, target: "_blank", rel: "noopener" }, url),
        h("div", { class: "row row-wrap", style: "gap:8px" },
          h("button", { class: "btn btn-sm", onclick: async () => { try { await navigator.clipboard.writeText(url); toast("Link copied.", "ok"); } catch { toast("Couldn't copy: select the link and copy it.", "warn"); } } }, icon("copy"), "Copy link")),
        hasKey && !phone ? toggle(withKey, (v) => { withKey = v; paintQr(); }, "Bring my AI key and name along") : null,
        phone ? null : h("p", { class: "tiny muted" }, withKey
          ? "This QR code carries your AI key: scan it only with your own phone. The key stays in the link's # part, which is never sent to any server."
          : "Without the key, add it on the phone in Settings, or paste a setup code there."))));
  }
  await paintQr();

  // ---------------------------------------------------------------- steps per device, this kind first
  const order = [PLATFORM === "linux" ? "windows" : PLATFORM, ...["ios", "android", "windows", "mac"].filter((p) => p !== PLATFORM && !(PLATFORM === "linux" && p === "windows"))];
  const cards = order.map((k, i) => {
    const s = STEPS[k];
    return h("div", { class: `card install-card${i === 0 ? " this-device" : ""}` },
      h("div", { class: "row", style: "gap:10px" }, icon(s.ic), h("h3", {}, s.title), i === 0 ? h("span", { class: "badge green" }, "This device") : null),
      h("ol", { class: "steps" }, ...s.steps.map((parts) => h("li", {}, h("span", {}, ...parts)))));
  });

  // ---------------------------------------------------------------- updates
  const upd = h("span", { class: "small muted" });
  buildId().then((b) => { upd.textContent = `Version ${VERSION}${b ? ` · build ${b}` : ""}`; });
  const updates = h("div", { class: "card mt" },
    h("div", { class: "row", style: "gap:10px" }, icon("refresh"), h("h3", {}, "Updates are automatic")),
    h("p", { class: "sub mt" }, "When a new version of Saksham is put online, every phone and computer that has it downloads it in the background the next time Saksham opens, and switches to it when you move to another page. Never in the middle of an interview, and your interviews, profile and keys stay."),
    IS_LOCAL ? h("p", { class: "small muted mt" }, "This computer's copy runs straight from the Saksham folder, so it always has the newest files.") : null,
    h("div", { class: "row row-wrap mt", style: "gap:10px" }, upd,
      h("button", { class: "btn btn-sm btn-ghost", onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        const r = await checkForUpdate();
        toast(r === "found" ? "A new version is downloading. It opens when you move to another page." : r === "current" ? "You have the newest version." : r === "offline" ? "Couldn't check: no internet right now." : "This browser can't update apps in the background; just reload the page.", r === "found" || r === "current" ? "ok" : "warn");
        b.disabled = false;
      } }, icon("refresh"), "Check for updates")));

  const meta = await api.meta();
  return h("div", { class: "page" }, head, here,
    h("div", { class: "card mt" }, h("div", { class: "row", style: "gap:10px" }, icon("grid"), h("h3", {}, "Your link")),
      h("p", { class: "sub" }, `The same app everywhere: ${meta.bank_total} questions, AI interviewer and voice. Each device keeps its own interviews; move them with Settings → Back up / Restore.`),
      qrBox),
    h("h3", { class: "section-title mt-lg" }, "Add it to your home screen"),
    h("div", { class: "grid g2 install-grid" }, ...cards),
    updates);
}
