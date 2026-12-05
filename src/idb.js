// IndexedDB mínimo con la interfaz que usa offline.js: get, put, del, all.
const DB = 'callejea';
let dbp;

function open() {
  dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { for (const s of ['saves', 'details']) req.result.createObjectStore(s); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const idb = {
  get: (s, k) => run(s, 'readonly', (os) => os.get(k)),
  put: (s, k, v) => run(s, 'readwrite', (os) => os.put(v, k)),
  del: (s, k) => run(s, 'readwrite', (os) => os.delete(k)),
  all: (s) => run(s, 'readonly', (os) => os.getAll()),
};

export const offlineDeps = () => ({ caches: globalThis.caches, idb, fetch: globalThis.fetch.bind(globalThis) });
