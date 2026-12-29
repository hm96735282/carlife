// 端末のブラウザ内への保存（IndexedDB）。外部には何も送らない
import { newer, packRecords, unpackRecords } from './pack.js';

const recs = new Map(),
  meta = { vehicle: 'v-car', savedAt: null, dirtySince: null },
  channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('carlife') : null;
let idb,
  onChange = () => {};
// どの端末でも同じIDの2台から始める。更新時刻を最古にして、直した内容が必ず優先されるようにする
const SEED = [
  { id: 'v-car', kind: 'vehicle', data: { name: '車', type: 'car', order: 1 }, updatedAt: 1, deleted: false, dirty: 0 },
  { id: 'v-bike', kind: 'vehicle', data: { name: 'バイク', type: 'bike', order: 2 }, updatedAt: 1, deleted: false, dirty: 0 },
];

const openDB = () =>
  new Promise((ok, ng) => {
    const r = indexedDB.open('carlife', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('records', { keyPath: 'id' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
// 途中で失敗したら全部を取り消し、一部だけ書き換わった状態を残さない
const write = (fn) =>
  new Promise((ok, ng) => {
    const t = idb.transaction(['records', 'meta'], 'readwrite');
    fn(t.objectStore('records'), t.objectStore('meta'));
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => ng(t.error || new Error('端末に保存できませんでした'));
  });
const read = (store, m) =>
  new Promise((ok, ng) => {
    const r = idb.transaction(store).objectStore(store)[m]();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
async function load() {
  const [rs, ks, vs] = await Promise.all([read('records', 'getAll'), read('meta', 'getAllKeys'), read('meta', 'getAll')]);
  recs.clear();
  rs.forEach((r) => recs.set(r.id, r));
  ks.forEach((k, i) => {
    meta[k] = vs[i];
  });
}
async function save(rows, m = {}) {
  await write((s, t) => {
    rows.forEach((r) => s.put(r));
    Object.entries(m).forEach(([k, v]) => t.put(v, k));
  });
  rows.forEach((r) => recs.set(r.id, r));
  Object.assign(meta, m);
  channel?.postMessage(1);
}
export async function init(fn) {
  onChange = fn;
  idb = await openDB();
  await load();
  const add = SEED.filter((r) => !recs.has(r.id));
  if (add.length) await save(add);
  navigator.storage?.persist?.().catch(() => {});
  channel?.addEventListener('message', async () => {
    await load();
    onChange();
  });
}

const all = (kind) => [...recs.values()].filter((r) => r.kind === kind && !r.deleted).map((r) => ({ ...r.data, id: r.id }));
export const vehicles = () => all('vehicle').sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
export const vehicle = () => vehicles().find((v) => v.id === meta.vehicle) || vehicles()[0];
export const pickVehicle = (id) => save([], { vehicle: id });
export const fills = (vehicleId) => all('fill').filter((f) => f.vehicleId === vehicleId);
export const count = () => all('fill').length;
export const dirty = () => [...recs.values()].filter((r) => r.dirty).length;
export const info = () => ({ ...meta });

// 書き込み。元に戻すための関数を返す
export async function put(items) {
  const now = Date.now(),
    old = items.map((i) => recs.get(i.id)).map((r, i) => r || { ...items[i], deleted: true });
  await save(
    items.map((i) => ({ id: i.id, kind: i.kind, data: i.data, deleted: !!i.deleted, dirty: 1, updatedAt: Math.max(now, (recs.get(i.id)?.updatedAt || 0) + 1) })),
    meta.dirtySince ? {} : { dirtySince: now },
  );
  return () => put(old.map(({ id, kind, data, deleted }) => ({ id, kind, data, deleted })));
}
export const remove = (ids) => put(ids.map((id) => ({ ...recs.get(id), deleted: true })));

export function makePack() {
  const rows = [...recs.values()];
  return { text: packRecords(rows), at: new Map(rows.map((r) => [r.id, r.updatedAt])) };
}
// 書き出しのあいだに変わった記録は、未保存のまま残す
export async function markSaved({ at }) {
  const rows = [...recs.values()].filter((r) => r.dirty && at.get(r.id) === r.updatedAt).map((r) => ({ ...r, dirty: 0 })),
    left = dirty() - rows.length;
  await save(rows, { savedAt: Date.now(), dirtySince: left ? Date.now() : null });
}
export function readPack(s) {
  const p = unpackRecords(s);
  return { ...p, rows: newer(p.records, recs) };
}
export const applyPack = (rows) => save(newer(rows, recs).map((r) => ({ ...r, dirty: 0 })));
