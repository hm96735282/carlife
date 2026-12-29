// 整備・洗車・購入・車検の記録。画面や保存に依存しない
// check（12か月か24か月か分からない点検）と unsorted（どの種類にも当てはまらない支出）は、家計簿から取り込んだ記録だけが持つ
export const TYPES = { wash: '洗車', oil: 'オイル交換', tire: 'タイヤ交換', parts: '消耗品交換', repair: '修理', goods: '物品購入', inspect: '車検', check12: '12か月点検', check24: '24か月点検', check: '点検', insure: '保険', park: '駐車場', toll: '高速料金', cartax: '税金', body: '本体代', license: '免許・講習', other: 'その他', unsorted: '未分類' };
// 点検と車検は、大きな種類としては1つにまとめる
export const INSPECTS = ['inspect', 'check12', 'check24', 'check'];
export const groupOf = (type) => (INSPECTS.includes(type) ? 'inspect' : type);
export const GROUPS = { ...Object.fromEntries(Object.entries(TYPES).filter(([k]) => groupOf(k) === k)), inspect: '点検・車検' };
// 税金（cartax）の内訳。どの税金かは levy に持つ。levy のない記録は、内訳を分ける前に「自動車税」として付けたもの。
// 環境性能割は2026年3月31日、その前の自動車取得税は2019年9月30日で廃止された。それより前の支払いのために残す
export const LEVIES = { car: '自動車税', kei: '軽自動車税', weight: '重量税', stamp: '印紙代', env: '環境性能割・取得税', other: 'ほかの税金' };
// 言葉から、どの税金かを読む。分からなければ null
export const levyIn = (s) => (/環境性能割|取得税/.test(s) ? 'env' : /重量税/.test(s) ? 'weight' : /軽自動車税/.test(s) ? 'kei' : /自動車税/.test(s) ? 'car' : /印紙|検査手数料/.test(s) ? 'stamp' : null);
// 走った距離と結び付かないので、総走行距離を持たない種類
export const noOdo = (type) => ['insure', 'park', 'toll', 'cartax', 'body', 'license'].includes(type);
// 車にもバイクにも限らない「共通」の記録（vehicleId が空）にできる種類。共通の記録は、どの乗り物の履歴にも出す
export const canShare = (type) => type === 'license';
// 整備（fix）と、整備ではない費用（cost）。入力の画面はこの2つに分ける
export const SIDES = { fix: '整備', cost: 'そのほかの費用' };
export const sideOf = (type) => (['goods', 'insure', 'park', 'toll', 'cartax', 'body', 'license', 'unsorted'].includes(type) ? 'cost' : 'fix');
// 車検の内訳のうち、費用の履歴では税金として数えるもの（税金の種類: 内訳の名前）。自賠責保険料は保険に数える
export const IN_INSPECT = { weight: 'tax', stamp: 'stamp' };
// 車検で払った法定費用を、税金と保険の行に分ける。保存した記録は変えず、見せるときだけ分けるので、合わせれば元の金額になる。
// 分けた行は inspectId を、残りの車検の行は legal（分けた額）を持つ。内訳が合計より多い記録は、分けられないのでそのまま
export function splitLegal(services) {
  return services.flatMap((x) => {
    const parts = x.type === 'inspect' ? [['cartax', 'tax', { levy: 'weight' }], ['cartax', 'stamp', { levy: 'stamp' }], ['insure', 'insurance', { title: COSTS.insurance }]].filter(([, k]) => x[k] > 0) : [],
      legal = parts.reduce((t, [, k]) => t + x[k], 0);
    if (!legal || x.yen === null || legal > x.yen) return [x];
    const none = Object.fromEntries(Object.keys(COSTS).map((k) => [k, null]));
    return [...parts.reverse().map(([type, k, o]) => ({ ...x, ...none, type, yen: x[k], title: '', odo: null, until: '', inspectId: x.id, ...o })), { ...x, ...Object.fromEntries(parts.map(([, k]) => [k, null])), yen: x.yen - legal, legal }];
  });
}
// 1つの入力画面で一緒に入れられる種類。車検の法定費用は、車検の内訳に入れる
export const EXTRAS = ['oil', 'tire', 'parts', 'repair', 'wash', 'goods', 'other'];
// 履歴の2つのページ。同じ記録を、目的に合わせて見せる
//   fix: いつ、何を、何kmで整備したか。cost: 何にいくら払ったか。金額のある整備と給油（type は fuel）も入れる
export const PAGES = { fix: '整備', cost: '費用' };
export function pageList(page, services, fills) {
  if (page === 'fix') return sortServices(services.filter((x) => sideOf(x.type) === 'fix'));
  return sortServices([...splitLegal(services).filter((x) => sideOf(x.type) === 'cost' || x.yen > 0 || x.legal), ...fills.filter((f) => f.yen > 0).map((f) => ({ ...f, type: 'fuel' }))]);
}
// 費用の、種類ごとの合計。金額の大きい順。none は、金額が分からず合計に入っていない件数、shared は共通の記録の件数
// year を渡すと、その年の分だけにする。車検で払った法定費用は、税金と保険に数える
export function totals(services, fills, year = '') {
  const m = new Map();
  for (const x of [...fills.map((f) => ({ ...f, type: 'fuel', yen: f.yen || null })), ...splitLegal(services)]) {
    if (!x.date.startsWith(year)) continue;
    const type = groupOf(x.type),
      o = m.get(type) || { type, yen: 0, n: 0, none: 0, shared: 0 };
    if (x.yen === null) o.none++;
    else o.n++;
    o.yen += x.yen || 0;
    if (x.vehicleId === '') o.shared++;
    m.set(type, o);
  }
  return [...m.values()].sort((a, b) => b.yen - a.yen || b.n - a.n);
}
const hasUntil = (type) => ['inspect', 'insure'].includes(type);
// 金額の内訳。分からないものは null とし、0円と区別する
export const COSTS = { insurance: '自賠責保険料', tax: '重量税', stamp: '印紙代', parts: '部品代', labor: '工賃' };
export const LEGAL = ['insurance', 'tax', 'stamp'];
// お店に頼むか自分で行うかを選べる種類。洗車と物品購入は、手早く入れられるように金額だけにする
export const canSelf = (type) => ['oil', 'tire', 'parts', 'repair', 'check12', 'check24', 'check', 'other'].includes(type);
export const costKeys = (type, by) => (type === 'inspect' ? Object.keys(COSTS) : canSelf(type) && by === 'shop' ? ['parts', 'labor'] : []);

