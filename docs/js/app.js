// 画面と操作。計算は fuel.js、保存は store.js、書き出しの形は pack.js
import { levyFor, plan, readBook, suggest, toData } from './book.js';
import { chart, periods } from './charts.js';
import { before, byYear, digits, distances, economy, monthly, parseForm, summary, twinOf } from './fuel.js';
import { MID, SPLITS, packRegroup, readRegroup, regroup } from './regroup.js';
import { DOCS, PARTS, dueOf, era, eraOfYear, fieldsOf, maxOf, parsePaper, unitOf } from './paper.js';
import { COSTS, EXTRAS, GROUPS, INSPECTS, LAPS, LEGAL, LEVIES, PAGES, SIDES, TYPES, canSelf, canShare, costKeys, daysTo, expiry, groupOf, guessOdo, noFilterInfo, noOdo, pageList, parseItems, parseService, reshape, rest, sideOf, sinceLast, sinceNow, sortServices, splitLegal, total, totals } from './service.js';
import * as S from './store.js';

const $ = (s) => document.querySelector(s),
  sheetEl = $('#sheet'),
  touch = matchMedia('(pointer:coarse)').matches,
  phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
  installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// 文字は必ずエスケープしてから画面に入れる
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n0 = (v) => Math.round(v).toLocaleString('ja-JP'),
  // 給油量は小数第2位、単価は検算のため小数第1位まで、いつも同じ桁数で出す。保存している値は丸めない
  n2 = (v) => v.toLocaleString('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  unit = (r) => (r.yen / r.litres).toFixed(1),
  n1 = (v) => (v == null ? '–' : v.toFixed(1));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  today = () => iso(new Date()),
  md = (s) => `${+s.slice(5, 7)}/${+s.slice(8)}`,
  ym = (s) => `${s.slice(0, 4)}年${+s.slice(5, 7)}月`,
  slash = (s) => s.replaceAll('-', '/'),
  when = (t) => new Date(t).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });
// 今月を含めて n か月分の、最初の日
const since = (n) => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth() - n + 1, 1));
};
const TYPE = { car: '車', bike: 'バイク' };
const P = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  plus: 'M12 5v14M5 12h14',
  chart: 'M4 19h16M5 15l5-5 4 3 6-7',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
};
const icon = (k) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;

