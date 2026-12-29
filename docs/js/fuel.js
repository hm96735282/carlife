// 燃費の計算と、入力の確かめ方。画面や保存に依存しない
export const sortFills = (a) => [...a].sort((x, y) => (x.date !== y.date ? (x.date < y.date ? -1 : 1) : x.odo - y.odo || (x.id < y.id ? -1 : 1)));

// 満タン法: 前回の満タンから今回の満タンまでの距離 ÷ その間に入れた量（今回分を含む）。
// 満タンでない給油は次の満タンに合算し、記録漏れや距離の食い違いをはさむ区間は計算しない。list は1台分
export function economy(list) {
  let from = null,
    litres = 0,
    yen = 0, // 金額の分からない給油をはさむと null
    prev = null;
  return sortFills(list).map((f) => {
    const wrong = !!prev && f.odo <= prev.odo,
      r = { ...f, dist: prev && !f.missed && !wrong ? f.odo - prev.odo : null, kmL: null, wrong };
    if (f.missed || wrong) from = null;
    litres += f.litres;
    yen = yen === null || !f.yen ? null : yen + f.yen;
    if (f.full) {
      if (from) Object.assign(r, { start: from.date, span: f.odo - from.odo, used: litres, cost: yen, kmL: (f.odo - from.odo) / litres });
      from = f;
      litres = 0;
      yen = 0;
    }
    prev = f;
    return r;
  });
}

// 期間の集計。平均燃費は、区間ごとの燃費の平均ではなく、距離の合計 ÷ 量の合計
export function summary(rows, since = '') {
  const inR = rows.filter((r) => r.date >= since),
    ok = inR.filter((r) => r.kmL),
    sum = (a, k) => a.reduce((t, r) => t + (r[k] || 0), 0),
    span = sum(ok, 'span'),
    priced = ok.filter((r) => r.cost);
  return {
    rows: inR,
    ok,
    avg: span ? span / sum(ok, 'used') : null,
    perKm: priced.length ? sum(priced, 'cost') / sum(priced, 'span') : null,
    yen: sum(inR, 'yen'),
    litres: sum(inR, 'litres'),
  };
}

// 月ごとの走行距離。給油と給油の間の距離を、その間の日数で均等に割り振るので、月の境目は推定になる。
// 記録漏れの区間も、オドメーターの差は分かるので含める。前より小さい（書き間違いの）オドメーターは飛ばす。
// part は、記録がその月の一部しかないこと。days は、記録のある日数（1か月あたりの平均に使う）
const DAY = 864e5,
  dayOf = (t) => new Date(t).toISOString().slice(0, 10);