const known = (o, keys) => keys.filter((k) => o[k] !== '' && o[k] != null),
  sum = (o, keys) => known(o, keys).reduce((t, k) => t + Math.round(Number(o[k])), 0);
// 合計を自分で入れていないあいだは、内訳の合計を入れておく
export function total(f) {
  const keys = costKeys(f.type, f.by);
  if (f.auto) f.yen = known(f, keys).length ? String(sum(f, keys)) : '';
}
// 種類などを選び直して内訳の欄が消えるときも、入れた金額は合計として残す
export function reshape(f, change) {
  const before = costKeys(f.type, f.by);
  Object.assign(f, change);
  const keys = costKeys(f.type, f.by);
  if (f.auto && known(f, before).some((k) => !keys.includes(k))) f.auto = false;
  total(f);
}
// 合計のうち、内訳に入っていない分。内訳がなければ null、値引きなどで内訳の方が多ければ負の値
export const rest = (d) => {
  const keys = Object.keys(COSTS);
  return d.yen == null || !known(d, keys).length ? null : d.yen - sum(d, keys);
};

export const sortServices = (a) => [...a].sort((x, y) => (x.date !== y.date ? (x.date < y.date ? -1 : 1) : x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
// いちばん新しい車検の満了日。入れていなければ null（古い車検の満了日は出さない）
export const expiry = (list) => sortServices(list.filter((x) => x.type === 'inspect')).at(-1)?.until || null;
export const daysTo = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 864e5);

// 走行距離の記録がない整備の、走行距離の推測。前後の記録（給油と、距離のある整備）の間を、日数で按分する。
// 保存はせず、出すたびに計算する。前後がそろわない日や、前後の距離が食い違う所は null（根拠の弱い値を出さない）
export function guessOdo(x, services, fills) {
  if (x.odo || sideOf(x.type) !== 'fix' || !x.date) return null;
  const marks = [...fills, ...services.filter((s) => s.id !== x.id)].filter((m) => m.odo && m.date).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.odo - b.odo)),
    same = marks.find((m) => m.date === x.date),
    // 前の記録のうち最大の距離と、後の記録のうち最小の距離ではさむ。書き間違いがあれば lo > hi になる
    lo = marks.filter((m) => m.date < x.date).reduce((p, m) => (p && p.odo > m.odo ? p : m), null),
    hi = marks.filter((m) => m.date > x.date).reduce((p, m) => (p && p.odo <= m.odo ? p : m), null);
  if (same) return (lo && lo.odo > same.odo) || (hi && hi.odo < same.odo) ? null : { odo: same.odo, lo: same, hi: same };
  if (!lo || !hi || lo.odo > hi.odo) return null;
  const odo = lo.odo + ((hi.odo - lo.odo) * daysTo(x.date, lo.date)) / daysTo(hi.date, lo.date);
  // 細かい数字を確かな値に見せないよう、10 km単位に丸める。前後の記録の外には出さない
  return { odo: Math.min(hi.odo, Math.max(lo.odo, Math.round(odo / 10) * 10)), lo, hi };
}

