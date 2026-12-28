// On-device storage: IndexedDB (sessions, loops, settings/profile). Nothing leaves the device except the
// AI calls the user configured. Falls back to memory + localStorage if IndexedDB is unavailable.

const DB_NAME = "saksham";
const STORES = ["sessions", "loops", "kv"];
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") { resolve(null); return; }
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, s === "kv" ? undefined : { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbp;
}

// ---------------------------------------------------------------- fallback (no IndexedDB)
const mem = { sessions: new Map(), loops: new Map(), kv: new Map() };
const LS = "saksham.fallback.";
function lsLoad(store) {
  if (mem[store].size) return;
  try { const all = JSON.parse(localStorage.getItem(LS + store) || "{}"); for (const [k, v] of Object.entries(all)) mem[store].set(k, v); } catch { /* ignore */ }
}
function lsSave(store) {
  try { localStorage.setItem(LS + store, JSON.stringify(Object.fromEntries(mem[store]))); } catch { /* quota: memory only */ }
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const os = t.objectStore(store);
    let out;
    const r = fn(os);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function get(store, key) {
  const db = await open();
  if (!db) { lsLoad(store); return structuredClone(mem[store].get(key)); }
  return tx(db, store, "readonly", (os) => os.get(key));
}

export async function put(store, value, key) {
  const db = await open();
  if (!db) { lsLoad(store); mem[store].set(key ?? value.id, structuredClone(value)); lsSave(store); return; }
  await tx(db, store, "readwrite", (os) => (store === "kv" ? os.put(value, key) : os.put(value)));
}

export async function del(store, key) {
  const db = await open();
  if (!db) { lsLoad(store); mem[store].delete(key); lsSave(store); return; }
  await tx(db, store, "readwrite", (os) => os.delete(key));
}

export async function all(store) {
  const db = await open();
  if (!db) { lsLoad(store); return [...mem[store].values()].map((v) => structuredClone(v)); }
  return (await tx(db, store, "readonly", (os) => os.getAll())) || [];
}

export async function clear(store) {
  const db = await open();
  if (!db) { mem[store].clear(); lsSave(store); return; }
  await tx(db, store, "readwrite", (os) => os.clear());
}

/** Ask the browser not to evict our data under storage pressure (best effort). */
export async function persist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* ignore */ }
}
