// 家計簿アプリのファイルから、「車・バイク」の支出を整備・車検の記録にする。画面や保存に依存しない。
// 取り出すのは「車・バイク」の支出の日付・金額・店・品目・メモ・カテゴリだけで、ほかの支出は読み飛ばす
import { INSPECTS, canShare, costKeys, IN_INSPECT, levyIn } from './service.js';

export const norm = (s) => s.normalize('NFKC');
const okDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const str = (v) => (typeof v === 'string' ? v.trim() : ''),
  uniq = (a) => [...new Set(a)].filter(Boolean);
const TOP = /バイク|^(自動|愛)?車/,
  FUEL = /ガソリン|給油|軽油|燃料/;

// カテゴリと集計タグ。今の形（1つずつのタグ）と、以前の形（大カテゴリの中に入れ子）の両方を読む
export function readTags(live) {
  const tags = new Map();
  for (const { id, kind, data: d } of live) {
    if (kind === 'tag') tags.set(id, { name: str(d.name), up: d.parent, into: Array.isArray(d.into) ? d.into : null, group: !!d.group, marks: d.marks || [] });
    if (kind !== 'category') continue;
    const add = (x, up) => tags.set(x.id, { name: str(x.name), up, marks: x.marks || [] });
    add({ ...d, id }, null);
    for (const g of d.genres || []) {
      add(g, id);
      for (const s of g.subs || []) add(s, g.id);
    }
  }
  // 大カテゴリから順の並び。まとめたり消したりしたタグは、代わりのタグか、親に読み替える
  // left は、まとめたり消したりしたタグに付いていた集計タグ。前からの記録には、まとめたあとも付いている
  const path = (id) => {
    const out = [];
    out.left = [];
    for (let n = 0, t = tags.get(id); t && n < 20; n++) {
      if (t.into) {
        out.left.push(...t.marks);
        id = t.into.map((x) => [x, path0(x)]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? t.up;
      } else {
        out.unshift({ id, ...t });
        id = t.up;
      }
      t = tags.get(id);
    }
    return out;
  };
  const path0 = (id) => {
    let n = 0;
    for (let t = tags.get(id); t && n < 9; t = tags.get(t.up)) n++;
    return n;
  };
  // 支出の分類（大カテゴリからの並び）。いちばん下のタグだけで決まる
  const idsOf = (d) => [...(Array.isArray(d.tags) ? d.tags : []), d.categoryId, d.genreId, d.subId, ...(d.own || [])].filter((x) => tags.has(x)),
    catOf = (d) => idsOf(d).filter((x) => !tags.get(x).group).map(path).sort((a, b) => b.length - a.length)[0],
    // 支出に付いている集計タグのID。カテゴリから付いた分も合わせ、この支出だけ外した分（off）は除く
    marksOf = (d) => {
      const off = new Set(d.off || []),
        cat = catOf(d) || Object.assign([], { left: [] });
      return uniq([...cat.flatMap((c) => c.marks), ...cat.left, ...idsOf(d).filter((x) => tags.get(x).group)].filter((x) => !off.has(x)).flatMap((x) => path(x).filter((t) => !off.has(t.id)).map((t) => t.id)));
    };
  const isCar = (cat) => cat[0].id === 'k08' || TOP.test(cat[0].name);
  return { tags, path, catOf, marksOf, isCar };
}

export function parseBook(text) {
  let j = null;
  try {
    j = JSON.parse(text);
  } catch {
    // 下の確認で知らせる
  }
  if (j?.app === 'carlife') throw new Error('これはカーライフのファイルです。「ファイルを読み込む」で選んでください');
  if (j?.app !== 'kakeibo' || !Array.isArray(j.records)) throw new Error('家計簿アプリで書き出したファイルではありません');
  return j;
}
export function readBook(text) {
  const j = parseBook(text),
    live = j.records.filter((r) => r && typeof r.id === 'string' && !r.deleted && r.data && typeof r.data === 'object'),
    { tags, catOf, marksOf, isCar } = readTags(live),
    list = [];
  let fuel = 0,
    bad = 0;
  for (const { id, kind, data: d } of live) {
    if (kind !== 'tx' || (d.type && d.type !== 'payment')) continue;
    const cat = catOf(d);
    if (!cat?.length || !isCar(cat)) continue;
    const names = cat.slice(1).map((c) => c.name);
    if (names.some((n) => FUEL.test(n))) {
      fuel++;
      continue;
    }
    if (!okDay(d.date) || !Number.isSafeInteger(d.amount) || d.amount <= 0 || id.length > 200) {
      bad++;
      continue;
    }
    const marks = uniq(marksOf(d).map((x) => tags.get(x).name));
    list.push({ id, date: d.date, yen: d.amount, place: str(d.place).slice(0, 200), item: str(d.item).slice(0, 200), memo: str(d.memo).slice(0, 2000), names, marks });
  }
  return { list, fuel, bad };
}

// ---------- 種類分け ----------
const RULES = [
  // 「整備・修理」のようにまとめたカテゴリの名前や、修理用の道具は除く
  ['repair', /パンク(?!防止)|板金|(?<!整備[・/と]?|メンテナンス[・/と]?)修理(?![・/と]?(整備|メンテ|キット|工具|用品))/],
  ['oil', /(?<!ブレーキ|フォーク|ギア|ギヤ|ミッション|チェーン)オイル(?!ヒーター|ジョッキ|パン)/],
  ['tire', /タイヤ/],
  ['wash', /洗車/],
  ['parts', /ワイパー|バッテリー|電池|パッド|プラグ|フィルター|エレメント|チェーン|ベルト|電球|バルブ|クーラント|冷却水|ブレーキ|フォークオイル|ギ[アヤ]オイル|ミッションオイル/],
];
// 法定点検は12か月か24か月か。書き方の揺れ（ヶ月・カ月・か月・1年など）も読み、分からなければ決めない
function checkOf(s) {
  const m12 = /(?<!\d)12\s*[ヶケかカヵ箇]\s*月|(?<![\d十])[1一]年(ごと|毎|次|法定)?の?点検/.test(s),
    m24 = /(?<!\d)24\s*[ヶケかカヵ箇]\s*月|(?<![\d十])[2二]年(ごと|毎|次|法定)?の?点検/.test(s);
  if (!m12 && !m24 && !/点検/.test(s)) return null;
  return m12 === m24 ? 'check' : m12 ? 'check12' : 'check24';
}
// 整備ではない支出。カテゴリの名前と、カテゴリが「車・バイク」だけの支出の品目に使う
const road = (s) => (/免許|教習|講習/.test(s) ? 'license' : /駐車|駐輪/.test(s) ? 'park' : /高速(料金|代|道路)|有料道路|通行料|ETC/i.test(s) ? 'toll' : null);
const hit = (s) => (/車検/.test(s) ? 'inspect' : checkOf(s) || RULES.find(([, re]) => re.test(s))?.[0]);
// 車やバイクそのものの代金。用品や部品の購入は入れない
export const BODY = /車両本体|本体(代|価格|購入)|^本体$|車[両体](代|価格|購入)|^(自動車|車|バイク)(の)?(購入(代金?|費用?)?|代金?)$/;
const COST = [
  ['tax', /重量税/],
  ['insurance', /自賠責/],
  ['stamp', /検査手数料|印紙/],
  ['parts', /部品/],
  ['labor', /工賃|^点検・車検$/], // 「点検・車検」は、家計簿の分類の更新で作る、基本料だけのカテゴリ
];
// type は種類。guess は品目やメモからの推定、weak は手がかりがなく仮に決めたもの。cost は金額の内訳のどれに当たるか
export function classify(t) {
  const names = t.names.map(norm),
    all = names.join(' '),
    bought = /購入/.test(all),
    cost = bought ? null : COST.find(([, re]) => names.some((n) => re.test(n)))?.[0] || null;
  // 税金。重量税と印紙代は車検で払うことが多いので、車検の印やまとめ方を見てから決める
  const levy = names.map(levyIn).find(Boolean);
  if (levy && (!IN_INSPECT[levy] || bought)) return { type: 'cartax', cost: null };
  if (names.some((n) => BODY.test(n))) return { type: 'body', cost: null };
  if (!bought && t.marks.includes('車検')) return { type: 'inspect', cost };
  const own = names.map(hit).find(Boolean);
  // 「点検・車検」のカテゴリで、車検の印がなければ、品目とメモから読む
  if (own === 'inspect' && names.some((n) => /点検/.test(n))) return { type: [t.item, t.memo].map((s) => checkOf(norm(s))).find((k) => k && k !== 'check') || 'inspect', cost };
  // カテゴリが「点検」だけなら、12か月か24か月かは品目とメモから読む
  if (own === 'check') return { type: [t.item, t.memo].map((s) => checkOf(norm(s))).find((k) => k && k !== 'check') || 'check', cost };
  if (own && !bought) return { type: own, cost };
  // 車検以外で払った保険。購入時の自賠責保険料もここに入れる
  if (/保険/.test(all)) return { type: 'insure', cost: null };
  if ((!names.length || bought) && BODY.test(norm(t.item))) return { type: 'body', cost: null, guess: true };
  // 登録・車庫証明手数料とリサイクル料金は、本体代に含める（本人の決定）
  if (bought && names.some((n) => /登録|車庫証明|リサイクル/.test(n))) return { type: 'body', cost: null };
  if (bought) return { type: 'unsorted', cost };
  const way = names.map(road).find(Boolean);
  if (way) return { type: way, cost };
  if (/工具|用品/.test(all)) return { type: 'goods', cost };
  // 重量税や印紙代だけの支出は、同じ日の車検とまとまらなければ、税金にする
  if (levy) return { type: 'cartax', cost, weak: true };
  const said = !names.length || /税/.test(all) ? levyIn(norm(t.item)) : null;
  if (said) return { type: 'cartax', cost: IN_INSPECT[said] || null, weak: !!IN_INSPECT[said], guess: true };
  if (names.some((n) => /^税金?$/.test(n))) return { type: 'cartax', cost: null };
  // 駐車場や税金などは、品目に「車検」などの言葉があっても推定しない
  if (names.length && !/整備|修理|メンテ|部品|工賃/.test(all)) return { type: 'unsorted', cost };
  const g = (!names.length && road(norm(t.item))) || hit(norm(t.item)) || hit(norm(t.memo));
  if (g) return { type: g, cost, guess: true };
  return cost === 'parts' ? { type: 'goods', cost, guess: true, weak: true } : { type: 'unsorted', cost, weak: true };
}

// どの乗り物の支出か。集計タグ、カテゴリ、品目とメモの順に見て、1台に決まらなければ空にする
export function vehicleOf(t, vehicles) {
  if (vehicles.length === 1) return vehicles[0].id;
  const words = [...t.marks, ...t.names].map(norm),
    // 「車」「バイク」のままの名前は、集計タグと区別できないので、下で種類として見る
    named = vehicles.filter((v) => !/^(車|バイク)$/.test(v.name) && words.includes(norm(v.name)));
  if (named.length === 1) return named[0].id;
  const only = (car, bike) => {
    const l = car === bike ? [] : vehicles.filter((v) => v.type === (car ? 'car' : 'bike'));
    return l.length === 1 ? l[0].id : '';
  };
  const bike = words.some((w) => /バイク|二輪/.test(w)),
    // 「自動車税」のカテゴリは車とみなすが、バイクの印があれば、そちらを優先する
    tag = only(words.some((w) => /^(自動)?車$/.test(w)) || (!bike && words.includes('自動車税')), bike);
  if (tag) return tag;
  const s = norm(`${t.item} ${t.memo}`),
    said = vehicles.filter((v) => norm(v.name).length > 1 && s.includes(norm(v.name)));
  return said.length === 1 ? said[0].id : only(false, /バイク|二輪/.test(s));
}

const idOf = (t) => `book-${t.id.slice(-195)}`;
// 車検や点検と一緒に払った整備を、それぞれの種類に分ける。基本料と法定費用は、車検の記録（s）に残す。
// 何の部品か分からない部品代は、仮に消耗品交換とし、確認画面で選び直せるように推定の印を付ける
function parted(list) {
  if (!list.some((t) => t.type === 'inspect')) return { s: list, extra: [] };
  const own = RULES.map(([k]) => k),
    kind = (t) => {
      if (['insurance', 'tax', 'stamp'].includes(t.cost)) return null;
      const k = own.includes(t.type) ? t.type : hit(norm(t.item));
      return own.includes(k) ? k : t.cost === 'parts' && !k ? 'parts' : null;
    },
    s = list.filter((t) => !kind(t)),
    extra = own.map((k) => list.filter((t) => kind(t) === k).map((t) => (t.type === k ? t : { ...t, type: k, weak: false, guess: true }))).filter((g) => g.length);
  // 同じ支払いだったことを残す
  if (s.length && extra.length) {
    const visit = `visit-${s.map(idOf).sort()[0]}`.slice(0, 200);
    for (const g of [s, ...extra]) g.visit = visit;
  }
  return { s, extra };
}
// 部品代と工賃、車検の各費用のように、同じ日・同じ店の別々の支出を1件にまとめる
function gather(list) {
  const days = new Map(),
    out = [];
  for (const t of list) {
    if (t.cost || INSPECTS.includes(t.type)) days.set(t.date, [...(days.get(t.date) || []), t]);
    else out.push([t]);
  }
  for (const day of days.values()) {
    const places = uniq(day.map((t) => t.place)),
      at = new Map();
    // 店名のない支出は、その日の店が1つだけなら、その店のものとみなす
    for (const t of day) {
      const k = t.place || (places.length === 1 ? places[0] : '');
      at.set(k, [...(at.get(k) || []), t]);
    }
    for (const same of at.values()) {
      const cars = uniq(same.map((t) => t.vehicleId)),
        sets = cars.length > 1 ? ['', ...cars].map((v) => same.filter((t) => t.vehicleId === v)) : [same];
      for (const every of sets) {
        const { s, extra } = parted(every);
        out.push(...extra);
        const inspect = s.some((t) => t.type === 'inspect'),
          strong = uniq(s.filter((t) => !t.weak).map((t) => t.type)),
          groups = inspect || strong.length < 2 ? [s] : [...strong.map((k) => s.filter((t) => !t.weak && t.type === k)), ...s.filter((t) => t.weak).map((t) => [t])];
        for (const g of groups) {
          const join = inspect || (g.some((t) => t.cost === 'labor') && g.some((t) => t.cost === 'parts'));
          if (join && g.length) out.push(g);
          else g.forEach((t) => out.push([t]));
        }
      }
    }
  }
  return out;
}

const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
// 家計簿のカテゴリの名前に合う種類。未分類の記録を付け替えるときの、はじめの案に使う
export const suggest = (cat) => {
  const { type } = classify({ names: cat.split(' › '), marks: [], item: '', memo: '' });
  return type === 'unsorted' ? '' : type;
};
// 家計簿の分類の更新で1件の支出を分けたとき、足した支出のIDは「元のID~car-分け方」にする。元の支出を取り込み済みなら、分けた分も取り込み済みとみなす
export const SPLIT = '~car-';
const bookedAs = (booked, id) => booked.get(id) ?? booked.get(id.split(SPLIT)[0]);
// 取り込む記録の案を作る。画面で選び直すたびに、最初から作り直す
//   services: 今ある整備の記録（すべての乗り物）、booked: 前に取り込んだ支出のID → 今もあるか（true）、消したか（false）
//   pick: 記録ごとの選び直し { type, vehicleId, use }、cut: まとめずに分ける記録のID
export function plan(book, vehicles, services, booked, pick = {}, cut = new Set()) {
  const fresh = book.list.filter((t) => !bookedAs(booked, t.id)).map((t) => ({ ...t, ...classify(t), vehicleId: vehicleOf(t, vehicles) })),
    hand = services.filter((x) => !x.src),
    used = new Set();
  const groups = gather(fresh).flatMap((g) => {
    g.sort((a, b) => (a.id < b.id ? -1 : 1));
    return g.length > 1 && cut.has(idOf(g[0])) ? g.map((t) => ({ g: [t], cut: idOf(g[0]) })) : [{ g }];
  });
  const rows = groups.map(({ g, cut: from }) => {
    const id = idOf(g[0]),
      p = pick[id] || {},
      types = uniq(g.filter((t) => !t.weak).map((t) => t.type)),
      type = p.type || (g.length === 1 ? g[0].type : types.includes('inspect') ? 'inspect' : types[0] || 'unsorted');
    return {
      id,
      items: g,
      cut: from,
      visit: g.visit || '',
      type,
      // 免許・講習は、選び直すまで「共通」にする
      vehicleId: p.vehicleId ?? (canShare(type) ? '' : uniq(g.map((t) => t.vehicleId))[0] || ''),
      guess: !p.type && type !== 'unsorted' && !g.some((t) => t.type === type && !t.guess),
      date: g[0].date,
      yen: g.reduce((s, t) => s + t.yen, 0),
      title: uniq(g.map((t) => t.item)).join('、').slice(0, 200),
      place: uniq(g.map((t) => t.place))[0] || '',
      memo: uniq(g.map((t) => t.memo)).join('\n').slice(0, 2000),
      cat: uniq(g.map((t) => t.names.join(' › '))).join('、').slice(0, 200),
      gone: g.some((t) => bookedAs(booked, t.id) !== undefined),
      twin: null,
      near: false,
    };
  });
  // 手で入れた記録と同じものか。駐車場と高速料金は、同じ金額が何日も続くことが多いので、同じ日だけを比べる。
  // 先に同じ日のものを当て、残りを近い日のものと比べる
  const match = (near) => {
    for (const r of rows) {
      if (r.twin) continue;
      const x = hand.find((y) => !used.has(y.id) && y.yen === r.yen && (!r.vehicleId || y.vehicleId === r.vehicleId) && (near ? y.type === r.type && !['park', 'toll'].includes(r.type) && gap(y.date, r.date) <= 7 : y.date === r.date));
      if (!x) continue;
      used.add(x.id);
      r.twin = x;
      r.near = near;
    }
  };
  match(false);
  match(true);
  // 手で入れた車検の内訳に、同じ額の重量税や印紙代が入っていないか
  for (const r of rows) {
    if (r.twin || r.type !== 'cartax') continue;
    const k = IN_INSPECT[levyFor(r)],
      x = k && hand.find((y) => y.type === 'inspect' && y[k] === r.yen && (!r.vehicleId || y.vehicleId === r.vehicleId) && gap(y.date, r.date) <= 60);
    if (x) Object.assign(r, { twin: x, inside: true });
  }
  for (const r of rows) {
    r.use = pick[r.id]?.use ?? !(r.gone || r.twin);
    r.noCar = !r.vehicleId && !canShare(r.type);
  }
  rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.id < b.id ? -1 : 1));
  return { rows, have: book.list.length - fresh.length, ready: rows.filter((r) => r.use && !r.noCar), noCar: rows.filter((r) => r.use && r.noCar) };
}

// どの税金か。カテゴリ、品目、メモの順に読み、分からなければ「ほかの税金」にする
export const levyFor = (r) => levyIn(norm(`${r.cat} ${r.title}`)) || levyIn(norm(r.memo)) || 'other';
// 保存する形にする。src は二重に取り込まないための支出のID、cat は家計簿でのカテゴリ
export function toData(r) {
  const cost = Object.fromEntries(['insurance', 'tax', 'stamp', 'parts', 'labor'].map((k) => [k, null]));
  for (const t of r.items) if (costKeys(r.type, 'shop').includes(t.cost)) cost[t.cost] += t.yen;
  return { vehicleId: r.vehicleId, type: r.type, date: r.date, by: 'shop', title: r.title, odo: null, yen: r.yen, ...cost, until: '', place: r.place, memo: r.memo, src: r.items.map((t) => t.id), cat: r.cat, ...(r.type === 'cartax' && { levy: levyFor(r) }), ...(r.visit && { visit: r.visit }) };
}