// 前回の交換からの走行距離を出すもの。オイルフィルターは、オイル交換の記録のうち filter が true のもの。
// filter は、交換したら true、していなければ false。分からなければ持たず、「していない」とは区別する
export const LAPS = { oil: 'オイル交換', filter: 'オイルフィルター交換', tire: 'タイヤ交換' };
const isLap = (key, x) => (key === 'filter' ? x.type === 'oil' && x.filter === true : x.type === key);
export const noFilterInfo = (x) => x.type === 'oil' && typeof x.filter !== 'boolean';
// 2つの距離の差。片方でも推測なら about とし、10 km単位に丸める。どちらかが不明か、差が負なら km は null
const lap = (a, b) => {
  const about = !!(a?.guess || b?.guess),
    d = a && b ? b.odo - a.odo : -1;
  return { km: d < 0 ? null : about ? Math.round(d / 10) * 10 : d, about };
};
const odoAt = (x, services, fills) => {
  if (x.odo) return { odo: x.odo };
  const g = guessOdo(x, services, fills);
  return g && { odo: g.odo, guess: true };
};
// 前の日の交換から何km走ったか。前の交換がなければ null。前の交換の距離が分からないとき、さらに前の交換とは比べない。
// gap は、フィルターを交換したか分からないオイル交換が、間に何件あるか（あれば、実際の交換はもっと後かもしれない）
export function sinceLast(key, x, services, fills) {
  const prev = isLap(key, x) && sortServices(services.filter((s) => isLap(key, s) && s.date < x.date)).at(-1);
  if (!prev) return null;
  // 同じ日に分けて付けた記録があれば、距離の入っているものを使う
  const best = services.find((s) => isLap(key, s) && s.date === prev.date && s.odo) || prev,
    gap = key === 'filter' ? services.filter((s) => noFilterInfo(s) && s.date > prev.date && s.date < x.date).length : 0;
  return { ...lap(odoAt(best, services, fills), odoAt(x, services, fills)), date: prev.date, gap };
}
// いちばん新しい交換から、いちばん新しい記録（給油と、距離のある整備）まで何km走ったか。at は、その記録の日付。交換のあとの記録がなければ空
export function sinceNow(key, services, fills) {
  const all = services.filter((s) => isLap(key, s)),
    date = sortServices(all).at(-1)?.date;
  if (!date) return null;
  const x = all.find((s) => s.date === date && s.odo) || all.find((s) => s.date === date),
    now = [...fills, ...services].filter((m) => m.odo && m.date > date).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.odo - b.odo)).at(-1),
    gap = key === 'filter' ? services.filter((s) => noFilterInfo(s) && s.date > date).length : 0;
  return { ...lap(odoAt(x, services, fills), now), date, at: now?.date || '', gap };
}

const md = (s) => `${+s.slice(5, 7)}/${+s.slice(8)}`,
  n0 = (v) => Math.round(v).toLocaleString('ja-JP');
