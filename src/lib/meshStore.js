// Загруженные 3D-модели (STL/OBJ) хранятся в IndexedDB браузера: метка модели лежит в параметрах деталей листа,
// а сама сетка (мегабайты) — здесь, и окно «3D конструктор» достаёт её по метке при возврате к листу.
// В библиотеку «3D модели» сетка кладётся целиком (encodeMesh) — она переносится между браузерами.
const DB_NAME = "dxf-meshes";
const STORE = "meshes";
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new Error("no_indexeddb")); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}
export async function putMesh(key, mesh) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ name: mesh.name || "", verts: mesh.verts, idx: mesh.idx }, key);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}
export async function getMesh(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}
