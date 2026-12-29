// 家計簿アプリに渡すファイル。家計簿の「CSVで入れる」で読める形にする。画面や保存に依存しない。
//   ・家計簿は、日付・金額・名前・相手が同じ行を同じ記録とみなすので、同じ期間を何度渡しても二重にならない
//   ・家計簿から取り込んだ記録（src がある）は、元の支出が家計簿にあるので渡さない
//   ・「集計タグ」と「記録ID」は、家計簿が今は読まない列。家計簿が対応すれば、直した記録も二重にならずに更新できる
import { COSTS, INSPECTS, TYPES, splitLegal } from './service.js';

export const COLS = ['日付', '区分', '金額', '名前', '相手', 'カテゴリ', '口座', '売った数', '売る前の数', 'メモ', '集計タグ', '記録ID'];
const TOP = '車・バイク',
  TAX = { car: ['自動車税'], kei: ['軽自動車税'], weight: ['自動車重量税', '重量税'], stamp: ['検査手数料'], env: ['環境性能割'], other: [null, '税金'] },
  // 本体代の小カテゴリ。内容の言葉から決め、分からなければ「本体代」のままにする
  BODY = [
    ['届出代行料', /代行/],
    ['利息', /利息|金利/],
    ['リサイクル料金', /リサイクル/],
    ['手数料', /登録|車庫証明|手数料/],
    ['付属品代', /付属品|オプション/],
    ['本体価格', /本体|車両(代|価格)/],
  ];
const cat = (...l) => [TOP, ...l].filter(Boolean);
// 1件の記録を、家計簿の支出の行にする。part は、1件を分けたときの行の印
function linesOf(x, bike) {
  const label = TYPES[x.type],
    // 種類の名前だけでは何か分からない支出は、内容を名前にする。整備は、種類と内容を並べる
    own = x.title || label,
    full = x.title && x.title !== label ? `${label} ${x.title}` : label,
    one = (c, name = own) => [{ yen: x.yen, name, cat: c, part: '' }];
  if (INSPECTS.includes(x.type)) {
    const l = splitLegal([x]);
    // 内訳が合計より多い記録は分けられないので、総額を1行で渡す
    return l.map((r) =>
      r.type === 'insure'
        ? { yen: r.yen, name: COSTS.insurance, cat: cat('保険', '自賠責保険料'), part: 'insurance' }
        : r.type === 'cartax'
          ? { yen: r.yen, name: TAX[r.levy].at(-1), cat: cat('税金', TAX[r.levy][0]), part: r.levy === 'weight' ? 'tax' : 'stamp' }
          : { yen: r.yen, name: full, cat: cat('点検・車検'), part: '' },
    );
  }
  switch (x.type) {
    case 'wash':
      return one(cat('洗車'));
    case 'park':
      return one(cat('駐車場'));
    case 'toll':
      return one(cat('高速料金'));
    case 'license':
      return one(cat('免許・教習'));
    case 'goods':
      return one(cat('整備', '工具・整備用品'));
    case 'insure':
      return one(cat('保険', /自賠責|強制/.test(x.title.normalize('NFKC')) ? '自賠責保険料' : '任意保険'));
    case 'cartax': {
      const levy = x.levy || (bike ? 'kei' : 'car');
      return one(cat('税金', TAX[levy][0]), x.title || TAX[levy].at(-1));
    }
    case 'body':
      return one(cat('本体代', BODY.find(([, re]) => re.test(x.title.normalize('NFKC')))?.[0]));
  }
  // 整備。部品代と工賃が分かれば分け、残りは「整備」にする
  if (x.by === 'self') return one(cat('整備', '部品代'), full);
  const parts = x.parts || 0,
    labor = x.labor || 0,
    left = x.yen - parts - labor;
  if (left < 0) return one(cat('整備'), full);
  return [
    { yen: parts, name: `${full}（部品代）`, cat: cat('整備', '部品代'), part: 'parts' },
    { yen: labor, name: `${full}（工賃）`, cat: cat('整備', '工賃'), part: 'labor' },
    { yen: left, name: full, cat: cat('整備'), part: '' },
  ];
}

// from から後の記録を、渡す行と、渡さないものの件数にする
export function handover(services, fills, vehicles, from = '') {
  const cars = new Map(vehicles.map((v) => [v.id, v])),
    left = { none: 0, src: 0, unsorted: 0 },
    rows = [];
  const add = (x, lines, memo) => {
    const v = cars.get(x.vehicleId),
      tags = [v && (v.type === 'bike' ? 'バイク' : '車'), x.type === 'inspect' && '車検'].filter(Boolean);
    for (const l of lines)
      if (l.yen > 0) rows.push({ ...l, date: x.date, who: x.place, tags, memo: [v?.name, memo, x.memo].filter(Boolean).join('・'), id: `carlife-${x.id}${l.part && `~${l.part}`}` });
  };
  let n = 0;
  for (const x of services) {
    if (x.date < from) continue;
    if (x.src) left.src++;
    else if (x.type === 'unsorted') left.unsorted++;
    else if (!x.yen) left.none++;
    else {
      n++;
      add(x, linesOf(x, cars.get(x.vehicleId)?.type === 'bike'), '');
    }
  }
  for (const f of fills) {
    if (f.date < from) continue;
    if (!f.yen) left.none++;
    else {
      n++;
      add(f, [{ yen: Math.round(f.yen), name: 'ガソリン', cat: cat('ガソリン', cars.get(f.vehicleId)?.type === 'bike' ? 'バイク' : '車'), part: '' }], `${f.litres} L`);
    }
  }
  // 同じ内容の行が並んでも、いつも同じ順になるようにする
  rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.id < b.id ? -1 : 1));
  const sums = new Map();
  for (const r of rows) {
    const k = r.cat.slice(1).join(' › '),
      o = sums.get(k) || { name: k, n: 0, yen: 0 };
    sums.set(k, { ...o, n: o.n + 1, yen: o.yen + r.yen });
  }
  return { rows, n, left, yen: rows.reduce((t, r) => t + r.yen, 0), sums: [...sums.values()].sort((a, b) => (a.name < b.name ? -1 : 1)) };
}

const cell = (v) => (/[",\r\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
export const toCsv = (rows) =>
  [COLS, ...rows.map((r) => [r.date.replaceAll('-', '/'), '実支出', r.yen, r.name, r.who, r.cat.join(' > '), '', '', '', r.memo, r.tags.join('、'), r.id])].map((l) => `${l.map(cell).join(',')}\r\n`).join('');