// 入力画面の内容（文字）を記録の形にする。err は保存できない理由、warn は保存はできるが確かめてほしいこと
export function parseService(f, services, fills, today) {
  const keys = costKeys(f.type, f.by),
    num = (v) => (v === '' || v == null ? null : Number(v)),
    yen = (v) => (num(v) === null ? null : Math.round(num(v))),
    odo = num(f.km),
    data = {
      vehicleId: f.vehicleId,
      type: f.type,
      date: f.date,
      by: canSelf(f.type) ? f.by : 'shop',
      title: f.title.trim(),
      odo: odo === null || noOdo(f.type) ? null : Math.round(odo * 10) / 10,
      // 合計が空でも、内訳があればその合計にする
      yen: yen(f.yen) ?? (known(f, keys).length ? sum(f, keys) : null),
      ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, keys.includes(k) ? yen(f[k]) : null])),
      until: hasUntil(f.type) ? f.until : '',
      place: f.place.trim(),
      memo: f.memo.trim(),
      ...(f.type === 'oil' && typeof f.filter === 'boolean' && { filter: f.filter }),
      ...(f.type === 'cartax' && Object.hasOwn(LEVIES, f.levy || '') && { levy: f.levy }),
      ...(f.visit && { visit: f.visit }),
      // 家計簿から取り込んだ記録は、直しても、元の支出との対応とカテゴリを残す
      ...(f.src && { src: f.src, cat: f.cat }),
    };
  let err = '';
  if (!Object.hasOwn(TYPES, f.type)) err = '種類を選んでください';
  else if (!f.vehicleId && !canShare(f.type)) err = '乗り物を選んでください';
  else if (!f.date) err = '日付を入れてください';
  else if (f.date > today) err = '未来の日付になっています';
  else if (data.odo !== null && !(data.odo > 0)) err = '総走行距離を確かめてください';
  else if ([data.yen, ...keys.map((k) => data[k])].some((v) => v !== null && !Number.isSafeInteger(v))) err = '金額を確かめてください';
  else if (data.until && data.until <= f.date) err = f.type === 'insure' ? '満期日は、支払った日より後にしてください' : '次の満了日は、車検の日より後にしてください';
  const warn = [];
  if (!err) {
    const others = services.filter((x) => x.id !== f.id),
      marks = data.odo === null ? [] : [...fills, ...others].filter((x) => x.odo),
      lo = marks.filter((x) => x.date < f.date && x.odo > data.odo).sort((a, b) => b.odo - a.odo)[0],
      hi = marks.filter((x) => x.date > f.date && x.odo < data.odo).sort((a, b) => a.odo - b.odo)[0];
    if (lo) warn.push(`${md(lo.date)}の記録（${n0(lo.odo)} km）より小さい距離です`);
    else if (hi) warn.push(`${md(hi.date)}の記録（${n0(hi.odo)} km）より大きい距離です`);
    // 車検の内訳に入れた重量税や印紙代を、税金の記録としても入れていないか
    const near = (x) => Math.abs(daysTo(x.date, data.date)) <= 60;
    for (const [levy, k] of Object.entries(IN_INSPECT)) {
      const x = data.levy === levy ? others.find((o) => o.type === 'inspect' && o[k] > 0 && near(o)) : data.type === 'inspect' && data[k] > 0 ? others.find((o) => o.levy === levy && near(o)) : null;
      if (x) warn.push(data.levy ? `${md(x.date)}の車検の内訳に、${COSTS[k]}${n0(x[k])}円が入っています。同じものなら、二重になります` : `${md(x.date)}に、税金として${COSTS[k]}の記録があります。同じものなら、二重になります`);
    }
    const liab = (x) => x.type === 'insure' && /自賠責/.test(x.title) && near(x),
      own = data.type === 'inspect' && data.insurance > 0 ? others.find(liab) : null,
      inside = liab(data) ? others.find((x) => x.type === 'inspect' && x.insurance > 0 && near(x)) : null;
    if (own) warn.push(`${md(own.date)}に、保険として自賠責保険料の記録があります。同じものなら、二重になります`);
    if (inside) warn.push(`${md(inside.date)}の車検の内訳に、自賠責保険料${n0(inside.insurance)}円が入っています。同じものなら、二重になります`);
    if (others.some((x) => x.type === data.type && x.date === data.date && x.yen === data.yen && x.title === data.title)) warn.push('同じ日・同じ種類・同じ金額の記録が、すでにあります');
  }
  return { data, err, warn };
}
// 一緒に入れる整備を、それぞれ別の記録の形にする。日付・乗り物・走行距離・お店は、もとの入力 f と同じにする。何も入れていない行は飛ばす
export function parseItems(f, services, fills, today) {
  const rows = (f.items || []).filter((i) => i.type || i.title.trim() || i.yen !== ''),
    list = rows.map((i) => parseService({ ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, ''])), until: '', memo: '', vehicleId: f.vehicleId, date: f.date, by: f.by, km: f.km, place: f.place, ...i }, services, fills, today));
  return { list: list.map((x) => x.data), err: rows.some((i) => !i.type) ? '一緒にした整備の種類を選んでください' : list.find((x) => x.err)?.err || '', warn: [...new Set(list.flatMap((x) => x.warn))].filter((w) => /同じ日/.test(w)).map((w) => `一緒にした整備: ${w}`) };
}
