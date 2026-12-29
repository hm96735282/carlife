// 書き出しファイルの形と、統合のしかた。画面や保存に依存しない
import { DOCS, FIELDS, maxOf } from './paper.js';
import { COSTS, LEVIES, TYPES, canShare } from './service.js';

// 版2から、金額が分からない給油（yen が0）を持てる。版3から、整備と車検の記録を持てる。
// 版4から、点検・保険・未分類の種類と、家計簿から取り込んだ記録（src と cat）を持てる。版5から、駐車場と高速料金の種類を持てる。
// 版6から、免許・講習の種類と、乗り物を決めない共通の記録（vehicleId が空）を持てる。
// 版7から、オイル交換に、フィルターを交換したかどうか（filter）を持てる。
// 版8から、車検証などの情報（paper）を持てる。
// 版9から、自動車税の種類を持てる。
// 版10から、本体代の種類を持てる。
// 版11から、税金の内訳（levy）と、まとめて入れた記録の印（visit）、修理の種類を持てる。
// 必要な版だけを書くので、古いアプリは、読めないファイルのときだけ更新を案内する
export const VERSION = 11;
const text = (v, n) => typeof v === 'string' && v.length <= n;
const day = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const pos = (v) => Number.isFinite(v) && v > 0;
const cost = (v) => v === null || (Number.isSafeInteger(v) && v >= 0);
const field = (f, v) => (f.as === 'date' ? day(v) : f.as === 'month' ? text(v, 7) && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(v) : text(v, maxOf(f)));
const CHECK = {
  vehicle: (d) => text(d.name, 40) && d.name.trim() !== '' && ['car', 'bike'].includes(d.type) && Number.isFinite(d.order),
  fill: (d) =>
    text(d.vehicleId, 200) && day(d.date) && pos(d.odo) && pos(d.litres) && (d.yen === 0 || pos(d.yen)) && typeof d.full === 'boolean' && typeof d.missed === 'boolean' && text(d.place, 200) && text(d.memo, 2000),
  service: (d) =>
    text(d.vehicleId, 200) && Object.hasOwn(TYPES, d.type) && day(d.date) && ['shop', 'self'].includes(d.by) && text(d.title, 200) && (d.odo === null || pos(d.odo)) && cost(d.yen) && Object.keys(COSTS).every((k) => cost(d[k])) && (d.until === '' || day(d.until)) && text(d.place, 200) && text(d.memo, 2000) &&
    (d.filter === undefined || (d.type === 'oil' && typeof d.filter === 'boolean')) &&
    (d.levy === undefined || (d.type === 'cartax' && Object.hasOwn(LEVIES, d.levy))) &&
    (d.visit === undefined || (text(d.visit, 200) && d.visit !== '')) &&
    (d.src === undefined || (Array.isArray(d.src) && d.src.length > 0 && d.src.every((x) => text(x, 200)) && text(d.cat, 200))),
  paper: (d) => text(d.vehicleId, 200) && Object.hasOwn(DOCS, d.doc) && Object.entries(d).every(([k, v]) => ['vehicleId', 'doc'].includes(k) || (Object.hasOwn(FIELDS, k) && field(FIELDS[k], v))),
};
const v11 = ({ kind, data: d }) => kind === 'service' && (d.type === 'repair' || d.levy !== undefined || d.visit !== undefined);
const v10 = ({ kind, data: d }) => kind === 'service' && d.type === 'body';
const v9 = ({ kind, data: d }) => kind === 'service' && d.type === 'cartax';
const v7 = ({ kind, data: d }) => kind === 'service' && d.filter !== undefined;
const v6 = ({ kind, data: d }) => kind === 'service' && d.type === 'license';
const v5 = ({ kind, data: d }) => kind === 'service' && ['park', 'toll'].includes(d.type);
const v4 = ({ kind, data: d }) => kind === 'service' && (!!d.src || ['check12', 'check24', 'check', 'insure', 'unsorted'].includes(d.type));
const strip = ({ id, kind, data, updatedAt, deleted }) => ({ id, kind, data, updatedAt, deleted: !!deleted });

export const packRecords = (records, createdAt = Date.now()) =>
  JSON.stringify({ app: 'carlife', version: records.some(v11) ? 11 : records.some(v10) ? 10 : records.some(v9) ? 9 : records.some((r) => r.kind === 'paper') ? 8 : records.some(v7) ? 7 : records.some(v6) ? 6 : records.some(v5) ? 5 : records.some(v4) ? 4 : records.some((r) => r.kind === 'service') ? 3 : records.some((r) => r.kind === 'fill' && r.data.yen === 0) ? 2 : 1, createdAt, records: records.map(strip) });

export function unpackRecords(s) {
  let j = null;
  try {
    j = JSON.parse(s);
  } catch {
    // 下の確認で知らせる
  }
  if (j?.app === 'kakeibo') throw new Error('これは家計簿アプリのファイルです。カーライフで書き出したファイルを選んでください');
  if (!j && /^\uFEFF?日付,区分,/.test(s)) throw new Error('これは家計簿に渡すファイルです。家計簿アプリの「CSVで入れる」で選んでください');
  if (j?.app !== 'carlife' || !Array.isArray(j.records)) throw new Error('このアプリで書き出したファイルではありません');
  if (!(j.version <= VERSION)) throw new Error('新しい版で作られたファイルです。アプリを更新してから読み込んでください');
  const ok = (r) =>
    r && text(r.id, 200) && r.id && Object.hasOwn(CHECK, r.kind) && r.data && typeof r.data === 'object' && Number.isSafeInteger(r.updatedAt) && r.updatedAt >= 0 && CHECK[r.kind](r.data);
  const cars = new Set(j.records.filter((r) => r?.kind === 'vehicle').map((r) => r.id));
  if (!j.records.every(ok) || !j.records.every((r) => r.kind === 'vehicle' || cars.has(r.data.vehicleId) || (r.kind === 'service' && r.data.vehicleId === '' && canShare(r.data.type))))
    throw new Error('ファイルの内容が壊れています。もう一度書き出してください');
  return { createdAt: j.createdAt, records: j.records.map(strip) };
}

// 同じ記録は、後から直した方を残す。どの順で何度読み込んでも結果は同じになる
const body = (r) => JSON.stringify([!!r.deleted, Object.entries(r.data).sort()]);
export const newer = (incoming, current) =>
  incoming.filter((r) => {
    const c = current.get(r.id);
    return !c || r.updatedAt > c.updatedAt || (r.updatedAt === c.updatedAt && body(r) > body(c));
  });
// ファイルには残っていて、この端末では消したことになっている記録。消した方が新しいので、読み込むだけでは戻らない
export const goneRecords = (incoming, current) =>
  incoming.filter((r) => {
    const c = current.get(r.id);
    return !r.deleted && !!c?.deleted && r.updatedAt <= c.updatedAt;
  });
