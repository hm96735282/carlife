// 端末のブラウザ内への保存（IndexedDB）。外部には何も送らない
import { goneRecords, newer, packRecords, unpackRecords } from './pack.js';

const recs = new Map(),
  meta = { vehicle: 'v-car', savedAt: null, dirtySince: null },
  channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('carlife') : null;
let idb,
  ready = false,
  onChange = () => {};
// 記録を読み終えたか。読み終える前の「0件」を、本当の件数として見せないために使う
export const isReady = () => ready;
// 「読んで書き戻す」処理を1つずつ順に行い、同時に動いたときに片方の変更が消えるのを防ぐ
let queue = Promise.resolve();
const inOrder = (fn) => {
  const p = queue.then(fn);
  queue = p.catch(() => {});
  return p;
};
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
    r.onsuccess = () => {
      const d = r.result;
      d.onclose = () => {
        if (idb === d) idb = null;
      };
      d.onversionchange = () => {
        d.close();
        if (idb === d) idb = null;
      };
      ok(d);
    };
    r.onerror = () => ng(r.error);
  });
// 長く開いたままの画面では、ブラウザが保存場所との接続を切ることがある。切れていたら1回だけつなぎ直す
async function begin(stores, mode) {
  idb ??= await openDB();
  try {
    return idb.transaction(stores, mode);
  } catch {
    idb = await openDB();
    return idb.transaction(stores, mode);
  }
}
// 途中で失敗したら全部を取り消し、一部だけ書き換わった状態を残さない
const write = async (fn) => {
  const t = await begin(['records', 'meta'], 'readwrite');
  return new Promise((ok, ng) => {
    fn(t.objectStore('records'), t.objectStore('meta'));
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => ng(t.error || new Error('端末に保存できませんでした'));
  });
};
const read = async (store, m) => {
  const t = await begin(store, 'readonly');
  return new Promise((ok, ng) => {
    const r = t.objectStore(store)[m]();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
};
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
  await inOrder(async () => {
    await load();
    if (SEED.every((r) => recs.has(r.id))) return;
    // 足りない分だけを足す。すでにある記録は決して上書きしない
    await write((s) =>
      SEED.forEach((r) => {
        const q = s.getKey(r.id);
        q.onsuccess = () => {
          if (q.result === undefined) s.put(r);
        };
      }),
    );
    await load();
  });
  ready = true;
  navigator.storage?.persist?.().catch(() => {});
  channel?.addEventListener('message', async () => {
    await inOrder(load);
    onChange();
  });
}

const all = (kind) => [...recs.values()].filter((r) => r.kind === kind && !r.deleted).map((r) => ({ ...r.data, id: r.id }));
// 消した乗り物でも、別の端末で付けた記録が統合で入ってきたら、見えなくならないように一覧へ戻す
export const vehicles = () => {
  const used = new Set([...all('fill'), ...all('service'), ...all('paper')].map((f) => f.vehicleId));
  return [...recs.values()].filter((r) => r.kind === 'vehicle' && (!r.deleted || used.has(r.id))).map((r) => ({ ...r.data, id: r.id })).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
};
export const vehicle = () => vehicles().find((v) => v.id === meta.vehicle) || vehicles()[0];
export const pickVehicle = (id) => inOrder(() => save([], { vehicle: id }));
export const fills = (vehicleId) => all('fill').filter((f) => f.vehicleId === vehicleId);
// 乗り物の履歴に出す記録。共通の記録も含める。ownServices は、その乗り物だけの記録
export const services = (vehicleId) => all('service').filter((x) => x.vehicleId === vehicleId || !x.vehicleId);
export const ownServices = (vehicleId) => all('service').filter((x) => x.vehicleId === vehicleId);
export const allServices = () => all('service');
// 家計簿から取り込んだ支出のID → その記録が今もあるか。消した記録は false
export const booked = () => {
  const m = new Map();
  for (const r of recs.values()) if (r.kind === 'service') for (const id of r.data.src || []) m.set(id, !r.deleted || !!m.get(id));
  return m;
};
// 車検証などの情報。1台に1つ
export const paper = (vehicleId) => all('paper').find((x) => x.vehicleId === vehicleId);
export const paperCount = () => all('paper').length;
export const count = () => all('fill').length;
export const serviceCount = () => all('service').length;
export const dirty = () => [...recs.values()].filter((r) => r.dirty).length;
export const info = () => ({ ...meta });

// 書き込み。元に戻すための関数を返す
export const put = (items) => inOrder(async () => {
  const now = Date.now(),
    old = items.map((i) => recs.get(i.id)).map((r, i) => r || { ...items[i], deleted: true });
  await save(
    items.map((i) => ({ id: i.id, kind: i.kind, data: i.data, deleted: !!i.deleted, dirty: 1, updatedAt: Math.max(now, (recs.get(i.id)?.updatedAt || 0) + 1) })),
    meta.dirtySince ? {} : { dirtySince: now },
  );
  return () => put(old.map(({ id, kind, data, deleted }) => ({ id, kind, data, deleted })));
});
// 車検証の情報は、氏名や住所を端末や書き出しファイルに残さないよう、中身も消す。取り消すときは put が元の内容を戻す
export const remove = (ids) =>
  put(ids.map((id) => {
    const r = recs.get(id);
    return { ...r, ...(r.kind === 'paper' && { data: { vehicleId: r.data.vehicleId, doc: r.data.doc } }), deleted: true };
  }));

export function makePack() {
  const rows = [...recs.values()];
  return { text: packRecords(rows), at: new Map(rows.map((r) => [r.id, r.updatedAt])) };
}
// 書き出しのあいだに変わった記録は、未保存のまま残す
export const markSaved = ({ at }) => inOrder(async () => {
  const rows = [...recs.values()].filter((r) => r.dirty && at.get(r.id) === r.updatedAt).map((r) => ({ ...r, dirty: 0 })),
    left = dirty() - rows.length;
  await save(rows, { savedAt: Date.now(), dirtySince: left ? Date.now() : null });
});
export function readPack(s) {
  const p = unpackRecords(s);
  return {
    ...p,
    rows: newer(p.records, recs),
    fills: p.records.filter((r) => r.kind === 'fill' && !r.deleted).length,
    services: p.records.filter((r) => r.kind === 'service' && !r.deleted).length,
    papers: p.records.filter((r) => r.kind === 'paper' && !r.deleted).length,
    gone: goneRecords(p.records, recs).map(({ id, kind, data }) => ({ id, kind, data })),
  };
}
export const applyPack = (rows) => inOrder(() => {
  const add = newer(rows, recs).map((r) => ({ ...r, dirty: 0 })),
    ids = new Set(add.map((r) => r.id));
  // 未保存の変更がファイルの内容に置き換わって残らなければ、未保存の期間も数え直す
  return save(add, [...recs.values()].some((r) => r.dirty && !ids.has(r.id)) ? {} : { dirtySince: null });
});
