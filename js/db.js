// Warstwa trwałości (IndexedDB). Każdy rekord ma updatedAt – przygotowanie pod przyszłą synchronizację.
export const STORES = ['accounts', 'transactions', 'refundLinks', 'categories', 'rules', 'budgets', 'obligations', 'payments', 'overpayments', 'houseItems', 'imports', 'settings'];
let db;
const done = tx => new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => fail(tx.error); });

export function open() {
  return new Promise((ok, fail) => {
    const req = indexedDB.open('home-finance', 1);
    req.onupgradeneeded = () => STORES.forEach(s => req.result.objectStoreNames.contains(s) || req.result.createObjectStore(s, { keyPath: 'id' }));
    req.onsuccess = () => { db = req.result; db.onversionchange = () => db.close(); ok(); };
    req.onerror = () => fail(req.error);
  });
}

export async function loadAll() {
  const tx = db.transaction(STORES), out = {};
  for (const s of STORES) {
    const req = tx.objectStore(s).getAll();
    req.onsuccess = () => { out[s] = req.result; };
  }
  await done(tx);
  return out;
}

/** Atomowy zapis wielu zmian: {put: {store: [rekordy]}, del: {store: [id]}, replace: bool} */
export async function write({ put = {}, del = {}, replace = false }) {
  const names = replace ? STORES : [...new Set([...Object.keys(put), ...Object.keys(del)])];
  if (!names.length) return;
  const tx = db.transaction(names, 'readwrite'), now = Date.now();
  if (replace) names.forEach(s => tx.objectStore(s).clear());
  for (const [s, ids] of Object.entries(del)) ids.forEach(id => tx.objectStore(s).delete(id));
  for (const [s, records] of Object.entries(put)) records.forEach(r => tx.objectStore(s).put({ ...r, updatedAt: now }));
  await done(tx);
}
