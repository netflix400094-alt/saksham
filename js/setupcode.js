// Moving keys between the user's own devices: a compact code (in a QR link or pasted) that carries the AI keys and
// a few profile basics. The link puts it in the URL #fragment, which browsers never send to any server.
import { api } from "./api.js";
import { IS_STANDALONE } from "./site.js";
import { toast } from "./ui.js";

const b64url = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export const setupCode = (obj) => "SK1." + b64url(JSON.stringify(obj));

export async function applySetupCode(code) {
  code = String(code || "").trim().replace(/^.*[#?&]d=/, "");
  if (!code.startsWith("SK1.")) throw new Error("That isn't a Saksham setup code.");
  let data;
  try { data = JSON.parse(unb64url(code.slice(4))); } catch { throw new Error("The setup code is incomplete. Copy it again."); }
  const keys = ["groq_key", "anthropic_key", "gemini_key", "openai_key", "openai_base", "openai_model", "provider", "sarvam_key", "tts_engine", "sarvam_voice_male", "sarvam_voice_female"];
  const upd = Object.fromEntries(keys.filter((k) => typeof data[k] === "string" && data[k]).map((k) => [k, data[k]]));
  if (!Object.keys(upd).length) throw new Error("The setup code has no keys in it.");
  await api.saveSettings(upd);
  const prof = await api.profile();
  if (data.profile && typeof data.profile === "object" && !prof.name) await api.saveProfile({ ...data.profile });
  window.dispatchEvent(new Event("engine-changed"));
}

/** Opened from the QR link (#/import?d=SK1...): apply it, take the code out of the address and history, and show
 * how to install the app. On iPhone the Home Screen app has its own storage, so the install page offers to copy
 * the code for it (kept only for this browser tab). */
export async function handleImportLink() {
  const m = location.hash.match(/^#\/import\?d=([\w.-]+)/);
  if (!m) return false;
  history.replaceState({}, "", `${location.pathname}#/${IS_STANDALONE ? "" : "install?from=qr"}`);
  try {
    await applySetupCode(m[1]);
    try { sessionStorage.setItem("saksham.setup", m[1]); } catch { /* private mode */ }
    return "ok";
  } catch (e) { return e.message; }
}

/** The "Paste setup code" button: reads the clipboard (the phone asks first), or asks for the code. */
export async function pasteSetupCode() {
  let text = "";
  try { text = await navigator.clipboard.readText(); } catch { /* not allowed or not supported */ }
  if (!/SK1\./.test(text)) text = prompt("Paste the setup code from your other device (Settings → Show setup QR code → Copy setup code):") || "";
  if (!text.trim()) return;
  try {
    await applySetupCode(text);
    toast("Your AI key is set up on this device.", "ok");
    setTimeout(() => location.reload(), 900);
  } catch (e) { toast(e.message, "err"); }
}
