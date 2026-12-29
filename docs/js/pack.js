// 書き出しファイルの形と、統合のしかた。画面や保存に依存しない
// 版2から、金額が分からない給油（yen が0）を持てる。版1のアプリは読み込まずに更新を案内する
export const VERSION = 2;
const text = (v, n) => typeof v === 'string' && v.length <= n;
const day = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const pos = (v) => Number.isFinite(v) && v > 0;
const CHECK = {
  vehicle: (d) => text(d.name, 40) && d.name.trim() !== '' && ['car', 'bike'].includes(d.type) && Number.isFinite(d.order),
  fill: (d) =>
    text(d.vehicleId, 200) && day(d.date) && pos(d.odo) && pos(d.litres) && (d.yen === 0 || pos(d.yen)) && typeof d.full === 'boolean' && typeof d.missed === 'boolean' && text(d.place, 200) && text(d.memo, 2000),
};
const strip = ({ id, kind, data, updatedAt, deleted }) => ({ id, kind, data, updatedAt, deleted: !!deleted });

export const packRecords = (records, createdAt = Date.now()) =>
  JSON.stringify({ app: 'carlife', version: records.some((r) => r.kind === 'fill' && r.data.yen === 0) ? 2 : 1, createdAt, records: records.map(strip) });

export function unpackRecords(s) {
  let j = null;
  try {
    j = JSON.parse(s);
  } catch {
    // 下の確認で知らせる
  }
  if (j?.app !== 'carlife' || !Array.isArray(j.records)) throw new Error('このアプリで書き出したファイルではありません');
  if (!(j.version <= VERSION)) throw new Error('新しい版で作られたファイルです。アプリを更新してから読み込んでください');
  const ok = (r) =>
    r && text(r.id, 200) && r.id && Object.hasOwn(CHECK, r.kind) && r.data && typeof r.data === 'object' && Number.isSafeInteger(r.updatedAt) && r.updatedAt >= 0 && CHECK[r.kind](r.data);
  const cars = new Set(j.records.filter((r) => r?.kind === 'vehicle').map((r) => r.id));
  if (!j.records.every(ok) || !j.records.every((r) => r.kind !== 'fill' || cars.has(r.data.vehicleId)))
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