export function distances(list, since = '') {
  const s = sortFills(list),
    months = new Map();
  let prev = s[0],
    total = 0;
  if (!prev) return { months: [], total: 0, days: 0 };
  const first = prev.date > since ? prev.date : since,
    last = s.at(-1).date,
    add = (date, km) => {
      if (date < since) return;
      months.set(date.slice(0, 7), (months.get(date.slice(0, 7)) || 0) + km);
      total += km;
    };
  for (const f of s.slice(1)) {
    if (f.odo <= prev.odo) continue;
    const a = Date.parse(prev.date),
      n = Math.round((Date.parse(f.date) - a) / DAY),
      km = f.odo - prev.odo;
    if (!n) add(f.date, km);
    for (let i = 0; i < n; i++) add(dayOf(a + i * DAY), km / n);
    prev = f;
  }
  const out = [];
  if (last >= first)
    for (let [y, m] = first.split('-').map(Number); ; m === 12 ? (y++, (m = 1)) : m++) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      if (k > last.slice(0, 7)) break;
      out.push({ month: k, km: months.get(k) || 0, part: `${k}-01` < s[0].date || dayOf(Date.UTC(y, m, 0)) > last });
    }
  return { months: out, total, days: Math.max(0, Math.round((Date.parse(last) - Date.parse(first)) / DAY)) };
}
// 月ごとの走行距離、燃費、ガソリン代。
// 燃費は、満タンから満タンまでの距離（span）と量（used）を日数で月に割り振る。cover は、燃費を計算できた日数。
// ガソリン代は給油した日の月に数える。noYen は、金額のない給油の件数
export function monthly(list) {
  const out = distances(list).months.map((m) => ({ ...m, days: new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5), 0)).getUTCDate(), span: 0, used: 0, cover: 0, yen: 0, noYen: 0, fills: 0 })),
    at = new Map(out.map((m) => [m.month, m]));
  for (const f of economy(list)) {
    const m = at.get(f.date.slice(0, 7));
    m.fills++;
    if (f.yen) m.yen += f.yen;
    else m.noYen++;
    if (!f.kmL) continue;
    const a = Date.parse(f.start),
      n = Math.round((Date.parse(f.date) - a) / DAY);
    for (let i = 0; i < Math.max(n, 1); i++) {
      const d = at.get(dayOf(a + i * DAY).slice(0, 7));
      d.span += f.span / (n || 1);
      d.used += f.used / (n || 1);
      if (n) d.cover++;
    }
  }
  return out;
}
// 月ごとの集計を、年ごとにまとめる
export function byYear(months) {
  const out = new Map();
  for (const m of months) {
    const year = m.month.slice(0, 4),
      o = out.get(year) || { year, n: 0, part: false };
    for (const k of ['km', 'days', 'span', 'used', 'cover', 'yen', 'noYen', 'fills']) o[k] = (o[k] || 0) + m[k];
    o.n++;
    o.part ||= m.part;
    out.set(year, o);
  }
  return [...out.values()].map((o) => ({ ...o, part: o.part || o.n < 12 }));
}

// 同じ車の、同じ日・同じ金額・同じ量の記録。二重に入れたかもしれないもの
export const twinOf = (list, f) => list.find((x) => x.id !== f.id && x.date === f.date && x.yen === f.yen && x.litres === f.litres);

export const digits = (s) => s.normalize('NFKC').replace(/[^\d.]/g, '');

// 前の記録。「前回からの距離」の起点にする
export function before(list, f) {
  const s = sortFills(list),
    i = s.findIndex((x) => x.id === f.id);
  if (i >= 0 && s[i].date === f.date) return s[i - 1];
  return s.filter((x) => x.id !== f.id && x.date <= f.date).at(-1);
}
const md = (s) => `${+s.slice(5, 7)}/${+s.slice(8)}`,
  km = (v) => Math.round(v).toLocaleString('ja-JP');
// 入力画面の内容（文字）を記録の形にし、おかしな所があれば err に書く
export function parseForm(f, list, today) {
  const others = sortFills(list.filter((x) => x.id !== f.id)),
    base = f.mode === 'trip' ? before(list, f)?.odo : 0,
    odo = Math.round(((base ?? 0) + Number(f.km)) * 10) / 10,
    lo = others.filter((x) => x.date < f.date).at(-1),
    hi = others.find((x) => x.date > f.date);
  const data = {
    vehicleId: f.vehicleId,
    date: f.date,
    odo,
    litres: Math.round(Number(f.litres) * 100) / 100,
    yen: Math.round(Number(f.yen)),
    full: !!f.full,
    missed: !!f.missed,
    place: f.place.trim(),
    memo: f.memo.trim(),
  };
  let err = '';
  if (!f.date) err = '日付を入れてください';
  else if (f.date > today) err = '未来の日付になっています';
  else if (f.mode === 'trip' && base === undefined) err = 'これより前の記録がないため、総走行距離で入れてください';
  else if (f.km !== '' && lo && odo <= lo.odo) err = `前回（${md(lo.date)}）の${km(lo.odo)} kmより大きい値にしてください`;
  else if (f.km !== '' && hi && odo >= hi.odo) err = `次の記録（${md(hi.date)}）の${km(hi.odo)} kmより小さい値にしてください`;
  else if (f.km !== '' && others.some((x) => x.date === f.date && x.odo === odo)) err = '同じ日に、同じ総走行距離の記録があります';
  return { data, err, ok: !err && Number(f.km) > 0 && data.litres > 0 && (data.yen > 0 || (!!f.free && f.yen === '')) };
}
