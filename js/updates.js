// Keeps every copy of Saksham up to date by itself (phones, installed apps, browsers).
// A copy looks for a new version when it opens, when it comes back on screen and every 30 minutes. A new version
// downloads in the background as a whole (sw.js lists every file) and takes over at the next safe moment: when you
// move to another page or reopen the app. Never in the middle of an interview.
import { toast } from "./ui.js";

let reg = null;
let ready = false;   // a new version is installed and waits for a safe moment
let hiddenAt = 0;
let lastCheck = 0;
const inInterview = () => /^#\/room\//.test(location.hash);

function reloadNow() {
  try { sessionStorage.setItem("saksham.updated", "1"); } catch { /* private mode */ }
  location.reload();
}

/** The router asks this before it shows another page: a waiting update loads instead (never into an interview). */
export function reloadIfUpdated(toInterview) {
  if (!ready || toInterview) return false;
  reloadNow();
  return true;
}

/** "current", "found" (a new version is coming), "offline" or "none" (no offline support in this browser). */
export async function checkForUpdate() {
  if (!reg) return "none";
  lastCheck = Date.now();
  try { await reg.update(); } catch { return "offline"; }
  return ready || reg.installing || reg.waiting ? "found" : "current";
}

/** This version's build: the name of its offline cache ("saksham-<hash of every file>"). */
export async function buildId() {
  try { return ((await caches.keys()).filter((k) => k.startsWith("saksham-")).pop() || "").slice(8); } catch { return ""; }
}

export function startUpdates() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  try {
    if (sessionStorage.getItem("saksham.updated")) {
      sessionStorage.removeItem("saksham.updated");
      setTimeout(() => toast("Saksham is updated to the newest version.", "ok"), 900);
    }
  } catch { /* private mode */ }
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) ready = true; // the very first install has nothing to replace
  });
  const adopt = (w) => w?.addEventListener("statechange", () => {
    if (w.state === "installed" && navigator.serviceWorker.controller) w.postMessage("skip-waiting");
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then((r) => {
      reg = r;
      lastCheck = Date.now();
      if (r.waiting && navigator.serviceWorker.controller) r.waiting.postMessage("skip-waiting");
      adopt(r.installing);
      r.addEventListener("updatefound", () => adopt(r.installing));
    }).catch(() => { /* private mode etc.: the app still works online */ });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    // back after a while (phones keep apps in memory for days): like opening it again
    if (ready && !inInterview() && hiddenAt && Date.now() - hiddenAt > 5 * 60e3) { reloadNow(); return; }
    if (Date.now() - lastCheck > 10 * 60e3) checkForUpdate();
  });
  setInterval(() => { if (document.visibilityState === "visible") checkForUpdate(); }, 30 * 60e3);
}
