import { api } from "./api.js";
import { route, start } from "./router.js";
import { $, h, hydrateIcons, toast } from "./ui.js";
import { handleImportLink } from "./setupcode.js";
import "./site.js";
import { startUpdates } from "./updates.js";
import * as home from "./views/home.js";
import * as setup from "./views/setup.js";
import * as real from "./views/real.js";
import * as loopView from "./views/loop.js";
import * as room from "./views/room.js";
import * as report from "./views/report.js";
import * as historyView from "./views/history.js";
import * as library from "./views/library.js";
import * as profile from "./views/profile.js";
import * as settings from "./views/settings.js";
import * as install from "./views/install.js";

route(/^\/$/, home, "home");
route(/^\/new$/, setup, "new");
route(/^\/real$/, real, "real");
route(/^\/loop\/([\w-]+)$/, loopView, "real");
route(/^\/room\/([\w-]+)$/, room, null);
route(/^\/report\/([\w-]+)$/, report, "history");
route(/^\/history$/, historyView, "history");
route(/^\/library$/, library, "library");
route(/^\/profile$/, profile, "profile");
route(/^\/settings$/, settings, "settings");
route(/^\/install$/, install, "install");

async function refreshEngineBadge() {
  try {
    const m = await api.meta(true);
    const on = m.provider !== "offline";
    $("#engine-badge").replaceChildren(h("a", { href: "/settings", "data-link": true, class: "engine-pill" },
      h("span", { class: `dot ${on ? "on" : "warn"}` }),
      h("span", {}, h("b", {}, on ? m.provider_labels[m.provider] : "Offline interviewer"),
        on ? "AI interviewer active" : "Add an AI key for real conversation")));
  } catch { /* storage not ready */ }
}

// offline support, "install the app" and automatic updates (see updates.js)
startUpdates();

hydrateIcons(document);
window.addEventListener("engine-changed", refreshEngineBadge);
(async () => {
  const imported = await handleImportLink(); // a setup QR from another device
  if (imported === "ok") setTimeout(() => toast("Your AI keys are set up on this device.", "ok"), 600);
  else if (imported) setTimeout(() => toast(imported, "err"), 600);
  refreshEngineBadge();
  start();
})();
