// Where this copy of Saksham runs, and where it lives online.
// PUBLIC_URL is filled in by tools/publish.py when the app is put online: phones open that address, and every
// installed copy (phones, other computers) updates itself from it.
export const PUBLIC_URL = "https://netflix400094-alt.github.io/saksham/";

export const IS_LOCAL = /^(localhost|127\.|\[::1\])/.test(location.hostname);
/** The address to give other devices: this one when it is already online, else the published one ("" = not online). */
export const shareUrl = () => (IS_LOCAL ? PUBLIC_URL : `${location.origin}${location.pathname}`);

const UA = navigator.userAgent;
export const PLATFORM = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? "ios"
  : /Android/.test(UA) ? "android" : /Mac OS X/.test(UA) ? "mac" : /Windows/.test(UA) ? "windows" : "linux";
/** Opened as an installed app (home screen, dock, Start menu), not in a browser tab. */
export const IS_STANDALONE = (typeof matchMedia === "function" && matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay)").matches)
  || navigator.standalone === true;

// Chrome and Edge (Android, Windows, Mac, Linux) offer their own "install" dialog: keep it for our Install button.
export const installer = { prompt: null };
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installer.prompt = e;
  window.dispatchEvent(new Event("install-ready"));
});
window.addEventListener("appinstalled", () => { installer.prompt = null; window.dispatchEvent(new Event("install-ready")); });
