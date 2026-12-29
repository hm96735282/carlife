// 車検証と、付帯する「自動車検査証記録事項」などに載っている情報。画面や保存に依存しない
import { daysTo, expiry, sortServices } from './service.js';

// 書類の種類。車検のないバイクは、排気量で書類が変わる
export const DOCS = {
  shaken: { name: '車検証', full: '車検証・自動車検査証記録事項', note: '電子車検証は、一緒に渡されるA4の「自動車検査証記録事項」に、すべての項目が載っています。' },
  todoke: { name: '届出済証', full: '軽自動車届出済証', note: '125ccを超え250cc以下のバイクの書類です。車検はありません。' },
  hyoshiki: { name: '標識交付証明書', full: '標識交付証明書', note: '125cc以下のバイクの書類です。項目の名前は、市区町村で少し違います。' },
};
export const PARTS = { base: '基本情報', people: '所有者・使用者', car: '車両の詳細', notes: '備考' };
const SH = ['shaken'],
  TO = ['shaken', 'todoke'];
// in: 載っている書類（なければすべて）、alt: 書類ごとの名前、as: 入力のしかた（code は半角にそろえる英数字、num は数字のキーボード）
export const FIELDS = {
  number: { part: 'base', label: '自動車登録番号・車両番号', alt: { todoke: '車両番号', hyoshiki: '標識番号' } },
  frame: { part: 'base', label: '車台番号', as: 'code' },
  issued: { part: 'base', label: '登録・交付年月日', alt: { todoke: '届出・交付年月日', hyoshiki: '交付年月日' }, as: 'date' },
  first: { part: 'base', label: '初度登録（検査）年月', alt: { todoke: '初度届出年月' }, as: 'month', in: TO },
  until: { part: 'base', label: '有効期間の満了する日', as: 'date', in: SH },
  recorded: { part: 'base', label: '記録年月日', as: 'date', in: SH },
  sheetNo: { part: 'base', label: '右上の12桁の番号', as: 'num', in: SH },
  carId: { part: 'base', label: '車両ID', as: 'code', in: SH },
  owner: { part: 'people', label: '所有者の氏名・名称' },
  ownerAt: { part: 'people', label: '所有者の住所' },
  user: { part: 'people', label: '使用者の氏名・名称' },
  userAt: { part: 'people', label: '使用者の住所' },
  place: { part: 'people', label: '使用の本拠の位置', alt: { hyoshiki: '主たる定置場' } },
  maker: { part: 'car', label: '車名' },
  model: { part: 'car', label: '型式', as: 'code' },
  engine: { part: 'car', label: '原動機の型式', as: 'code' },
  sort: { part: 'car', label: '自動車の種別', in: SH },
  use: { part: 'car', label: '用途', in: TO },
  biz: { part: 'car', label: '自家用・事業用の別', in: TO },
  shape: { part: 'car', label: '車体の形状', in: TO },
  seats: { part: 'car', label: '乗車定員', unit: '人', as: 'num', in: TO },
  load: { part: 'car', label: '最大積載量', unit: 'kg', as: 'code', in: TO },
  weight: { part: 'car', label: '車両重量', unit: 'kg', as: 'num', in: SH },
  gross: { part: 'car', label: '車両総重量', unit: 'kg', as: 'num', in: SH },
  long: { part: 'car', label: '長さ', unit: 'cm', as: 'num', in: SH },
  wide: { part: 'car', label: '幅', unit: 'cm', as: 'num', in: SH },
  high: { part: 'car', label: '高さ', unit: 'cm', as: 'num', in: SH },
  axleFF: { part: 'car', label: '前前軸重', unit: 'kg', as: 'num', in: SH },
  axleFR: { part: 'car', label: '前後軸重', unit: 'kg', as: 'num', in: SH },
  axleRF: { part: 'car', label: '後前軸重', unit: 'kg', as: 'num', in: SH },
  axleRR: { part: 'car', label: '後後軸重', unit: 'kg', as: 'num', in: SH },
  size: { part: 'car', label: '総排気量・定格出力', alt: { hyoshiki: '総排気量' }, as: 'num' },
  fuel: { part: 'car', label: '燃料の種類', in: SH },
  typeNo: { part: 'car', label: '型式指定番号', as: 'num', in: SH },
  classNo: { part: 'car', label: '類別区分番号', as: 'num', in: SH },
  notes: { part: 'notes', label: '備考', as: 'long' },
};
export const fieldsOf = (doc) => Object.entries(FIELDS).filter(([, f]) => !f.in || f.in.includes(doc)).map(([k, f]) => ({ ...f, key: k, label: f.alt?.[doc] || f.label }));
export const maxOf = (f) => (f.as === 'long' ? 4000 : 200);
// 総排気量はリットル、電気だけで走る車の定格出力はキロワットで載っている。原付の書類は cc
export const unitOf = (f, d) => (f.key !== 'size' ? f.unit || '' : d.doc === 'hyoshiki' ? 'cc' : /電気/.test(d.fuel || '') && !/ガソリン|軽油|LPG/i.test(d.fuel) ? 'kW' : 'L');

// 書類は和暦なので、西暦に和暦を添える
const eraFmt = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', { era: 'long', year: 'numeric', timeZone: 'UTC' });
export const era = (date) => {
  const p = Object.fromEntries(eraFmt.formatToParts(new Date(date)).map((x) => [x.type, x.value]));
  return `${p.era}${p.year === '1' ? '元' : p.year}年`;
};
// 年だけの一覧。改元のあった年は両方を出す
export const eraOfYear = (y) => [...new Set([era(`${y}-01-01`), era(`${y}-12-31`)])].join('・');

// 入力画面の内容を記録の形にする。空の項目は持たない。氏名や住所の字体は変えない
export function parsePaper(f, today) {
  const data = { vehicleId: f.vehicleId, doc: f.doc };
  for (const { key, as } of fieldsOf(f.doc)) {
    const v = as === 'month' ? (f.firstY ? f.firstY + (f.firstM ? `-${f.firstM}` : '') : '') : (f[key] || '').trim();
    if (v) data[key] = ['code', 'num'].includes(as) ? v.normalize('NFKC').replace(/[‐−–―]/g, '-') : v;
  }
  let err = '';
  if (Object.keys(data).length === 2) err = '1つ以上の項目を入れてください';
  else if (!f.firstY && f.firstM && fieldsOf(f.doc).some((x) => x.key === 'first')) err = '初度登録（検査）の年を選んでください';
  else if (data.issued > today) err = '登録・交付年月日が、未来の日付になっています';
  else if (data.until && data.until <= data.issued) err = '満了する日は、登録・交付年月日より後にしてください';
  return { data, err };
}

// 車検の満了日。整備の「車検」の記録と車検証のどちらに入れてもよく、両方にあるときは1つに決める。
//   old: 車検証の満了日が、前の車検のときのもの。other: 同じ車検のはずなのに食い違う、もう一方の日付（早い方を date にする）
export function dueOf(services, paper) {
  const last = sortServices(services.filter((x) => x.type === 'inspect')).at(-1),
    a = expiry(services),
    b = (paper?.doc === 'shaken' && paper.until) || null;
  if (!a && !b) return null;
  // 車検は満了日の少し前に受けられるので、車検の日の直後に切れる日付は、前の車検のもの
  if (b && ((last && daysTo(b, last.date) <= 90) || (a && daysTo(a, b) >= 300))) return a ? { date: a, old: true } : { date: null, old: true };
  if (!a || !b || a === b || daysTo(b, a) >= 300) return { date: b || a };
  return a < b ? { date: a, other: b } : { date: b, other: a };
}
