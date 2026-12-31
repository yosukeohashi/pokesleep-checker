// 読み取りに使ったスクショを、個体と一緒に端末（IndexedDB）にしまう。同期はしない
const DB = 'pks2_shots', STORE = 'shots';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('この端末では画像を保存できません')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
let dbP: Promise<IDBDatabase> | null = null;
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await (dbP ||= open().catch(e => { dbP = null; throw e; }));
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const q = fn(t.objectStore(STORE));
    // 書きこみは、しまい終わった（complete）ときに終わりとする。容量不足などで止まったら失敗にする
    t.oncomplete = () => res(q.result);
    t.onabort = () => rej(t.error || new Error('保存できませんでした'));
    t.onerror = () => rej(t.error || q.error);
  });
}
export interface Shot { url: string; ts: number }
export const putShot = (id: string, url: string) => tx('readwrite', s => s.put({ url, ts: Date.now() } as Shot, id)).catch(() => undefined);
export const getShot = (id: string) => tx<Shot | undefined>('readonly', s => s.get(id)).catch(() => undefined);
export const delShot = (id: string) => tx('readwrite', s => s.delete(id)).catch(() => undefined);
export const clearShots = () => tx('readwrite', s => s.clear()).catch(() => undefined);
export const shotKeys = () => tx<IDBValidKey[]>('readonly', s => s.getAllKeys()).catch(() => [] as IDBValidKey[]);

// 読み取った直後の画像。次に保存した個体に付ける（手でポケモンを選び直したら捨てる）
let pending: string | null = null;
export const setPendingShot = (url: string | null) => { pending = url; };
export const takePendingShot = () => { const p = pending; pending = null; return p; };