// 整備・費用の種類のアイコンと色。似た種類は同じ色にまとめ、色の数を絞る。名前も必ず添えて、色だけで区別させない
//   fix: 車体の整備、care: 洗車と買い物、law: 点検・車検と保険と免許、road: 出かけたときの費用。色がないものは灰色
const KIND = {
  fuel: ['road', 'M5 20V5.5h8.5V20M3.5 20H15M7.5 8.5h3.5v3H7.5zM13.5 12.5h1.5a1.5 1.5 0 0 1 1.5 1.5v2.5a1.5 1.5 0 0 0 3 0V9.5L17 7'],
  wash: ['care', 'M5 20v-4l2-4.5h10l2 4.5v4zM8 16h.01M16 16h.01M8 5v2.5M12 3.5v4M16 5v2.5'],
  oil: ['fix', 'M12 3.5c3.8 4.4 6 7.3 6 10.3a6 6 0 0 1-12 0c0-3 2.2-5.9 6-10.3zM9.2 14a2.8 2.8 0 0 0 2.8 2.8'],
  tire: ['fix', 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5'],
  filter: ['fix', 'M7 4h10v3H7zM6 7h12v11.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 18.5zM9.5 10.5v6M12 10.5v6M14.5 10.5v6'],
  parts: ['fix', 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.4-3.4a5.6 5.6 0 0 1-7.5 7.5l-6.7 6.7a2.1 2.1 0 0 1-3-3l6.7-6.7a5.6 5.6 0 0 1 7.5-7.5z'],
  repair: ['fix', 'M10.5 4.5l9 9l-3 3l-9-9zM11.5 11.5L4.5 18.5l1.5 1.5l7-7M7.5 7.5l-2-1l3.5-3.5l1.5 1.5'],
  goods: ['care', 'M6 8.5h12l1 11.5H5zM9 11V7a3 3 0 0 1 6 0v4'],
  inspect: ['law', 'M9 5H6v15.5h12V5h-3M9 3.5h6v3.5H9zM9 13.5l2.2 2.2 4-4'],
  insure: ['law', 'M12 3.5l7 2.5v5.5c0 4.3-2.9 7.3-7 9c-4.1-1.7-7-4.7-7-9V6zM12 9v6M9 12h6'],
  park: ['road', 'M4.5 4.5h15v15h-15zM10 16.5v-9h2.8a2.7 2.7 0 0 1 0 5.4H10'],
  toll: ['road', 'M8.5 4L4.5 20M15.5 4l4 16M12 4.5v3M12 10.5v3M12 16.5v3'],
  cartax: ['law', 'M5.5 3.5h13v17h-13zM9 7.5l3 4.5l3-4.5M12 12v5M9.5 12.3h5M9.5 14.8h5'],
  body: ['care', 'M4 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M10.9 10.9L20 20M16.5 16.5l2.5-2.5M13.5 13.5l2-2'],
  license: ['law', 'M3.5 6h17v12.5h-17zM7 10.3a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0M6 15.6c.4-1.5 1.3-2.1 2.7-2.1s2.3.6 2.7 2.1M14 10.3h3.5M14 14h3.5'],
  other: ['', 'M6 12h.01M12 12h.01M18 12h.01'],
  unsorted: ['', 'M9 9.3a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 2M12 17.5h.01'],
};
// 履歴に出す種類の名前。費用のページには、給油もガソリンとして出す
const LABEL = { fuel: 'ガソリン', ...GROUPS };
const badge = (type) => {
  const [tone, d] = KIND[groupOf(type)];
  return `<span class="kind ${tone}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></span>`;
};
let form = null, // 開いている入力画面 { kind: 'fill' | 'service' | 'paper' | 'vehicle' | 'book' | 'confirm', ... }
  range = '1y',
  metric = 'km', // 分析で比べるもの。METRICS のどれか
  hist = 'fill', // 履歴に出すもの。給油（fill）、整備（fix）、費用（cost）
  year = '', // 費用の履歴を、1つの年に絞る
  only = '', // 整備と費用の履歴を、1つの種類に絞る
  drawnOn = today(),
  stale = false, // 入力中に、別の画面で記録が変わった
  timer;
const charts = [];

function toast(msg, label, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`;
  if (label)
    t.querySelector('button').onclick = () => {
      hide();
      run(fn);
    };
  const hide = () => {
    t.classList.remove('on');
    if (t.matches(':popover-open')) t.hidePopover();
  };
  if (!t.matches(':popover-open')) t.showPopover?.();
  t.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(hide, label ? 8000 : 4000);
}
const toastUndo = (msg, undo) =>
  toast(msg, '元に戻す', async () => {
    await undo();
    draw();
  });
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    console.error(e);
    toast(e.message || '処理できませんでした');
  }
}

// ---------- 画面 ----------
// 分析で比べるもの。of は集計（月か年）から { v: 値（なければ null）, part: 一部だけか, mark: 金額のない給油を含むか } を作る
const METRICS = {
  km: {
    name: '走行距離', unit: 'km', fmt: (v) => n0(v), deep: '長い距離', part: '記録がその期間の一部だけのものです。',
    note: '給油と給油の間の距離を日数で割り振った推定です。記録漏れの区間も含みます。',
    // 月の初日の給油で終わると、その月は0 kmになるので出さない
    of: (m) => ({ v: m.km || !m.part ? m.km : null, part: m.part }),
  },
  eco: {
    name: '燃費', unit: 'km/L', line: true, fmt: (v) => n1(v), deep: '良い燃費', part: '燃費を計算できた日が、その期間の一部だけのものです。',
    note: '満タンから満タンまでの距離と給油量を日数で割り振り、距離の合計÷給油量の合計で求めた推定です。',
    of: (m) => ({ v: m.used ? m.span / m.used : null, part: m.cover < m.days || m.part }),
  },
  yen: {
    name: 'ガソリン代', unit: '円', fmt: (v) => n0(v), deep: '高い金額', part: '記録がその期間の一部だけのものです。',
    note: '給油した日の月に数えています。',
    of: (m) => ({ v: m.fills && m.noYen === m.fills ? null : m.yen, part: m.part, mark: m.noYen > 0 }),
  },
};
const shown = (M, b) => `${b.v === null ? '–' : M.fmt(b.v)}${b.mark ? '※' : ''}`;
const sayOne = (M, b) => (b.v === null ? (b.mark ? '金額なし' : '記録なし') : `${M.fmt(b.v)} ${M.unit}${b.part ? '（一部の期間）' : ''}${b.mark ? '（金額のない給油あり）' : ''}`);
// 月や年ごとのグラフ。燃費は折れ線、ほかは縦棒。old は前の年の同じ月で、灰色で出す
const barChart = (M, list, title) => {
  if (!list.some((b) => b.v !== null || b.mark)) return '<p class="empty">この期間には表示できる記録がありません</p>';
  const say = (b) => `${b.name}  ${sayOne(M, b)}${b.old ? `\n前の年  ${sayOne(M, b.old)}` : ''}`;
  charts.push(['#c0', list, { fmt: M.fmt, say, line: M.line }]);
  return `${list.some((b) => b.old) ? '<p class="key sub"><span class="old"><i></i>前の年の同じ月</span><span><i></i>この期間</span></p>' : ''}<svg class="chart" id="c0" role="img" aria-label="${title}。${list.map((b) => say(b).replace('\n', '、')).join('。')}"></svg><p class="sub" id="press" hidden>${M.line ? '点' : '棒'}を押すと数値が出ます。</p>`;
};
// 年と月の一覧表。広い画面では行が年、狭い画面では行が月。値が大きいほど濃い色にする
const monthTable = (M, years, every) => {
  const mm = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')),
    full = [...every.values()].filter((b) => b.v !== null && !b.part).map((b) => b.v),
    lo = Math.min(...full),
    hi = Math.max(...full),
    deep = (v) => (hi > lo ? Math.round(5 + 40 * Math.max(0, Math.min(1, (v - lo) / (hi - lo)))) : 20),
    cell = (y, m) => {
      const b = every.get(`${y}-${m}`);
      return !b || b.v === null ? `<td>${b ? shown(M, b) : '–'}</td>` : `<td class="${b.part ? 'part' : ''}" style="background:color-mix(in srgb,var(--mark) ${deep(b.v)}%,transparent)">${shown(M, b)}</td>`;
    },
    table = (cls, cols, rows) => `<div class="grid-t num ${cls}"><table><thead><tr><td></td>${cols.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.map(([h, c]) => `<tr><th scope="row">${h}</th>${c.join('')}</tr>`).join('')}</tbody></table></div>`;
  return `<h3>月ごとの一覧（色が濃いほど${M.deep}）</h3>${table('wide', mm.map((m) => `${+m}月`), years.map((y) => [`${y}年`, mm.map((m) => cell(y, m))]))}${table('narrow', years.map((y) => `${y}年`), mm.map((m) => [`${+m}月`, years.map((y) => cell(y, m))]))}`;
};
const segs = (cls, label, attr, now, list) =>
  `<div class="seg ${cls}" role="group" aria-label="${label}">${list.map(([k, l]) => `<button data-${attr}="${esc(k)}" aria-pressed="${k === now}">${esc(l)}</button>`).join('')}</div>`;
// 画面の上の見出し。左右の矢印で次の乗り物へ、名前を押すと一覧が開く
const header = (page) => {
  const many = S.vehicles().length > 1,
    arrow = (n, d, l) => (many ? `<button data-step="${n}" aria-label="${l}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>` : '<span></span>');
  return `<div class="top">${arrow(-1, 'M15 5l-7 7 7 7', '前の乗り物')}<button class="name" data-cars aria-haspopup="dialog"><h1><span>${esc(S.vehicle().name)}</span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg></h1><small>${page}</small></button>${arrow(1, 'M9 5l7 7-7 7', '次の乗り物')}</div>`;
};
// 右上のボタン。書き出していない変更があれば、押すとそのまま書き出す。なければ設定を開く
const syncPill = () =>
  `<div class="bar">${S.dirty() ? `<button class="sync ${phone ? 'pending' : 'save'}" data-export aria-label="未保存の変更あり。押すとファイルに保存します">未保存の変更あり</button>` : `<button class="sync" data-go="settings">${S.info().savedAt ? '保存済み' : '未保存なし'}</button>`}</div>`;
const eco = (ok) => ok.map((r) => ({ v: r.kmL, l: md(r.date), t: slash(r.date) }));
function row(r, all) {
  const why = r.wrong ? '距離を確認' : r.missed ? '記録漏れあり' : !r.full ? '次の満タンに合算' : '計算の起点';
  return `<button class="row" data-edit="${esc(r.id)}"><span class="mid"><span class="t">${md(r.date)}　${esc(r.place || '店名なし')}</span><span class="s num">${n2(r.litres)} L・${r.yen ? `${n0(r.yen)}円（${unit(r)}円/L）` : '金額なし'}</span>${twinOf(all, r) ? '<span class="s warn-t">同じ内容の記録があります</span>' : ''}</span><span class="amt num">${r.kmL ? `${n1(r.kmL)} km/L` : '–'}<small${r.wrong ? ' class="warn-t"' : ''}>${r.kmL ? `${n0(r.span)} km` : why}</small></span></button>`;
}
// 給油と整備の件数。整備は、あるときだけ出す
const counts = (id) => `給油${S.fills(id).length}件${S.ownServices(id).length ? `・整備など${S.ownServices(id).length}件` : ''}`;
const total0 = () => S.count() + S.serviceCount() + S.paperCount();
// 点検・車検の「工賃」は、基本料のこと
const costName = (k, type) => (k === 'labor' && INSPECTS.includes(type) ? '基本料' : COSTS[k]);
const sumYen = (a) => a.reduce((t, x) => t + (x.yen || 0), 0);
const yenOf = (v) => (v === null ? '金額なし' : `${n0(v)}円`);
// どの税金か。バイクにかかるのは、自動車税ではなく軽自動車税
const isBike = (id) => S.vehicles().find((v) => v.id === id)?.type === 'bike';
const levyOf = (x) => (x.levy && x.levy !== 'car' ? x.levy : isBike(x.vehicleId) ? 'kei' : 'car');
// 何を買ったか、何を交換したかが大事な種類。一覧では、種類の名前より品名を大きく出す
const byItem = (type) => ['goods', 'parts', 'repair', 'other', 'unsorted'].includes(type);
// page は出す場所。整備（fix）では走行距離を、費用（cost）では金額と内訳を見せる
const guess = (x) => guessOdo(x, S.services(x.vehicleId), S.fills(x.vehicleId));
function kmOf(x) {
  if (x.odo) return `${n0(x.odo)} km`;
  const g = guess(x);
  return g ? `<span class="guess">約${n0(g.odo)} km<small>推測</small></span>` : '<span class="sub">– km</span>';
}
const lapText = (l) => `${l.about ? '約' : ''}${n0(l.km)} km`;
// オイル交換とタイヤ交換の行に添える、前回の交換からの走行距離
function lapOf(x) {
  const services = S.services(x.vehicleId),
    fills = S.fills(x.vehicleId);
  return Object.keys(LAPS).map((key) => {
    const l = sinceLast(key, x, services, fills),
      name = key === 'filter' ? 'フィルターは' : '前回から';
    return l ? `<span class="s wrap lap num">${name}${l.km === null ? (key === 'filter' ? '距離不明' : 'の距離は不明') : ` <b>${lapText(l)}</b>`}${l.gap ? `<span class="nw">（間に未記入${l.gap}件）</span>` : ''}</span>` : '';
  }).join('');
}
// いちばん新しい交換から、今までの走行距離
function laps(type = '') {
  const services = S.services(S.vehicle().id),
    fills = S.fills(S.vehicle().id),
    line = (key, sub, amt) => `<div class="row">${badge(key)}<span class="mid"><span class="item">${key === 'filter' ? 'フィルター交換' : LAPS[key]}から</span><span class="s wrap num">${sub}</span></span><span class="amt num">${amt}</span></div>`,
    rows = Object.keys(LAPS).filter((key) => !type || key === type || (key === 'filter' && type === 'oil')).map((key) => {
      const l = sinceNow(key, services, fills);
      if (l) return line(key, `${slash(l.date)}に交換${l.gap ? `<br>その後に、未記入のオイル交換${l.gap}件` : ''}`, l.km === null ? `<small>${l.at ? '距離は不明' : '交換後の記録なし'}</small>` : `<b>${lapText(l)}</b><small>${md(l.at)}の記録まで</small>`);
      return key === 'filter' && services.some(noFilterInfo) ? line(key, 'オイル交換の記録を押して「交換した」を選ぶと、距離が出ます', '<small>記録なし</small>') : '';
    }).join('');
  return rows && `<section class="card laps">${rows}</section>`;
}
// 入力画面で、走行距離が空のあいだに出す説明
function guessNote(f) {
  if (f.km !== '' || !f.date || sideOf(f.type) !== 'fix') return '';
  const g = guess({ ...f, odo: null });
  if (!g) return f.date > (S.fills(f.vehicleId).map((x) => x.date).sort().at(-1) || '9') ? '空欄のままでも、次の給油を記録すると、距離を推測して出します。' : 'この日の前後の記録がそろわないため、距離は推測できません。';
  const at = (m) => `${slash(m.date)}の${n0(m.odo)} km`;
  return `<b class="guess num">推測 約${n0(g.odo)} km</b><br>${g.lo === g.hi ? `同じ日の記録（${n0(g.lo.odo)} km）` : `${at(g.lo)}と${at(g.hi)}の間を、日数で割り振った値`}です。実際の距離を入れると、そちらに替わります。`;
}
function serviceRow(x, page) {
  const line = (l) => l.filter(Boolean).map((t) => (/^(満期|フィルター)/.test(t) ? `<span class="nw">${esc(t)}</span>` : esc(t))).join('・'),
    out = (name, l, more, amt) => `<button class="row" data-edit="${esc(x.id)}">${badge(x.type)}<span class="mid">${name}<span class="s wrap num">${line(l)}</span>${more}</span><span class="amt num">${amt}</span></button>`,
    head = (type, what) => `<span class="item"><b>${type}</b>${what ? `<span class="what">${esc(what)}</span>` : ''}</span>`;
  if (x.type === 'fuel') return out(head(LABEL.fuel, x.place), [md(x.date), `${n2(x.litres)}\u00a0L`, `${unit(x)}円/L`], '', yenOf(x.yen));
  const left = rest(x),
    // 品名がなければ、メモの1行目で補う
    item = byItem(x.type) ? x.title || x.memo.split('\n')[0] : '',
    split = page === 'fix' || left === null ? [] : [...Object.keys(COSTS).filter((k) => x[k] !== null).map((k) => `${costName(k, x.type)} ${n0(x[k])}円`), ...(left ? [left > 0 ? `${INSPECTS.includes(x.type) ? '内訳の分からない分' : 'その他'} ${n0(left)}円` : `値引きなど −${n0(-left)}円`] : [])],
    sub = [md(x.date), !x.vehicleId && '共通', (item || x.type === 'cartax') && TYPES[x.type], x.type === 'unsorted' && x.cat, ['goods', 'parts'].includes(x.type) && !item && '品名なし', x.type === 'repair' && !item && '箇所の記入なし', (item || x.title) && x.place, x.type === 'insure' && x.until && `満期\u00a0${slash(x.until)}`, page === 'fix' && canSelf(x.type) && x.by === 'self' && '自分で作業', x.type === 'oil' && (x.filter ? 'フィルターも交換' : page === 'fix' && noFilterInfo(x) && 'フィルターは未記入'), x.inspectId ? '車検で支払い' : x.visit && !INSPECTS.includes(x.type) && S.services(x.vehicleId).some((s) => s.visit === x.visit && INSPECTS.includes(s.type)) && '点検・車検と一緒'];
  // 点検・車検で払った総額。法定費用や、まとめて入れた整備は、別の行に出ている
  if (page === 'cost' && INSPECTS.includes(x.type)) {
    const paid = x.yen + (x.legal || 0) + (x.visit ? sumYen(S.services(x.vehicleId).filter((s) => s.visit === x.visit && s.id !== x.id)) : 0);
    if (paid !== x.yen) split.push(`${groupOf(x.type) === x.type ? '車検' : '点検'}で払った総額 ${n0(paid)}円`);
  }
  return out(
    item ? `<b class="item name">${esc(item)}</b>` : head(x.type === 'cartax' ? LEVIES[levyOf(x)] : TYPES[x.type], x.title || x.place),
    sub,
    split.length ? `<span class="s wrap num">${split.map((t, i) => `<span class="nw">${t}${i < split.length - 1 ? '・' : ''}</span>`).join('<wbr>')}</span>` : page === 'fix' ? lapOf(x) : '',
    page === 'cost' ? yenOf(x.yen) : kmOf(x),
  );
}
// 車検の満了日。車検も車検証も登録していない乗り物には出さない
function due() {
  const o = dueOf(S.services(S.vehicle().id), S.paper(S.vehicle().id)),
    d = o?.date;
  if (!d) return '';
  const n = daysTo(d, today());
  return `<p class="card due"><span>車検の満了日</span><b class="num">${slash(d)}</b><span class="num ${n < 0 ? 'err' : 'sub'}">${n < 0 ? `${-n}日過ぎています` : n ? `あと${n}日` : '今日まで'}</span>${o.other ? `<span class="warn-t">車検証と車検の記録で、満了日が違います（もう一方は${slash(o.other)}）。早い方を出しています。</span>` : ''}</p>`;
}
// 車検証の情報を開く行。ホームに出す
function paperRow() {
  const p = S.paper(S.vehicle().id);
  return `<section class="card" style="padding-block:4px"><button class="row" data-paper>${badge('inspect')}<span class="mid"><span class="item"><b>${p ? DOCS[p.doc].name : S.vehicle().type === 'car' ? '車検証' : '車検証・届出済証など'}</b></span><span class="s">${p ? esc([p.number, p.maker, p.model].filter(Boolean).join('・') || '登録済み') : '未登録です。押すと登録できます'}</span></span><svg class="i go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></section>`;
}
// 登録した情報の1項目
function paperValue(f, p) {
  const v = p[f.key];
  if (f.as === 'date') return `${slash(v)} <span class="sub">${era(v)}${+v.slice(5, 7)}月${+v.slice(8)}日</span>`;
  if (f.as === 'month') return v.length > 4 ? `${ym(v)} <span class="sub">${era(`${v}-28`)}${+v.slice(5)}月</span>` : `${v}年 <span class="sub">${eraOfYear(v)}</span>`;
  const u = unitOf(f, p);
  return `${esc(v)}${u && /[\d\])]$/.test(v) ? ` ${u}` : ''}`;
}
// 未分類の記録の内訳。次にどの種類を足すかを決めるために、家計簿のカテゴリごとの件数と金額を出す
function cats(list) {
  const m = new Map();
  for (const x of list) {
    const o = m.get(x.cat || 'カテゴリなし') || { n: 0, yen: 0 };
    m.set(x.cat || 'カテゴリなし', { n: o.n + 1, yen: o.yen + (x.yen || 0) });
  }
  return `<section class="card"><h2>家計簿のカテゴリごとの内訳</h2>${[...m].sort((a, b) => b[1].n - a[1].n).map(([k, o]) => `<p class="cat"><span>${esc(k)}<span class="sub num">${o.n}件・${n0(o.yen)}円</span></span><button class="link" data-retype="${esc(k)}">種類を付ける</button></p>`).join('')}</section>`;
}
const recent = () => {
  const all = sortServices(S.services(S.vehicle().id));
  // 給油と整備は別の欄に出ているので、費用は、そのほかのものだけを出す
  return laps() + Object.entries(SIDES).map(([k, l]) => {
    const list = all.filter((x) => sideOf(x.type) === k);
    return list.length ? `<section class="card"><header><h2>${k === 'fix' ? `最近の${l}` : l}</h2><button class="link" data-go="history:${k}">すべて見る</button></header>${list.slice(-3).reverse().map((x) => serviceRow(x, k)).join('')}</section>` : '';
  }).join('');
};
const empty = () => `<section class="card empty"><p>${esc(S.vehicle().name)}の給油記録はまだありません。</p><button class="btn pri" data-new style="margin-top:14px">最初の給油を入力</button></section>`;
function notices() {
  const { dirtySince, savedAt } = S.info();
  if (phone && !installed)
    return `<p class="note warn"><b>先にホーム画面へ追加してください。</b>共有ボタンから「ホーム画面に追加」を選び、そのアイコンから開いて記録を始めます。ブラウザの画面で付けた記録は、アイコンの画面には出ないことがあります。</p>`;
  if (total0() && dirtySince && Date.now() - dirtySince > 7 * 864e5)
    return `<div class="note"><b>控えの書き出しをおすすめします。</b>${savedAt ? '前回の書き出しのあとに' : 'まだ'}書き出していない変更が、1週間以上前からあります。<br><button class="btn pri" data-export>書き出す</button></div>`;
  return '';
}
const views = {
  home() {
    const list = S.fills(S.vehicle().id),
      all = economy(list),
      top = `${header('ホーム')}${notices()}${due()}${paperRow()}`;
    if (!all.length) return top + empty() + recent();
    const y = summary(all, since(12)),
      m = summary(all, since(1)),
      last = all.findLast((r) => r.kmL),
      diff = last && y.ok.length > 1 ? Math.round((last.kmL - y.avg) * 10) / 10 : null;
    charts.push(['#c1', eco(y.ok), { unit: 'km/L', avg: y.avg }]);
    const cmp = diff === null ? '' : diff === 0 ? '1年平均と同じです' : `1年平均より${Math.abs(diff).toFixed(1)} km/L${diff > 0 ? '良い' : '低い'}値です`;
    return `${top}<div class="two"><section class="card hero"><h2>直近の燃費</h2><p class="big num">${n1(last?.kmL)}<small>km/L</small></p><p class="sub">${last ? `${md(last.date)}の給油。${cmp}` : '満タンの給油を2回記録すると表示されます'}</p><div class="tiles num"><div><span class="sub">今月の給油代</span><b>${n0(m.yen)}円</b></div><div><span class="sub">今月の給油量</span><b>${n2(m.litres)} L</b></div></div></section>
    <section class="card"><header><h2>燃費の推移（1年）</h2><span class="sub">点線は平均</span></header><svg class="chart" id="c1" role="img" aria-label="燃費の推移"></svg></section></div>
    <section class="card"><header><h2>最近の給油</h2><button class="link" data-go="history:fill">すべて見る</button></header>${all.slice(-3).reverse().map((r) => row(r, list)).join('')}</section>${recent()}`;
  },
  history() {
    const v = S.vehicle().id,
      // 費用の合計。絞っていなければ種類ごとに、1つの種類に絞ったらその累計を出す。整備のページでは、絞ったときだけ全期間で出す
      sums = (services, fills, years, y, now) => {
        const rows = totals(services, fills, y).filter((o) => !now || o.type === now),
          sum = (a, k) => a.reduce((t, o) => t + o[k], 0),
          // 本体代は桁が違うので、棒は付けず、除いた維持費の合計を添える
          body = now ? 0 : rows.find((o) => o.type === 'body')?.yen || 0,
          max = Math.max(1, ...rows.filter((o) => o.type !== 'body').map((o) => o.yen)),
          none = sum(rows, 'none'),
          title = now ? `${LABEL[now]}の${y ? `費用（${+y}年）` : '累計費用'}` : '種類ごとの合計',
          pick = years.length ? `<select data-year aria-label="期間"><option value="">全期間</option>${years.map((k) => `<option ${k === y ? 'selected' : ''} value="${k}">${+k}年</option>`).join('')}</select>` : '',
          name = (o) => LEVIES[o.levy] || LABEL[o.type],
          line = (o) => `<div class="sum">${badge(o.type)}<div><p><span>${name(o)}<span class="sub num">${[o.shared && '共通', o.n && `${o.n}件`, o.none && `金額なし${o.none}件`].filter(Boolean).join('・')}</span></span><b class="num">${o.n ? `${n0(o.yen)}円` : '–'}</b></p>${o.yen && o.type !== 'body' ? `<i style="width:${Math.max(1, (o.yen / max) * 100).toFixed(1)}%"></i>` : ''}</div></div>`,
          // 税金に絞ったら、どの税金かごとに分ける
          taxes = splitLegal(services).filter((x) => x.type === 'cartax'),
          bars = now === 'cartax' ? Object.keys(LEVIES).flatMap((k) => totals(taxes.filter((x) => levyOf(x) === k), [], y).map((o) => ({ ...o, levy: k }))).map(line).join('') : now ? '' : rows.map(line).join(''),
          legal = splitLegal(services).reduce((t, x) => t + (x.inspectId && x.date.startsWith(y) && (now === 'inspect' || x.type === now) ? x.yen : 0), 0),
          notes = [now && y && `全期間の累計は${n0(sum(totals(services, fills).filter((o) => o.type === now), 'yen'))}円です。`, none && `金額の入っていない記録が${none}件あります。合計には含みません。`, legal && now !== 'inspect' && `このうち${n0(legal)}円は、車検で払った分です。`, legal && now === 'inspect' && `車検で払った法定費用${n0(legal)}円は、「税金」と「保険」に入っています。`, rows.some((o) => o.shared) && '「共通」の記録は、どの乗り物の合計にも入ります。'].filter(Boolean);
        return `<section class="card sums"><header><h2>${title}</h2>${pick}</header><p class="yen num"><b>${n0(sum(rows, 'yen'))}</b>円${now ? `<span class="sub">${sum(rows, 'n')}件</span>` : ''}</p>${body ? `<p class="keep num">本体代を除く維持費 <b>${n0(sum(rows, 'yen') - body)}円</b></p>` : ''}${bars}${notes.map((t) => `<p class="sub num">${t}</p>`).join('')}</section>`;
      };
    const top = `${header('履歴')}${segs('', '履歴の種類', 'hist', hist, [['fill', '給油'], ...Object.entries(PAGES)])}`;
    if (hist !== 'fill') {
      const fills = S.fills(v),
        services = S.services(v),
        whole = pageList(hist, services, fills).reverse(),
        years = [...new Set([...services, ...fills].map((x) => x.date.slice(0, 4)))].sort().reverse(),
        inYear = hist === 'cost' && years.includes(year) ? year : '',
        list = whole.filter((x) => x.date.startsWith(inYear)),
        have = Object.keys(LABEL).filter((k) => list.some((x) => groupOf(x.type) === k)),
        now = have.includes(only) ? only : '',
        months = new Map();
      for (const x of list) if (!now || groupOf(x.type) === now) months.set(x.date.slice(0, 7), [...(months.get(x.date.slice(0, 7)) || []), x]);
      if (!whole.length) return `${top}<section class="card empty"><p>${esc(S.vehicle().name)}の${PAGES[hist]}の記録はまだありません。</p><button class="btn pri" data-new style="margin-top:14px">最初の記録を入力</button></section>`;
      return `${top}${hist === 'fix' ? due() : ''}${have.length > 1 ? `<div class="chips slide" role="group" aria-label="種類で絞る">${[['', 'すべて'], ...have.map((k) => [k, LABEL[k]])].map(([k, l]) => `<button class="chip" data-only="${k}" aria-pressed="${k === now}">${k && badge(k)}${l}</button>`).join('')}</div>` : ''}${hist === 'fix' && (!now || Object.hasOwn(LAPS, now)) ? laps(now) : ''}${now === 'unsorted' ? cats(list.filter((x) => x.type === now)) : ''}${hist === 'cost' ? sums(services, fills, years, inYear, now) : now ? sums(services, [], [], '', now) : ''}${hist === 'fix' && list.some((x) => (!now || groupOf(x.type) === now) && guess(x)) ? '<p class="sub gap">「約」の距離は、前後の記録の日付から推測した値と、それを使って計算した値です。記録を押すと、実際の距離を入れられます。</p>' : ''}${[...months].map(([k, a]) => `<div class="day"><span>${ym(k)}</span><span class="sub num">${hist === 'fix' ? `${a.length}件` : `${n0(a.reduce((s, x) => s + (x.yen || 0), 0))}円`}</span></div><section class="card" style="padding-block:4px">${a.map((x) => serviceRow(x, hist)).join('')}</section>`).join('')}`;
    }
    const list = S.fills(S.vehicle().id),
      g = new Map();
    economy(list).reverse().forEach((r) => {
      const k = r.date.slice(0, 7);
      g.set(k, [...(g.get(k) || []), r]);
    });
    return `${top}${g.size ? '' : empty()}${[...g].map(([k, a]) => `<div class="day"><span>${ym(k)}</span><span class="sub num">${n0(a.reduce((s, r) => s + r.yen, 0))}円</span></div><section class="card" style="padding-block:4px">${a.map((r) => row(r, list)).join('')}</section>`).join('')}`;
  },
  analysis() {
    const fills = S.fills(S.vehicle().id),
      all = economy(fills),
      top = header('分析');
    if (!all.length) return top + empty();
    const from = { '3m': since(3), '1y': since(12), all: '' }[range],
      s = summary(all, from),
      dist = distances(fills, from),
      perMonth = dist.days ? (dist.total / dist.days) * (365.25 / 12) : null,
      noYen = s.rows.filter((r) => !r.yen).length,
      M = METRICS[metric],
      months = monthly(fills),
      every = new Map(months.map((m) => [m.month, M.of(m)])),
      // 全期間は年ごと、それ以外は月ごと。記録が1年分だけのときは、棒が1本になるので月ごと
      years = range === 'all' ? byYear(months) : [],
      yearly = years.length > 1,
      bars = yearly
        ? years.map((y) => ({ ...M.of(y), name: `${y.year}年`, l: `${y.year}年` }))
        : months.filter((m) => m.month >= from.slice(0, 7)).map(({ month: k }, i) => ({ ...every.get(k), name: ym(k), l: `${+k.slice(5)}月`, y: !i || k.endsWith('-01') ? `${k.slice(0, 4)}年` : '', old: every.get(`${k.slice(0, 4) - 1}${k.slice(4)}`) }));
    while (bars.length && bars.at(-1).v === null && !bars.at(-1).mark) bars.pop();
    // 何年分も並ぶときは、目盛りに年も入れる
    const tick = (d) => (range === 'all' ? `${d.slice(2, 4)}/${+d.slice(5, 7)}` : md(d)),
      best = [...s.ok].sort((a, b) => b.kmL - a.kmL),
      seen = [...bars, ...bars.map((b) => b.old), ...(yearly ? every.values() : [])].filter(Boolean),
      tile = (l, v, sub) => `<div><span class="sub">${l}</span><b>${v}</b>${sub ? `<span class="sub">${sub}</span>` : ''}</div>`,
      line = (t, u) => `<h3 class="line">${t}<span class="sub">${u}</span></h3><svg class="chart" id="c1" role="img" aria-label="${t}"></svg>`;
    let more = '';
    if (metric === 'eco') {
      charts.push(['#c1', eco(s.ok).map((d, i) => ({ ...d, l: tick(s.ok[i].date) })), { unit: 'km/L', avg: s.avg }]);
      more = `${line('給油1回ごとの燃費', 'km/L・点線は平均')}${best.length > 1 ? `<p class="sub num" style="margin-top:8px">最高は${slash(best[0].date)}の${n1(best[0].kmL)} km/L、最低は${slash(best.at(-1).date)}の${n1(best.at(-1).kmL)} km/Lです。</p>` : ''}`;
    }
    if (metric === 'yen') {
      charts.push(['#c1', s.rows.filter((r) => r.yen).map((r) => ({ v: r.yen / r.litres, l: tick(r.date), t: slash(r.date) })), { unit: '円/L' }]);
      more = line('給油1回ごとのガソリン単価', '円/L');
    }
    return `${top}${segs('', '期間', 'range', range, [['3m', '3か月'], ['1y', '1年'], ['all', '全期間']])}
    <section class="card tiles four num" aria-label="この期間のまとめ">${tile('平均燃費', `${n1(s.avg)} km/L`)}${tile('1kmあたり', `${n1(s.perKm)}円`)}${tile('走行距離', `${n0(dist.total)} km`, perMonth === null ? '' : `1か月平均 ${n0(perMonth)} km`)}${tile('ガソリン代', `${n0(s.yen)}円`, noYen ? `金額なしの${noYen}件を除く` : '')}</section>
    <section class="card"><div class="tabs" role="group" aria-label="比べるもの">${Object.entries(METRICS).map(([k, m]) => `<button data-metric="${k}" aria-pressed="${k === metric}">${m.name}</button>`).join('')}</div>
      <header><h2>${yearly ? '年' : '月'}ごとの${M.name}</h2><span class="sub">${M.unit}</span></header>${barChart(M, bars, `${yearly ? '年' : '月'}ごとの${M.name}`)}${yearly ? monthTable(M, years.map((y) => y.year), every) : ''}
      <p class="sub" style="margin-top:8px">${M.note}${seen.some((b) => b.part && b.v !== null) ? `${M.line ? `白抜きの点${yearly ? 'と点線の囲み' : ''}` : '点線の囲み'}は、${M.part}` : ''}${seen.some((b) => b.mark) ? '※は金額のない給油を含み、その分は入っていません。' : ''}</p>${more}</section>`;
  },
  paper() {
    const p = S.paper(S.vehicle().id),
      top = header(p ? DOCS[p.doc].full : '車検証などの情報');
    if (!p) return `${top}<section class="card empty"><p>${esc(S.vehicle().name)}の${S.vehicle().type === 'car' ? '車検証' : '車検証や届出済証'}の情報は、まだ登録していません。</p><button class="btn pri" data-pedit style="margin-top:14px">登録する</button></section>`;
    const fs = fieldsOf(p.doc),
      none = fs.filter((f) => !p[f.key]),
      o = dueOf(S.services(p.vehicleId), p);
    return `${top}${due()}${o?.old ? '<p class="note warn">この車検証の満了日は、前の車検のときのものです。新しい車検証の内容に直してください。</p>' : ''}<div class="btns" style="margin-bottom:14px"><button class="btn pri" data-pedit>内容を直す</button></div>
    <div class="papers">${Object.entries(PARTS).map(([k, l]) => {
      const has = fs.filter((f) => f.part === k && p[f.key]);
      return has.length ? `<section class="card"><h2>${l}</h2><dl>${has.map((f) => `<div${f.as === 'long' ? ' class="long"' : ''}>${f.as === 'long' ? '' : `<dt>${f.label}</dt>`}<dd class="num">${paperValue(f, p)}</dd></div>`).join('')}</dl></section>` : '';
    }).join('')}</div>${none.length ? `<p class="sub">未入力の項目: ${none.map((f) => f.label).join('、')}</p>` : ''}`;
  },
  settings() {
    const { savedAt } = S.info(),
      n = S.dirty();
    return `<h1>設定</h1>${notices()}<div class="half"><section class="card"><h2>乗り物</h2><p class="sub">押すと、名前や種類を変えられます。</p>${S.vehicles().map((v) => `<button class="row" data-vedit="${esc(v.id)}"><span class="mid"><span class="t">${esc(v.name)}</span><span class="s">${TYPE[v.type]}・${counts(v.id)}</span></span><span class="link" style="margin:0;min-height:0">変更</span></button>`).join('')}<button class="btn" data-vnew style="margin-top:8px">乗り物を追加</button></section>
    <div><section class="card"><h2>ファイルに書き出す</h2><p class="sub gap">記録はこの端末の中だけにあります。すべての記録を1つのファイルにして、もう一方の端末への受け渡しと、消えたときの控えに使います。${S.paperCount() ? '車検証などの氏名や住所も、このファイルに入ります。' : ''}<br>${savedAt ? `最後の書き出し: ${when(savedAt)}${n ? '（そのあとに変更あり）' : ''}` : 'まだ書き出していません。'}</p><div class="btns"><button class="btn pri" data-export>書き出す</button>${!phone && navigator.canShare?.({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] }) ? '<button class="btn" data-share>AirDropなどで送る</button>' : ''}</div>${phone ? '<p class="sub" style="margin-top:10px">「iCloud Drive」に保存すると、記録がiCloudに送られます。端末内だけに置くときは「このiPhone内」を選んでください。</p>' : ''}</section>
    <section class="card"><h2>ファイルを読み込む</h2><p class="sub gap">今の記録に統合します。同じ記録を両方で直したときは、後から直した方が残ります。同じファイルを何度読み込んでも、二重にはなりません。</p><label class="btn" tabindex="0">ファイルを選ぶ<input type="file" id="file" accept=".json,application/json" hidden></label></section>
    <section class="card"><h2>家計簿から取り込む</h2><p class="sub gap">家計簿アプリで書き出したファイル（.json）から、「車・バイク」の支出を取り込みます。洗車、オイル交換、物品購入、点検・車検、保険、駐車場、高速料金などに分けた案を、確かめてから取り込みます。前に取り込んだ支出は、二重になりません。</p><label class="btn" tabindex="0">家計簿のファイルを選ぶ<input type="file" id="book" accept=".json,application/json" hidden></label></section>
    <section class="card"><h2>家計簿の分類を更新する</h2><p class="sub gap">家計簿アプリの「車・バイク」の分類を、このアプリの分け方にそろえます。自賠責保険料は「保険」、重量税などは「税金」に入ります。「車両購入」は「本体代」に改め、2つの法定費用のカテゴリはなくします。1件にまとまった車検費用も分けられます。変わる内容を確かめてから、家計簿アプリで読み込む更新用のファイルを作ります。このアプリの記録は変わりません。</p><label class="btn" tabindex="0">家計簿のファイルを選ぶ<input type="file" id="regroup" accept=".json,application/json" hidden></label></section></div></div>`;
  },
};
const paint = () => {
  charts.forEach(([s, d, o]) => {
    if (o.say) $('#press').hidden = !periods($(s), d, o);
    else chart($(s), d, o);
  });
  // 年が多くて表が横にはみ出すときは、新しい年から見せる
  document.querySelectorAll('.grid-t').forEach((e) => (e.scrollLeft = e.scrollWidth));
};
const route = () => (Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : 'home');
function draw() {
  // 記録を読み終える前に描くと、記録が0件に見えてしまう
  if (!S.isReady()) return;
  stale = false;
  const r = route(),
    a = (k, i, l) => `<a href="#${k}" ${k === (r === 'paper' ? 'home' : r) ? 'aria-current="page"' : ''}>${icon(i)}${l}</a>`;
  $('#nav').innerHTML = `<span class="brand">カーライフ</span>${a('home', 'home', 'ホーム')}${a('history', 'list', '履歴')}<button class="add" data-new>${icon('plus')}入力</button>${a('analysis', 'chart', '分析')}${a('settings', 'gear', '設定')}`;
  charts.length = 0;
  $('#tip').classList.remove('on');
  $('#main').innerHTML = syncPill() + views[r]();
  drawnOn = today();
  paint();
}

// ---------- 入力画面 ----------
const shell = (title, body, ok = '保存') => `<div class="sh"><button data-close>閉じる</button><h2>${title}</h2>${ok ? `<button data-ok>${ok}</button>` : '<span></span>'}</div><div class="body">${body}</div>`;
const lastPlace = (id) => economy(S.fills(id)).at(-1)?.place || '';
const newFill = (vehicleId = S.vehicle().id) => ({ kind: 'fill', id: null, vehicleId, date: today(), mode: 'odo', km: '', litres: '', yen: '', full: true, missed: false, place: lastPlace(vehicleId), memo: '' });
const editFill = (f) => ({ ...f, kind: 'fill', mode: 'odo', km: String(f.odo), litres: f.litres.toFixed(2), yen: f.yen ? String(f.yen) : '', free: !f.yen });
const newService = (side, type = '', vehicleId = S.vehicle().id) => ({ kind: 'service', side, id: null, vehicleId, type, by: 'shop', date: today(), title: '', km: '', yen: '', ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, ''])), auto: true, until: '', place: '', memo: '' });
const editService = (x) => {
  const s = (v) => (v === null ? '' : String(v));
  return { ...x, kind: 'service', km: s(x.odo), yen: s(x.yen), ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, s(x[k])])), auto: x.yen === null || rest(x) === 0 };
};
const parsedService = () => parseService({ ...form, levy: form.type === 'cartax' ? levyOf(form) : undefined }, S.services(form.vehicleId), S.fills(form.vehicleId), today());
// 一緒に入れる整備。整備ではない種類に変えたら、欄が消えるので保存しない
const extraRecords = (f, data) => (sideOf(data.type) === 'fix' ? parseItems(f, S.services(f.vehicleId), S.fills(f.vehicleId), today()) : { list: [], err: '', warn: [] });
function previewService() {
  const { data, err, warn } = parsedService();
  if (err) return `<span class="${form.type ? 'err' : 'sub'}">${esc(err)}</span>`;
  const left = rest(data),
    more = extraRecords(form, data),
    all = [data, ...more.list];
  if (more.err) return `<span class="err">${esc(more.err)}</span>`;
  warn.push(...more.warn);
  return `<span class="sub">${more.list.length ? `${all.length}件の合計` : '合計'}</span> <b class="num">${yenOf(all.every((x) => x.yen === null) ? null : sumYen(all))}</b>${left ? `<br><span class="sub num">${left > 0 ? `内訳に入っていない分が${n0(left)}円あります` : `内訳の合計より${n0(-left)}円少ない金額です（値引きなど）`}</span>` : ''}${warn.map((w) => `<br><span class="warn-t">${esc(w)}</span>`).join('')}`;
}
// 新しく登録するときは、整備に入れた車検の満了日を写しておく
const editPaper = (v) => {
  const p = S.paper(v.id),
    f = { ...(p || { doc: v.type === 'car' || expiry(S.services(v.id)) ? 'shaken' : '', until: expiry(S.services(v.id)) || '' }), kind: 'paper', id: p?.id || null, vehicleId: v.id, firstY: p?.first?.slice(0, 4) || '', firstM: p?.first?.slice(5) || '' };
  return { ...f, was: JSON.stringify(parsePaper(f, today()).data) };
};
function previewPaper() {
  const { data, err } = parsePaper(form, today()),
    a = expiry(S.services(form.vehicleId)),
    o = dueOf(S.services(form.vehicleId), data),
    n = Object.keys(data).length - 2;
  return `${err ? `<span class="${n ? 'err' : 'sub'}">${esc(err)}</span>` : `<span class="sub">入力した項目</span> <b class="num">${n}</b> <span class="sub num">/ ${fieldsOf(form.doc).length}</span>`}${form.doc === 'shaken' && a && (!data.until || o.old || o.other) ? `<br><span class="warn-t">整備の「車検」の記録では、次の満了日は${slash(a)}です。</span><br><button class="btn" data-usedue>この日にする</button>` : ''}`;
}
const recSeg = (f) => (f.id ? '' : segs('', '記録の種類', 'rec', f.side || 'fill', [['fill', '給油'], ...Object.entries(SIDES)]));
const carSelect = (f) => (S.vehicles().length > 1 ? `<label class="f" style="border:0"><span>乗り物</span><select id="f-vehicleId" data-f="vehicleId">${canShare(f.type) ? `<option value="" ${f.vehicleId ? '' : 'selected'}>共通（乗り物を決めない）</option>` : ''}${S.vehicles().map((v) => `<option value="${esc(v.id)}" ${v.id === f.vehicleId ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : '');
const HINT = { wash: '手洗い、洗車機など', oil: '銘柄、量など', tire: '銘柄、サイズなど', parts: 'ワイパー、電池など', goods: '買った物', inspect: '交換した部品など', check12: '交換した部品など', check24: '交換した部品など', check: '点検の内容など', insure: '任意保険、自賠責など', park: '用事など', toll: '区間など', cartax: '2026年度分、税金の名前など', body: '車種、頭金など', license: '更新、教習、講習など', repair: 'パンク、キズなど', other: '取り付けなど', unsorted: '' };
const parsed = () => parseForm(form, S.fills(form.vehicleId), today());
function preview() {
  const { data, err, ok } = parsed(),
    list = S.fills(form.vehicleId),
    // 給油量か金額の入れ間違いに気づけるように、計算した単価を出す
    price = data.litres > 0 && data.yen > 0 ? `<br><span class="sub num">単価 ${unit(data)}円/L（金額÷給油量）</span>` : '';
  if (err) return `<span class="err">${esc(err)}</span>${price}`;
  if (!ok) return `<span class="sub">走行距離、給油量、金額を入れると、燃費が出ます</span>${price}`;
  const me = { ...data, id: form.id || '\uffff' },
    e = economy([...list.filter((x) => x.id !== form.id), me]).find((x) => x.id === me.id),
    twin = twinOf(list, me) ? '<br><span class="warn-t">同じ日・同じ金額・同じ量の記録が、すでにあります</span>' : '';
  return (
    (e.kmL
      ? `<span class="sub">今回の燃費</span><br><b class="num">${n1(e.kmL)} km/L</b> <span class="sub num">${n0(e.span)} km走行</span>`
      : `<span class="sub">${data.missed ? '記録漏れがあるため、今回の燃費は計算しません' : data.full ? '次の満タン給油から燃費が出ます' : '次に満タンにしたとき、今回の分も合わせて計算します'}</span>`) + price + twin
  );
}
const carPick = (attr, now, none) => `<select ${attr} aria-label="乗り物"><option value="">${none}</option>${S.vehicles().map((v) => `<option value="${esc(v.id)}" ${v.id === now ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>`;
const sameCat = (cat) => S.allServices().filter((x) => x.type === 'unsorted' && (x.cat || 'カテゴリなし') === cat);
const typeOptions = (now, unsorted = true) => {
  const opt = (k) => `<option value="${k}" ${k === now ? 'selected' : ''}>${k === 'check' ? '点検（どちらか不明）' : TYPES[k]}</option>`;
  return Object.keys(GROUPS).filter((k) => unsorted || k !== 'unsorted').map((k) => (k === 'inspect' ? `<optgroup label="${GROUPS[k]}">${INSPECTS.filter((x) => x !== 'check' || now === x).map(opt).join('')}</optgroup>` : opt(k))).join('');
};
const regroupPlan = (f) => regroup(f.book, S.allServices(), S.vehicles(), f.pick, f.cuts);
const changing = (p) => p.groups.reduce((t, g) => t + g.n, 0) + p.rows.filter((r) => r.use).length + p.splits.filter((r) => r.on && r.ok).length + p.bodies.filter((r) => r.sub && !p.rows.some((x) => x.id === r.id && x.use)).length;
// 家計簿の分類の更新で、分ける金額に合わせて変わる部分
const regroupRest = (p) => {
  const cat = (from, to) => `${esc(from)}<span class="sub">→ ${esc(to)}</span>`,
    why = { app: 'このアプリでの種類に合わせます', item: '品目から判断しました', maybe: '品目に保険や税金の言葉があります。ほかの費用を含まなければ選んでください' };
  return `${p.made.length ? `<h3>新しく作るカテゴリ</h3><p>${p.made.map(esc).join('、')}</p>` : ''}
      ${p.gone.length ? `<h3>なくすカテゴリ</h3><p>${p.gone.map(esc).join('、')}<br><span class="sub">中の記録は、下のとおり移ります。</span></p>` : ''}
      ${p.groups.length ? `<h3>カテゴリごと移すもの</h3>${p.groups.map((g) => `<p class="cat"><span>${cat(g.from, g.to)}</span><span class="num">${g.n ? `${g.n}件・${n0(g.yen)}円` : '記録なし'}</span></p>`).join('')}` : ''}
      ${p.rows.length ? `<h3>1件ずつ移すもの</h3>${p.rows.map((r) => `<div class="crow"><label><input type="checkbox" data-re="${esc(r.id)}" ${r.use ? 'checked' : ''}><span class="mid"><b class="num">${slash(r.date)}</b> ${esc(r.title || '品目なし')}<span class="sub">${esc(r.from)} → ${esc(r.to)}</span><span class="sub">${why[r.by]}</span></span><b class="num">${n0(r.yen)}円</b></label></div>`).join('')}` : ''}
      ${p.stay.length ? `<h3>変えないもの</h3>${p.stay.map((s) => `<p class="cat"><span>${esc(s.name)}<span class="sub">${s.why === 'law' ? (s.n ? `このカテゴリに直接付いた記録が${s.n}件あるため、残します。その記録を上で分けるか、家計簿でほかのカテゴリに移すと、なくせます` : '税金・保険・本体代のどれか決められないカテゴリが中にあるため、残します') : '中に小カテゴリがあるため、移していません'}</span></span></p>`).join('')}` : ''}`;
};
const WRONG = '分けた金額の合計が、元の金額と合っていないものがあります。合わせるまで書き出せません。<br>';
const leftText = (r) => (r.ok ? '<span class="sub">合計が元の金額と合いました</span>' : r.left > 0 ? `<span class="warn-t">あと${n0(r.left)}円</span> <button class="link" data-cutrest="${esc(r.id)}">残りを基本料にする</button>` : r.left < 0 ? `<span class="warn-t">${n0(-r.left)}円多くなっています</span>` : '<span class="warn-t">金額を確かめてください</span>');
const bookPlan = (f) => plan(f.book, S.vehicles(), S.allServices(), S.booked(), f.pick, f.cut);
// 確認画面の見出し。重なりそうなものを先に、未分類は家計簿のカテゴリごとに分けて最後に出す
function sections(p) {
  const m = new Map(),
    add = (key, name, note, r) => m.set(key, { key, name, note, rows: [...(m.get(key)?.rows || []), r] });
  for (const r of p.rows) if (r.gone || r.twin) add('twin', '重なっているかもしれない支出', '必要なものだけ選んでください', r);
  for (const k of Object.keys(GROUPS)) for (const r of p.rows) if (groupOf(r.type) === k && !r.gone && !r.twin && k !== 'unsorted') add(k, GROUPS[k], '', r);
  const rest = p.rows.filter((r) => r.type === 'unsorted' && !r.gone && !r.twin);
  for (const r of rest) add(`u:${r.cat}`, `未分類: ${r.cat || 'カテゴリなし'}`, '', r);
  return [...m.values()];
}
// 同じ日にまとめて行った整備の欄。保存すると、それぞれ別の記録になる
function extras(f) {
  const mates = f.id && f.visit ? S.allServices().filter((x) => x.visit === f.visit && x.id !== f.id) : [],
    row = (x, i) => `<div class="extra"><div><select data-item="${i}:type" aria-label="整備の種類"><option value="">種類を選ぶ</option>${EXTRAS.map((k) => `<option value="${k}" ${k === x.type ? 'selected' : ''}>${TYPES[k]}</option>`).join('')}</select><label><input data-item="${i}:yen" inputmode="decimal" autocomplete="off" value="${esc(x.yen)}" placeholder="金額" aria-label="金額"><span>円</span></label><button data-idel="${i}" aria-label="この整備を外す">×</button></div><input data-item="${i}:title" value="${esc(x.title)}" placeholder="内容（任意）" maxlength="200" aria-label="内容">${x.type === 'oil' ? `<select data-item="${i}:filter" aria-label="オイルフィルター">${[['', 'フィルターは未記入'], ['true', 'フィルターも交換した'], ['false', 'フィルターは交換していない']].map(([k, l]) => `<option value="${k}" ${String(x.filter ?? '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}</div>`;
  return `<h3>一緒にした整備</h3>${mates.length ? `<p class="sub gap">まとめて入れた記録: ${mates.map((x) => `${TYPES[x.type]}${x.yen === null ? '' : ` ${n0(x.yen)}円`}`).join('、')}。内容や金額は、履歴でその記録を押して直せます。日付・乗り物・走行距離・お店は、ここで変えると一緒に変わります。</p>` : ''}${(f.items || []).map(row).join('')}<button class="btn" data-iadd style="width:100%;margin:4px 0 8px">整備を追加</button>${f.items?.length ? '<p class="sub gap">日付・走行距離・お店は同じ内容で、整備ごとに別の記録になります。上の金額には含めないでください。</p>' : ''}`;
}
const sheets = {
  fill(f) {
    const p = before(S.fills(f.vehicleId), f),
      num = (k, l, u, ph = '') => `<label class="f"><span>${l}</span><input id="f-${k}" data-f="${k}" inputmode="decimal" autocomplete="off" value="${esc(f[k])}" placeholder="${ph}"><span>${u}</span></label>`,
      txt = (k, l, extra = '') => `<label class="f"><span>${l}</span><input class="txt" id="f-${k}" data-f="${k}" value="${esc(f[k])}" placeholder="任意" maxlength="${k === 'memo' ? 2000 : 200}" ${extra}></label>`,
      chk = (k, l) => `<label class="chk"><input type="checkbox" id="f-${k}" data-f="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`,
      places = [...new Set(S.vehicles().flatMap((v) => S.fills(v.id).map((x) => x.place)))].filter(Boolean);
    return shell(
      f.id ? '給油を直す' : '給油を入力',
      `${recSeg(f)}${carSelect(f)}${segs('', '距離の入れ方', 'mode', f.mode, [['odo', '総走行距離'], ['trip', '前回からの距離']])}
      ${num('km', f.mode === 'odo' ? '総走行距離' : '前回から', 'km', f.mode === 'odo' && p ? `前回 ${n0(p.odo)}` : '')}${num('litres', '給油量', 'L')}${num('yen', '金額', '円')}
      <div class="pre" id="pre" aria-live="polite">${preview()}</div>
      ${chk('full', '満タンにした')}${chk('missed', '前回との間に、記録していない給油がある')}
      <label class="f"><span>日付</span><input type="date" id="f-date" data-f="date" value="${esc(f.date)}" max="${today()}"></label>
      ${txt('place', 'お店', 'list="places"')}<datalist id="places">${places.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>${txt('memo', 'メモ')}
      ${f.id ? '<button class="btn danger" data-del style="width:100%;margin-top:14px">この記録を削除</button>' : ''}`,
    );
  },
  service(f) {
    const num = (k, l, u, ph = '') => `<label class="f"><span>${l}</span><input id="f-${k}" data-f="${k}" inputmode="decimal" autocomplete="off" value="${esc(f[k])}" placeholder="${ph}" class="${k === 'yen' && f.auto ? 'auto' : ''}"><span>${u}</span></label>`,
      txt = (k, l, ph = '任意', list = []) => `<label class="f"><span>${l}</span><input class="txt" id="f-${k}" data-f="${k}" value="${esc(f[k])}" placeholder="${ph}" maxlength="${k === 'memo' ? 2000 : 200}" ${list.length ? `list="l-${k}"` : ''}></label>${list.length ? `<datalist id="l-${k}">${list.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>` : ''}`,
      uniq = (a) => [...new Set(a)].filter(Boolean),
      mine = S.allServices(),
      keys = costKeys(f.type, f.by),
      costs = (ks) => ks.map((k) => num(k, costName(k, f.type), '円', '任意')).join(''),
      last = Math.max(0, ...[...S.fills(f.vehicleId), ...S.services(f.vehicleId)].filter((x) => x.id !== f.id).map((x) => x.odo || 0)),
      chips = `<div class="chips" role="group" aria-label="種類">${Object.entries(GROUPS).filter(([k]) => (f.id ? k !== 'unsorted' || f.src : k !== 'unsorted' && sideOf(k) === f.side)).map(([k, l]) => `<button class="chip" data-type="${k}" aria-pressed="${k === groupOf(f.type)}">${badge(k)}${l}</button>`).join('')}</div>`,
      quick = ['park', 'toll', 'cartax', 'body', 'license'].includes(f.type), // 日付と金額だけで済むように、金額を先に置く
      kinds = INSPECTS.includes(f.type) ? `${segs('', '点検・車検の種類', 'insp', f.type, INSPECTS.filter((k) => k !== 'check').map((k) => [k, TYPES[k]]))}${f.type === 'check' ? '<p class="warn-t gap">12か月点検か24か月点検かが決まっていません。分かれば選んでください。</p>' : ''}` : '';
    return shell(
      `${SIDES[f.id ? sideOf(f.type) : f.side]}を${f.id ? '直す' : '入力'}`,
      `${recSeg(f)}${carSelect(f)}${chips}${
        f.type
          ? `${kinds}${canSelf(f.type) ? segs('', '作業した人', 'by', f.by, [['shop', 'お店に依頼'], ['self', '自分で作業']]) : ''}${f.type === 'oil' ? `<div class="pair"><span>オイルフィルター</span>${segs('', 'オイルフィルター', 'filter', typeof f.filter === 'boolean' ? String(f.filter) : '', [['true', '交換した'], ['false', '交換していない']])}</div>` : ''}${f.type === 'cartax' ? `<label class="f"><span>どの税金か</span><select id="f-levy" data-f="levy">${Object.entries(LEVIES).filter(([k]) => k !== 'car' || !isBike(f.vehicleId)).map(([k, l]) => `<option value="${k}" ${k === levyOf(f) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${['weight', 'stamp'].includes(levyOf(f)) ? '<p class="sub gap">車検の画面で入れた分は、自動で「税金」に数えます。ここには入れないでください。</p>' : levyOf(f) === 'env' ? '<p class="sub gap">環境性能割は2026年3月31日で廃止されました。それより前に取得したときの分に使います。</p>' : ''}` : ''}
      <label class="f"><span>日付</span><input type="date" id="f-date" data-f="date" value="${esc(f.date)}" max="${today()}"></label>
      ${['inspect', 'insure'].includes(f.type) ? `<label class="f"><span>${f.type === 'insure' ? '満期日' : '次の満了日'}</span><input type="date" id="f-until" data-f="until" value="${esc(f.until)}"></label>${f.type === 'inspect' && S.paper(f.vehicleId)?.until ? `<p class="sub">登録済みの車検証の満了日は${slash(S.paper(f.vehicleId).until)}です。</p>` : ''}` : ''}
      ${f.src ? `<p class="sub" style="padding:8px 0">家計簿のカテゴリ: ${esc(f.cat || 'なし')}</p>` : ''}
      ${quick ? num('yen', '金額', '円') : ''}${txt('title', { toll: '区間', goods: '品名', parts: '品名', repair: '修理した所' }[f.type] || '内容', `任意（${HINT[f.type]}）`, uniq(mine.filter((x) => groupOf(x.type) === groupOf(f.type)).map((x) => x.title)))}
      ${noOdo(f.type) ? '' : num('km', '総走行距離', 'km', `任意${last ? `（直近 ${n0(last)}）` : ''}`)}${sideOf(f.type) === 'fix' ? `<p class="sub" id="guess" aria-live="polite">${guessNote(f)}</p>` : ''}
      ${
        INSPECTS.includes(f.type) && keys.length
          ? `<h3>費用</h3>${costs(['labor'])}${f.type === 'inspect' ? `${costs(LEGAL)}<p class="sub gap">自賠責保険料は「保険」、重量税と印紙代は「税金」に数えます。</p>` : ''}${f.parts === '' ? '' : `${costs(['parts'])}<p class="sub gap">前に入れた部品代です。何の整備か分かれば、ここを空にして、下の「一緒にした整備」に入れてください。</p>`}`
          : costs(keys)
      }${quick ? '' : num('yen', keys.length ? '合計' : f.type === 'insure' ? '保険料' : '金額', '円')}
      ${sideOf(f.type) === 'fix' ? `<p class="sub">${keys.length ? '内訳が分からないときは、合計だけで構いません。' : ''}金額を入れると、費用の履歴にも出ます。</p>${extras(f)}` : ''}
      <div class="pre" id="pre" aria-live="polite">${previewService()}</div>
      ${txt('place', { goods: '購入先', insure: '保険会社', park: '駐車場', toll: '支払先', cartax: '支払先', body: '購入先', license: '支払先' }[f.type] || 'お店', '任意', uniq((noOdo(f.type) ? mine.filter((x) => x.type === f.type) : [...mine.filter((x) => !noOdo(x.type)), ...S.vehicles().flatMap((v) => S.fills(v.id))]).map((x) => x.place)))}${txt('memo', 'メモ')}`
          : `<div class="pre" id="pre" aria-live="polite">${previewService()}</div>`
      }
      ${f.id ? '<button class="btn danger" data-del style="width:100%;margin-top:14px">この記録を削除</button>' : ''}`,
    );
  },
  paper(f) {
    const v = S.vehicles().find((x) => x.id === f.vehicleId),
      now = new Date().getFullYear(),
      opts = (list, val) => list.map(([k, l]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${l}</option>`).join(''),
      one = (x) => {
        const id = `id="f-${x.key}" data-f="${x.key}" autocomplete="off" spellcheck="false" maxlength="${maxOf(x)}"`,
          val = esc(f[x.key] || '');
        if (x.as === 'long') return `<textarea ${id} rows="6" aria-label="${x.label}" placeholder="自動車重量税額、走行距離計表示値、騒音や排出ガスの規制など、書かれているとおりに入れます">${val}</textarea>`;
        if (x.as === 'date') return `<label class="f"><span>${x.label}</span><input type="date" ${id} value="${val}" ${x.key === 'until' ? '' : `max="${today()}"`}><span id="era-${x.key}">${val && era(val)}</span></label>`;
        if (x.as === 'month') return `<div class="f"><span>${x.label}</span><span class="ym"><select id="f-firstY" data-f="firstY" aria-label="${x.label}の年"><option value="">年</option>${opts(Array.from({ length: now - 1949 }, (_, i) => String(now - i)).map((y) => [y, `${y}（${eraOfYear(y)}）`]), f.firstY)}</select><select id="f-firstM" data-f="firstM" aria-label="${x.label}の月"><option value="">月</option>${opts(Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), `${i + 1}月`]), f.firstM)}</select></span></div>`;
        const u = unitOf(x, f);
        return `<label class="f"><span>${x.label}</span><input class="${u ? '' : 'txt'}" ${id} value="${val}" ${x.as === 'num' ? 'inputmode="decimal"' : x.as === 'code' ? 'autocapitalize="characters"' : ''}>${u ? `<span id="u-${x.key}">${u}</span>` : ''}</label>`;
      };
    return shell(
      `${esc(v.name)}の書類`,
      `${v.type === 'car' && f.doc === 'shaken' ? '' : segs('', '書類の種類', 'doc', f.doc, Object.entries(DOCS).map(([k, d]) => [k, d.name]))}<p class="sub">${f.doc ? DOCS[f.doc].note : '手元にある書類を選んでください。250ccを超えるバイクは車検証、125ccを超え250cc以下は届出済証、125cc以下は標識交付証明書です。'}${f.doc ? '分かる項目だけで登録できます。「***」や「-」の欄は、空欄のままで構いません。' : ''}</p>
      ${f.doc ? `${Object.entries(PARTS).map(([k, l]) => `<h3>${l}</h3>${fieldsOf(f.doc).filter((x) => x.part === k).map(one).join('')}`).join('')}<div class="pre" id="pre" aria-live="polite">${previewPaper()}</div>` : '<p id="pre"></p>'}
      ${f.id ? '<button class="btn danger" data-pdel style="width:100%;margin-top:14px">この情報を削除</button>' : ''}`,
    );
  },
  vehicle(f) {
    return shell(
      f.id ? '乗り物の変更' : '乗り物を追加',
      `${segs('', '種類', 'type', f.type, Object.entries(TYPE))}<label class="f"><span>名前</span><input class="txt" id="f-name" data-f="name" value="${esc(f.name)}" maxlength="40" placeholder="車種や愛称など"></label><p class="err" id="pre" aria-live="polite" style="min-height:1.6em"></p>
      ${f.id && S.vehicles().length > 1 ? '<button class="btn danger" data-vdel style="width:100%">この乗り物を削除</button>' : ''}`,
    );
  },
  cars: () =>
    `<div class="sh"><button data-close>閉じる</button><h2>乗り物を選ぶ</h2><span></span></div><div class="body">${S.vehicles().map((v) => `<div class="car"><button class="row" data-vehicle="${esc(v.id)}" ${v.id === S.vehicle().id ? 'aria-current="true"' : ''}><svg class="i tick-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg><span class="mid"><span class="t">${esc(v.name)}</span><span class="s">${TYPE[v.type]}・${counts(v.id)}</span></span></button><button class="link" data-vedit="${esc(v.id)}" aria-label="${esc(v.name)}を変更">変更</button></div>`).join('')}<button class="btn" data-vnew style="width:100%;margin-top:12px">乗り物を追加</button></div>`,
  // 未分類の記録に、家計簿のカテゴリごとにまとめて種類を付ける。すべての乗り物が対象
  retype(f) {
    const rows = S.vehicles().map((v) => [v.name, sameCat(f.cat).filter((x) => x.vehicleId === v.id).length]).filter(([, n]) => n);
    return shell(
      '種類を付ける',
      `<p class="gap">未分類の「${esc(f.cat)}」を、まとめて次の種類に変えます。<br><span class="sub num">${rows.map(([v, n]) => `${esc(v)} ${n}件`).join('、')}</span></p><div class="picks" style="margin-left:0;grid-template-columns:1fr"><select id="f-to" data-f="to" aria-label="種類"><option value="">種類を選ぶ</option>${typeOptions(f.to, false)}</select></div><p class="sub" style="margin-top:10px">「免許・講習」にすると、車にもバイクにも限らない「共通」の記録になり、どちらの履歴にも出ます。乗り物は、後から1件ずつ選べます。</p><p class="err" id="pre" aria-live="polite" style="min-height:1.6em"></p>`,
      '変える',
    );
  },
  book(f) {
    const p = bookPlan(f),
      n = p.ready.length,
      pickers = (r) => `<div class="picks"><select data-kind="${esc(r.id)}" aria-label="種類">${typeOptions(r.type)}</select>${carPick(`data-ride="${esc(r.id)}"`, r.vehicleId, canShare(r.type) ? '共通' : '乗り物を選ぶ')}</div>`,
      one = (r) => {
        const what = r.title || r.place || r.cat || '品目なし',
          why = r.inside ? `${md(r.twin.date)}の車検の内訳に、同じ金額の税金が入っています` : r.twin ? `${r.near ? `${md(r.twin.date)}に、同じ種類・同じ金額` : '同じ日・同じ金額'}の記録（${TYPES[r.twin.type]}${r.twin.title ? ` ${r.twin.title}` : ''}）があります` : r.gone ? '前に取り込んで、消した記録です' : '';
        return `<div class="crow"><label><input type="checkbox" data-use="${esc(r.id)}" ${r.use ? 'checked' : ''}><span class="mid"><b class="num">${slash(r.date)}</b> ${esc(what)}<span class="sub">${esc([r.title && r.place, r.cat, r.guess ? '種類は推定' : '', r.visit && !INSPECTS.includes(r.type) && '点検・車検と一緒'].filter(Boolean).join('・'))}</span></span><b class="num">${n0(r.yen)}円</b></label>
        ${r.type === 'check' && r.use ? '<p class="warn-t">12か月点検か24か月点検か分かりません。選ばなければ「点検」として取り込みます。</p>' : ''}${why ? `<p class="warn-t">${esc(why)}</p>` : ''}${r.items.length > 1 ? `<p class="sub">同じ日・同じ店の${r.items.length}件をまとめています。${r.items.map((t) => `${esc(t.item || t.names.at(-1) || '品目なし')} ${n0(t.yen)}円`).join('、')} <button class="link" data-cut="${esc(r.id)}">分ける</button></p>` : r.cut ? `<p class="sub">分けた支出です。 <button class="link" data-cut="${esc(r.cut)}">まとめ直す</button></p>` : ''}
        ${r.use ? pickers(r) : ''}</div>`;
      };
    return `<div class="sh"><button data-close>やめる</button><h2>取り込みの確認</h2><button data-ok ${n ? '' : 'disabled'}>取り込む</button></div><div class="body">
      <div class="pre"><b class="num">${n}件</b>を取り込みます。${p.noCar.length ? `<br><span class="warn-t">乗り物が決まっていない${p.noCar.length}件は、選ぶまで取り込みません。</span>` : ''}${p.have ? `<br><span class="sub">取り込み済みの支出${p.have}件は、除いています。</span>` : ''}${f.book.fuel ? `<br><span class="sub">ガソリン${f.book.fuel}件は、給油の記録と重なるため除いています。</span>` : ''}${f.book.bad ? `<br><span class="sub">返金など、金額や日付を扱えない支出が${f.book.bad}件あります。</span>` : ''}</div>
      ${p.noCar.length ? `<div class="bulk"><span>決まっていない${p.noCar.length}件を、まとめて</span>${carPick('data-bulk=""', '', '乗り物を選ぶ')}</div>` : ''}
      ${sections(p).map(({ key, name, note, rows }) => {
        const on = rows.filter((r) => r.use),
          left = on.filter((r) => r.noCar);
        return `<details data-sec="${esc(key)}" ${f.open.has(key) ? 'open' : ''}><summary>${key === 'twin' ? '' : badge(key.startsWith('u:') ? 'unsorted' : key)}<span class="mid">${esc(name)}${note ? `<span class="sub">${note}</span>` : ''}</span><span class="num">${on.length === rows.length ? '' : `${on.length} / `}${rows.length}件</span></summary>${
          f.open.has(key) ? `<div class="btns"><button class="btn" data-all="${esc(key)}">${on.length === rows.length ? 'すべて外す' : 'すべて選ぶ'}</button></div>${left.length && S.vehicles().length > 1 ? `<div class="bulk"><span>乗り物が未定の${left.length}件を</span>${carPick(`data-bulk="${esc(key)}"`, '', '乗り物を選ぶ')}</div>` : ''}${rows.map(one).join('')}` : ''
        }</details>`;
      }).join('')}</div>`;
  },
  // 家計簿の分類の更新。変わるカテゴリと支出を見せて、更新用のファイルを作る
  regroup(f) {
    const p = regroupPlan(f),
      n = changing(p);
    return `<div class="sh"><button data-close>やめる</button><h2>家計簿の分類の更新</h2><button data-ok ${p.records.length && !p.wrong ? '' : 'disabled'}>書き出す</button></div><div class="body">
      <div class="pre"><b class="num" id="re-n">${n}件</b>の支出の分類が変わります。<br><span class="warn-t" id="re-w">${p.wrong ? WRONG : ''}</span><span class="sub">合計金額・日付・お店・メモと、「車・バイク」以外の記録は変わりません。</span></div>
      ${p.splits.length ? `<h3>まとまった車検・点検の費用を分ける</h3><p class="sub gap">分けるものを選び、明細を見て金額を入れてください。車検の費用でなければ、選ばないでください。このアプリの車検の記録に内訳があれば、先に入っています。</p>${p.splits.map((r) => `<div class="crow"><label><input type="checkbox" data-cuton="${esc(r.id)}" ${r.on ? 'checked' : ''} ${r.no ? 'disabled' : ''}><span class="mid"><b class="num">${slash(r.date)}</b> ${esc(r.title || '品目なし')}<span class="sub">${esc(r.from)}</span></span><b class="num">${n0(r.yen)}円</b></label>${r.no ? '<p class="warn-t">未払い・立替払いなど、ほかの記録と結び付いているため、ここでは分けられません。</p>' : ''}${r.on ? `<div class="cuts">${Object.entries(SPLITS).map(([k, o]) => `<label class="f"><span>${o.name}<small>${MID[o.mid]}</small></span><input data-cutv="${esc(r.id)}" data-k="${k}" inputmode="numeric" autocomplete="off" value="${esc(r.vals[k] ?? '')}" placeholder="なし"><span>円</span></label>`).join('')}<p data-left="${esc(r.id)}" aria-live="polite">${leftText(r)}</p></div>` : ''}</div>`).join('')}` : ''}
      ${p.bodies.length ? `<h3>本体代の中の分類を選ぶ</h3>${p.bodies.map((r) => `<div class="crow"><div class="buy"><span class="mid"><b class="num">${slash(r.date)}</b> ${esc(r.title || '品目なし')}</span><b class="num">${n0(r.yen)}円</b></div><div class="picks" style="margin-left:0;grid-template-columns:1fr"><select data-bodysub="${esc(r.id)}" aria-label="本体代の中の分類"><option value="">決めない（本体代のまま）</option>${r.to.map(([id, l]) => `<option value="${esc(id)}" ${id === r.sub ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>`).join('')}` : ''}
      <div id="re-rest">${regroupRest(p)}</div>
      <h3>このあとの手順</h3><ol class="steps"><li>選んだ家計簿のファイルは、更新前の控えとして残しておいてください。</li><li>右上の「書き出す」で、更新用のファイルを作ります。</li><li>家計簿アプリの「保存と受け渡し」→「ファイルを読み込む」で、そのファイルを選びます。「iPhoneで作られたファイル」と出ますが、そのまま読み込んでください。</li><li>読み込んだあと、家計簿アプリで保存し、もう一方の端末にも渡してください。</li></ol><p class="sub">ファイルを作るまでに家計簿のカテゴリや車の支出を直していたら、家計簿からもう一度書き出して、選び直してください。</p></div>`;
  },
  confirm: (f) => shell(esc(f.title), `<p style="padding:10px 0">${esc(f.text)}</p>`, esc(f.yes || '')),
};
const drawSheet = () => {
  const top = sheetEl.querySelector('.body')?.scrollTop || 0;
  sheetEl.className = ['fill', 'service', 'book', 'paper', 'regroup'].includes(form.kind) ? `k-${form.kind === 'regroup' ? 'book' : form.kind}` : 'small';
  sheetEl.innerHTML = sheets[form.kind](form);
  sheetEl.querySelector('.body').scrollTop = top;
};
function open(f) {
  form = f;
  drawSheet();
  if (!sheetEl.open) sheetEl.showModal();
  if (!touch && !['cars', 'service', 'book', 'regroup'].includes(f.kind)) $(f.kind === 'vehicle' ? '#f-name' : '#f-km')?.focus();
}
// 車検証は項目が多いので、保存せずに閉じても、続きから入れ直せるようにする
function leave() {
  const f = form;
  if (f?.kind === 'paper' && f.doc && JSON.stringify(parsePaper(f, today()).data) !== f.was) toast('保存せずに閉じました', '入力に戻る', () => open(f));
}
function close() {
  form = null;
  if (sheetEl.open) sheetEl.close();
}
const fail = (msg) => {
  $('#pre').innerHTML = `<span class="err">${esc(msg)}</span>`;
  $('#pre').scrollIntoView({ block: 'nearest' });
};
let fresh = false; // 新しい版が届いていて、まだ切り替えていない
const renew = () => {
  if (fresh && !form && !busy) location.reload();
};
let busy = false; // 保存ボタンを続けて押しても、二重に入れない
async function submit() {
  if (busy || form.kind === 'cars' || (form.kind === 'confirm' && !form.fn)) return;
  busy = true;
  try {
    const f = form;
    if (f.kind === 'fill') {
      const { data, err, ok } = parsed();
      if (!ok) return fail(err || '走行距離、給油量、金額を入れてください');
      const undo = await S.put([{ id: f.id || crypto.randomUUID(), kind: 'fill', data }]);
      await S.pickVehicle(data.vehicleId);
      close();
      draw();
      toastUndo('保存しました', undo);
    } else if (f.kind === 'service') {
      const { data, err } = parsedService();
      if (err) return fail(err);
      // 今の履歴のページに出ない記録なら、出るページに切り替える。絞り込みで隠れるときは、絞り込みを外す
      if (hist !== 'fill' && !pageList(hist, [data], []).length) hist = hist === 'fix' ? 'cost' : 'fix';
      if (only !== groupOf(data.type)) only = '';
      if (!data.date.startsWith(year)) year = '';
      const more = extraRecords(f, data);
      if (more.err) return fail(more.err);
      if (more.list.length) {
        data.visit ||= crypto.randomUUID();
        only = '';
      }
      // まとめて入れた記録の日付・乗り物・走行距離・お店を変えたら、同じ値だったほかの記録もそろえる
      const old = f.id && f.visit ? S.allServices().find((x) => x.id === f.id) : null,
        moved = old ? ['date', 'vehicleId', 'odo', 'place'].filter((k) => old[k] !== data[k] && data[k] !== null && (k !== 'vehicleId' || data[k])) : [],
        mates = S.allServices().filter((x) => old && x.visit === f.visit && x.id !== f.id).flatMap(({ id, ...x }) => {
          const ks = moved.filter((k) => x[k] === old[k] && !(k === 'odo' && noOdo(x.type)));
          return ks.length ? [{ id, kind: 'service', data: { ...x, ...Object.fromEntries(ks.map((k) => [k, data[k]])) } }] : [];
        });
      const undo = await S.put([{ id: f.id || crypto.randomUUID(), kind: 'service', data }, ...more.list.map((d) => ({ id: crypto.randomUUID(), kind: 'service', data: { ...d, visit: data.visit } })), ...mates]);
      if (data.vehicleId) await S.pickVehicle(data.vehicleId);
      close();
      draw();
      toastUndo(more.list.length ? `${more.list.length + 1}件を保存しました` : mates.length ? `保存しました。まとめて入れた${mates.length}件もそろえました` : '保存しました', undo);
    } else if (f.kind === 'regroup') {
      const { records, wrong } = regroupPlan(f);
      if (!records.length || wrong) return;
      if (!(await giveFile(new File([packRegroup(f.book, records)], `家計簿の更新用-${today()}-${clock()}.json`, { type: 'application/json' }), phone))) return;
      close();
      toast('更新用のファイルを書き出しました。家計簿アプリで読み込んでください');
    } else if (f.kind === 'retype') {
      if (!f.to) return fail('種類を選んでください');
      const items = sameCat(f.cat).map(({ id, ...data }) => ({ id, kind: 'service', data: { ...data, type: f.to, ...(canShare(f.to) && { vehicleId: '' }), ...(f.to === 'cartax' && { levy: levyFor(data) }) } }));
      if (!items.length) return close();
      const undo = await S.put(items);
      only = S.services(S.vehicle().id).some((x) => x.type === 'unsorted') ? 'unsorted' : groupOf(f.to);
      close();
      draw();
      toastUndo(`${items.length}件を「${TYPES[f.to]}」に変えました`, undo);
    } else if (f.kind === 'book') {
      const { ready } = bookPlan(f);
      if (!ready.length) return;
      const undo = await S.put(ready.map((r) => ({ id: r.id, kind: 'service', data: toData(r) }))),
        n = (id) => ready.filter((r) => r.vehicleId === id).length;
      const first = ready.find((r) => r.vehicleId);
      if (first && !n(S.vehicle().id)) await S.pickVehicle(first.vehicleId);
      close();
      hist = 'cost'; // 取り込んだ支出がすべて出るページ
      only = '';
      location.hash = 'history';
      draw();
      toastUndo(`${ready.length}件を取り込みました（${[...S.vehicles(), { id: '', name: '共通' }].filter((v) => n(v.id)).map((v) => `${v.name} ${n(v.id)}件`).join('、')}）`, undo);
    } else if (f.kind === 'paper') {
      if (!f.doc) return fail('書類の種類を選んでください');
      const { data, err } = parsePaper(f, today());
      if (err) return fail(err);
      // 1台に1つなので、どの端末でも同じIDにして、統合したときに二重にならないようにする
      const undo = await S.put([{ id: f.id || `paper-${f.vehicleId}`, kind: 'paper', data }]);
      close();
      draw();
      toastUndo('保存しました', undo);
    } else if (f.kind === 'vehicle') {
      const name = f.name.trim();
      if (!name) return fail('名前を入れてください');
      if (S.vehicles().some((v) => v.id !== f.id && v.name === name)) return fail('同じ名前の乗り物があります');
      const id = f.id || crypto.randomUUID();
      await S.put([{ id, kind: 'vehicle', data: { name, type: f.type, order: f.order ?? Math.max(0, ...S.vehicles().map((v) => v.order)) + 1 } }]);
      if (!f.id) await S.pickVehicle(id);
      close();
      draw();
      toast('保存しました');
    } else {
      close();
      await f.fn();
    }
  } finally {
    busy = false;
  }
}

// ---------- 書き出しと読み込み ----------
const clock = () => new Date().toTimeString().slice(0, 5).replace(':', '');
// ファイルを渡す。共有の画面を閉じただけなら false
async function giveFile(file, share) {
  if (share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name === 'AbortError') return false;
      throw new Error('共有の画面を開けませんでした');
    }
    return 'shared';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'saved';
}
async function send(share) {
  // 共有の画面はボタンを押した直後しか開けないので、ここで待ち時間を作らない
  const pack = S.makePack(),
    file = new File([pack.text], `カーライフ記録-${phone ? 'スマホ' : 'PC'}-${today()}-${clock()}.json`, { type: 'application/json' });
  const how = await giveFile(file, share);
  if (!how) return;
  // PCから送っただけでは、PCに控えのファイルは残らない
  if (how === 'shared' && !phone) return toast('送りました。もう一方の端末で読み込んでください');
  await S.markSaved(pack);
  draw();
  toast('書き出しました');
}
// 記録が消えた状態のファイルを、控えと取り違えないようにする
const guard = (fn) =>
  total0()
    ? fn()
    : open({
        kind: 'confirm',
        title: '記録が0件です',
        text: '前に付けた記録が見えないときは、書き出さずに、画面を読み込み直してください。それでも見えないときは、記録が入っているファイルを「ファイルを読み込む」で選んでください。このまま書き出しますか？',
        yes: '書き出す',
        fn,
      });
// 読み込んでも何も変わらないときは、理由が分かるように件数を出す
function nothingNew(p) {
  const from = `${when(p.createdAt)}に書き出したファイル`,
    n = p.fills + p.services + p.papers;
  if (p.gone.length)
    return open({
      kind: 'confirm',
      title: '消した記録を戻しますか？',
      text: `${from}には、この端末で消したことになっている記録や乗り物が${p.gone.length}件あります。「戻す」を押すと、このファイルの内容で戻します。ほかの記録は変わりません。`,
      yes: '戻す',
      fn: async () => {
        await S.put(p.gone);
        draw();
        toast(`${p.gone.length}件を戻しました`);
      },
    });
  open({
    kind: 'confirm',
    title: n ? '新しい内容はありません' : '記録のないファイルです',
    text: n ? `${from}の給油記録${p.fills}件${p.services ? `と整備・費用の記録${p.services}件` : ''}${p.papers ? `と車検証などの情報${p.papers}件` : ''}は、すべてこの端末に反映済みです。この端末の記録は、給油${S.count()}件${S.serviceCount() ? `、整備・費用${S.serviceCount()}件` : ''}です。` : `${from}には、記録が入っていません。別の日時のファイルを選んでください。`,
  });
}
async function receive(file) {
  const p = S.readPack(await file.text());
  if (!p.rows.length) return nothingNew(p);
  const fills = p.rows.filter((r) => r.kind === 'fill').length,
    services = p.rows.filter((r) => r.kind === 'service').length,
    papers = p.rows.filter((r) => r.kind === 'paper').length,
    cars = p.rows.length - fills - services - papers,
    parts = [fills && `給油記録${fills}件`, services && `整備・費用の記録${services}件`, papers && `車検証などの情報${papers}件`, cars && `乗り物の設定${cars}件`].filter(Boolean);
  open({
    kind: 'confirm',
    title: '読み込みますか？',
    text: `${when(p.createdAt)}に書き出したファイルです。${parts.join('と、')}を取り込みます。${p.gone.length ? `このほかに、この端末で消した${p.gone.length}件は、消したままにします。` : ''}`,
    yes: '読み込む',
    fn: async () => {
      await S.applyPack(p.rows);
      draw();
      toast('読み込みました');
    },
  });
}

async function receiveRegroup(file) {
  const f = { kind: 'regroup', book: readRegroup(await file.text()), pick: {}, cuts: {} },
    p = regroupPlan(f);
  if (p.records.length || p.rows.length || p.splits.length || p.bodies.length || p.stay.length) return open(f);
  open({ kind: 'confirm', title: '変えるものはありません', text: p.cars ? `「車・バイク」の支出${p.cars}件の分類は、すでにこのアプリの分け方にそろっています。` : 'このファイルには、「車・バイク」の支出がありません。' });
}
async function receiveBook(file) {
  const book = readBook(await file.text()),
    f = { kind: 'book', book, pick: {}, cut: new Set(), open: new Set(['twin']) },
    p = bookPlan(f);
  if (p.rows.length) return open(f);
  open({
    kind: 'confirm',
    title: '取り込む支出はありません',
    text: p.have ? `「車・バイク」の支出${p.have}件は、すべて取り込み済みです。` : `このファイルには、取り込める「車・バイク」の支出がありません。${book.fuel ? `ガソリン${book.fuel}件は、給油の記録と重なるため除いています。` : ''}`,
  });
}

// ---------- 操作 ----------
const acts = {
  // 整備か費用の履歴を見ているときは、その入力から始める
  new: () => {
    if (route() !== 'history' || hist === 'fill' || only === 'fuel') return open(newFill());
    const type = only === 'unsorted' ? '' : only;
    open(newService(type ? sideOf(type) : hist, type, canShare(type) ? '' : undefined));
  },
  rec: (k) => {
    if (k === (form.side || 'fill')) return;
    const { vehicleId, date } = form;
    // 共通の記録から切り替えたときは、今見ている乗り物にする
    const car = vehicleId || S.vehicle().id;
    open({ ...(k === 'fill' ? newFill(car) : newService(k, '', car)), date });
    $(`[data-rec="${k}"]`).focus();
  },
  edit: (id) => {
    const v = S.vehicle().id,
      x = S.services(v).find((y) => y.id === id);
    open(x ? editService(x) : editFill(S.fills(v).find((y) => y.id === id)));
  },
  go: (v) => {
    const [page, kind] = v.split(':');
    location.hash = page;
    if (kind) hist = kind;
    only = '';
  },
  hist: (v) => {
    hist = v;
    only = '';
    draw();
    $(`[data-hist="${v}"]`).focus();
  },
  only: (v) => {
    only = v;
    draw();
    $(`[data-only="${v}"]`).focus();
  },
  retype: (cat) => open({ kind: 'retype', cat, to: suggest(cat) }),
  // 点検・車検の中の種類
  insp: (v) => {
    reshape(form, { type: v });
    drawSheet();
    $(`[data-insp="${v}"]`).focus();
  },
  // 選んであるものをもう一度押すと、未記入に戻る
  filter: (v) => {
    form.filter = String(form.filter) === v ? undefined : v === 'true';
    drawSheet();
    $(`[data-filter="${v}"]`).focus();
  },
  by: (v) => {
    reshape(form, { by: v });
    drawSheet();
    $(`[data-by="${v}"]`).focus();
  },
  cars: () => open({ kind: 'cars' }),
  vehicle: async (id) => {
    await S.pickVehicle(id);
    close();
    draw();
  },
  step: async (n) => {
    const v = S.vehicles(),
      i = v.findIndex((x) => x.id === S.vehicle().id);
    await S.pickVehicle(v[(i + Number(n) + v.length) % v.length].id);
    draw();
    $(`[data-step="${n}"]`)?.focus();
  },
  range: (v) => {
    range = v;
    draw();
  },
  metric: (v) => {
    metric = v;
    const y = scrollY;
    draw();
    scrollTo(0, y);
  },
  close: () => {
    leave();
    close();
  },
  ok: submit,
  paper: () => {
    location.hash = 'paper';
  },
  pedit: () => open(editPaper(S.vehicle())),
  doc: (v) => {
    form.doc = v;
    drawSheet();
    $(`[data-doc="${v}"]`).focus();
  },
  usedue: () => {
    form.until = expiry(S.services(form.vehicleId));
    drawSheet();
  },
  pdel: () => acts.del(),
  mode: (m) => {
    if (m !== form.mode && form.km !== '') {
      const p = before(S.fills(form.vehicleId), form)?.odo || 0,
        v = m === 'trip' ? +form.km - p : +form.km + p;
      form.km = v > 0 ? String(Math.round(v * 10) / 10) : '';
    }
    form.mode = m;
    drawSheet();
  },
  del: async () => {
    const { id } = form;
    close();
    const undo = await S.remove([id]);
    draw();
    toastUndo('削除しました', undo);
  },
  iadd: () => {
    (form.items ||= []).push({ type: '', title: '', yen: '' });
    drawSheet();
    $(`[data-item="${form.items.length - 1}:type"]`).focus();
  },
  idel: (i) => {
    form.items.splice(+i, 1);
    drawSheet();
    $('[data-iadd]').focus();
  },
  vnew: () => open({ kind: 'vehicle', id: null, name: '', type: 'car' }),
  vedit: (id) => open({ ...S.vehicles().find((v) => v.id === id), kind: 'vehicle' }),
  type: (t) => {
    if (form.kind === 'service') {
      // 新しい入力では、免許・講習を「共通」から始める。ほかの種類には乗り物が要る
      if (!canShare(t)) form.vehicleId ||= S.vehicle().id;
      else if (!form.id && form.type !== t) form.vehicleId = '';
      reshape(form, { type: groupOf(form.type) === t ? form.type : t });
    } else form.type = t;
    drawSheet();
    $(!touch && ['park', 'toll', 'cartax', 'body', 'license'].includes(t) ? '#f-yen' : `#sheet [data-type="${t}"]`).focus();
  },
  vdel: () => {
    const { id } = form,
      { name } = S.vehicles().find((v) => v.id === id),
      p = S.paper(id),
      ids = [...S.fills(id), ...S.ownServices(id), ...(p ? [p] : [])].map((x) => x.id);
    open({
      kind: 'confirm',
      title: '削除しますか？',
      text: `「${name}」と、その記録（${counts(id)}${p ? '・車検証などの情報' : ''}）を削除します。`,
      yes: '削除する',
      fn: async () => {
        const undo = await S.remove([id, ...ids]);
        draw();
        toastUndo('削除しました', undo);
      },
    });
  },
  // 家計簿の取り込みの確認画面。「分ける」「まとめ直す」と、見出しごとの選択
  cut: (id) => {
    if (!form.cut.delete(id)) form.cut.add(id);
    delete form.pick[id];
    drawSheet();
  },
  all: (key) => {
    const { rows } = sections(bookPlan(form)).find((x) => x.key === key),
      use = !rows.every((r) => r.use);
    rows.forEach((r) => choose(r.id, { use }));
    drawSheet();
    $(`[data-all="${CSS.escape(key)}"]`)?.focus();
  },
  cutrest: (id) => {
    const r = regroupPlan(form).splits.find((x) => x.id === id);
    form.cuts[id] = { on: true, vals: { ...r.vals, basic: Number(r.vals.basic || 0) + r.left } };
    drawSheet();
    $(`[data-cutv="${CSS.escape(id)}"][data-k="basic"]`).focus();
  },
  export: () => guard(() => send(phone)),
  share: () => guard(() => send(true)),
};
const choose = (id, o) => {
  form.pick[id] = { ...form.pick[id], ...o };
};
// 確認画面で、取り込むか・種類・乗り物を選び直す
function rechoose(el) {
  const { use, kind, ride, bulk } = el.dataset;
  if (use) choose(use, { use: el.checked });
  else if (kind) choose(kind, { type: el.value });
  else if (ride) choose(ride, { vehicleId: el.value });
  else if (el.value) {
    const p = bookPlan(form),
      rows = bulk ? sections(p).find((x) => x.key === bulk).rows : p.rows;
    rows.filter((r) => r.use && r.noCar).forEach((r) => choose(r.id, { vehicleId: el.value }));
  }
  drawSheet();
  const id = use || kind || ride;
  if (id) $(`#sheet [data-${use ? 'use' : kind ? 'kind' : 'ride'}="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const k = Object.keys(el.dataset).find((x) => Object.hasOwn(acts, x));
  if (k) run(() => acts[k](el.dataset[k]));
});
document.addEventListener('change', (e) => {
  if ('year' in e.target.dataset) {
    year = e.target.value;
    draw();
    return $('[data-year]').focus();
  }
  const fn = { file: receive, book: receiveBook, regroup: receiveRegroup }[e.target.id];
  if (!fn) return;
  const [file] = e.target.files;
  e.target.value = '';
  if (file) run(() => fn(file));
});
sheetEl.addEventListener('input', (e) => {
  const k = e.target.dataset.f;
  if (e.target.dataset.bodysub) {
    const id = e.target.dataset.bodysub;
    form.pick[id] = e.target.value;
    drawSheet();
    return $(`[data-bodysub="${CSS.escape(id)}"]`).focus({ preventScroll: true });
  }
  // 車検の費用を分ける欄。入力中の欄を描き直さないよう、合計の案内だけを変える
  const { cuton, cutv } = e.target.dataset;
  if (cuton) {
    form.cuts[cuton] = { ...form.cuts[cuton], on: e.target.checked };
    drawSheet();
    return $(`[data-cuton="${CSS.escape(cuton)}"]`).focus({ preventScroll: true });
  }
  if (cutv) {
    const old = regroupPlan(form).splits.find((x) => x.id === cutv);
    form.cuts[cutv] = { on: true, vals: { ...old.vals, [e.target.dataset.k]: digits(e.target.value) } };
    const p = regroupPlan(form);
    $(`[data-left="${CSS.escape(cutv)}"]`).innerHTML = leftText(p.splits.find((x) => x.id === cutv));
    $('#sheet [data-ok]').disabled = !p.records.length || p.wrong > 0;
    $('#re-w').innerHTML = p.wrong ? WRONG : '';
    $('#re-n').textContent = `${changing(p)}件`;
    $('#re-rest').innerHTML = regroupRest(p);
    return;
  }
  if (e.target.dataset.re) {
    form.pick[e.target.dataset.re] = e.target.checked;
    drawSheet();
    return $(`[data-re="${CSS.escape(e.target.dataset.re)}"]`).focus({ preventScroll: true });
  }
  if (form?.kind === 'book') rechoose(e.target);
  if (e.target.dataset.item) {
    const [i, key] = e.target.dataset.item.split(':'),
      v = e.target.value;
    form.items[i][key] = key === 'yen' ? digits(v) : key === 'filter' ? (v === '' ? undefined : v === 'true') : v;
    if (key === 'type') {
      drawSheet();
      return $(`[data-item="${i}:type"]`).focus();
    }
    $('#pre').innerHTML = previewService();
    return;
  }
  if (!k) return;
  const num = ['km', 'litres', 'yen', ...Object.keys(COSTS)].includes(k);
  if (k === 'levy') {
    form.levy = e.target.value;
    drawSheet();
    return $('#f-levy').focus();
  }
  if (k === 'vehicleId') {
    if (!form.id && form.kind === 'fill' && form.place === lastPlace(form.vehicleId)) form.place = lastPlace(e.target.value);
    form.vehicleId = e.target.value;
    drawSheet();
    $('#f-vehicleId').focus();
    // 新しい入力で選び直したら、保存せずに閉じても、ほかの画面もその乗り物にそろえる。
    // 記録を直しているときは、保存して移したときにそろえる
    if (!form.id && e.target.value) {
      const id = e.target.value;
      run(async () => {
        await S.pickVehicle(id);
        if (form) stale = true;
        else draw();
      });
    }
    return;
  }
  form[k] = e.target.type === 'checkbox' ? e.target.checked : num ? digits(e.target.value) : e.target.value;
  if (form.kind === 'service') {
    // 合計を自分で入れたら、内訳を変えてもその値を保つ。空にすると、内訳の合計に戻る
    if (k === 'yen') form.auto = form.yen === '';
    if (k in COSTS) total(form);
    if (k in COSTS) $('#f-yen').value = form.yen;
    $('#f-yen').classList.toggle('auto', form.auto);
    $('#pre').innerHTML = previewService();
    if ((k === 'km' || k === 'date') && $('#guess')) $('#guess').innerHTML = guessNote(form);
    return;
  }
  if (form.kind === 'paper') {
    $('#pre').innerHTML = previewPaper();
    if ($(`#era-${k}`)) $(`#era-${k}`).textContent = form[k] && era(form[k]);
    if (k === 'fuel') $('#u-size').textContent = unitOf({ key: 'size' }, form);
    return;
  }
  if (form.kind !== 'fill') return;
  $('#pre').innerHTML = preview();
});
// 見出しを開いたときに、その中身を描く
sheetEl.addEventListener(
  'toggle',
  (e) => {
    const k = e.target.dataset.sec;
    if (k === undefined || form?.kind !== 'book' || form.open.has(k) === e.target.open) return;
    if (e.target.open) form.open.add(k);
    else form.open.delete(k);
    drawSheet();
    [...sheetEl.querySelectorAll('details')].find((x) => x.dataset.sec === k)?.querySelector('summary').focus({ preventScroll: true });
  },
  true,
);
sheetEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !e.target.matches('input:not([type=checkbox])')) return;
  e.preventDefault();
  // 項目が多い車検証では、保存せずに次の欄へ進む
  if (form?.kind === 'paper') {
    const all = [...sheetEl.querySelectorAll('.body input, .body select, .body textarea')];
    return all[all.indexOf(e.target) + 1]?.focus();
  }
  if (touch) e.target.blur();
  else run(submit);
});
sheetEl.addEventListener('cancel', leave);
sheetEl.addEventListener('close', () => {
  form = null;
  if (stale) draw();
  setTimeout(renew, 1500); // 保存が終わるのを待つ
});
addEventListener('hashchange', () => {
  leave();
  close();
  draw();
  scrollTo(0, 0);
});
let w = innerWidth;
addEventListener('resize', () => {
  if (w === innerWidth) return;
  w = innerWidth;
  paint();
});
// 開いたまま日付が変わったら、今月の集計などを描き直す
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && drawnOn !== today() && !form) draw();
});
(async () => {
  try {
    await S.init(() => {
      if (form) stale = true;
      else draw();
    });
    draw();
  } catch (e) {
    console.error(e);
    $('#main').innerHTML = '<p class="empty">開けませんでした。プライベートブラウズになっていないかを確認して、読み込み直してください。</p>';
  }
  if ('serviceWorker' in navigator) {
    // 新しい版が届いたら、入力中でなければすぐに切り替える。入力中なら、閉じたあとに切り替える
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (had) fresh = true;
      had = true;
      renew();
    });
    try {
      // 画面を開いたときと、ほかのアプリから戻ったときに、新しい版がないか確かめる
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    } catch (e) {
      console.error(e);
    }
  }
})();
