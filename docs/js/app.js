// 画面と操作。計算は fuel.js、保存は store.js、書き出しの形は pack.js
import { chart } from './charts.js';
import { HEADER, decode, plan, readCsv } from './csv.js';
import { before, byYear, digits, distances, economy, parseForm, summary, third, twinOf } from './fuel.js';
import { findShops, readBook } from './shops.js';
import { COSTS, LEGAL, TYPES, canSelf, costKeys, daysTo, expiry, parseService, reshape, rest, sortServices, total } from './service.js';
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

let form = null, // 開いている入力画面 { kind: 'fill' | 'service' | 'vehicle' | 'confirm', ... }
  range = '1y',
  hist = 'fill', // 履歴に出すもの。給油（fill）と整備・車検（service）
  only = '', // 整備・車検の履歴を、1つの種類に絞る
  distBy = 'month', // 走行距離のグラフを、月別（month）と年別（year）のどちらで出すか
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
const segs = (cls, label, attr, now, list) =>
  `<div class="seg ${cls}" role="group" aria-label="${label}">${list.map(([k, l]) => `<button data-${attr}="${esc(k)}" aria-pressed="${k === now}">${esc(l)}</button>`).join('')}</div>`;
// 画面の上の見出し。左右の矢印で次の乗り物へ、名前を押すと一覧が開く
const header = (page) => {
  const many = S.vehicles().length > 1,
    arrow = (n, d, l) => (many ? `<button data-step="${n}" aria-label="${l}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>` : '<span></span>');
  return `<div class="top">${arrow(-1, 'M15 5l-7 7 7 7', '前の乗り物')}<button class="name" data-cars aria-haspopup="dialog"><h1><span>${esc(S.vehicle().name)}</span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg></h1><small>${page}</small></button>${arrow(1, 'M9 5l7 7-7 7', '次の乗り物')}</div>`;
};
const eco = (ok) => ok.map((r) => ({ v: r.kmL, l: md(r.date), t: slash(r.date) }));
function row(r, all) {
  const why = r.wrong ? '距離を確認' : r.missed ? '記録漏れあり' : !r.full ? '次の満タンに合算' : '計算の起点';
  return `<button class="row" data-edit="${esc(r.id)}"><span class="mid"><span class="t">${md(r.date)}　${esc(r.place || '店名なし')}</span><span class="s num">${n2(r.litres)} L・${r.yen ? `${n0(r.yen)}円（${unit(r)}円/L）` : '金額なし'}</span>${twinOf(all, r) ? '<span class="s warn-t">同じ内容の記録があります</span>' : ''}</span><span class="amt num">${r.kmL ? `${n1(r.kmL)} km/L` : '–'}<small${r.wrong ? ' class="warn-t"' : ''}>${r.kmL ? `${n0(r.span)} km` : why}</small></span></button>`;
}
// 給油と整備の件数。整備は、あるときだけ出す
const counts = (id) => `給油${S.fills(id).length}件${S.services(id).length ? `・整備${S.services(id).length}件` : ''}`;
const total0 = () => S.count() + S.serviceCount();
const yenOf = (v) => (v === null ? '金額なし' : `${n0(v)}円`);
function serviceRow(x) {
  const left = rest(x),
    split = left === null ? [] : [...Object.keys(COSTS).filter((k) => x[k] !== null).map((k) => `${COSTS[k]} ${n0(x[k])}円`), ...(left ? [left > 0 ? `その他 ${n0(left)}円` : `値引きなど −${n0(-left)}円`] : [])],
    sub = [x.title && x.place, x.odo ? `${n0(x.odo)} km` : '', canSelf(x.type) && x.by === 'self' ? '自分で作業' : ''].filter(Boolean).join('・');
  return `<button class="row" data-edit="${esc(x.id)}"><span class="mid"><span class="t">${md(x.date)}　${TYPES[x.type]}${x.title || x.place ? `<span class="what">${esc(x.title || x.place)}</span>` : ''}</span>${sub ? `<span class="s num">${esc(sub)}</span>` : ''}${split.length ? `<span class="s wrap num">${split.map((t, i) => `<span class="nw">${t}${i < split.length - 1 ? '・' : ''}</span>`).join('<wbr>')}</span>` : ''}</span><span class="amt num">${yenOf(x.yen)}</span></button>`;
}
// 車検の満了日。車検を記録していない乗り物には出さない
function due() {
  const d = expiry(S.services(S.vehicle().id));
  if (!d) return '';
  const n = daysTo(d, today());
  return `<p class="card due"><span>車検の満了日</span><b class="num">${slash(d)}</b><span class="num ${n < 0 ? 'err' : 'sub'}">${n < 0 ? `${-n}日過ぎています` : n ? `あと${n}日` : '今日まで'}</span></p>`;
}
const recent = () => {
  const list = sortServices(S.services(S.vehicle().id));
  return list.length ? `<section class="card"><header><h2>最近の整備・車検</h2><button class="link" data-go="history:service">すべて見る</button></header>${list.slice(-3).reverse().map(serviceRow).join('')}</section>` : '';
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
      top = `${header('ホーム')}${notices()}${due()}`;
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
    const top = `${header('履歴')}${segs('', '履歴の種類', 'hist', hist, [['fill', '給油'], ['service', '整備・車検']])}`;
    if (hist === 'service') {
      const list = sortServices(S.services(S.vehicle().id)).reverse(),
        have = Object.keys(TYPES).filter((k) => list.some((x) => x.type === k)),
        now = have.includes(only) ? only : '',
        months = new Map();
      for (const x of list) if (!now || x.type === now) months.set(x.date.slice(0, 7), [...(months.get(x.date.slice(0, 7)) || []), x]);
      if (!list.length) return `${top}<section class="card empty"><p>${esc(S.vehicle().name)}の整備・車検の記録はまだありません。</p><button class="btn pri" data-new style="margin-top:14px">最初の記録を入力</button></section>`;
      return `${top}${due()}${have.length > 1 ? `<div class="chips pick" role="group" aria-label="種類で絞る">${[['', 'すべて'], ...have.map((k) => [k, TYPES[k]])].map(([k, l]) => `<button class="chip" data-only="${k}" aria-pressed="${k === now}">${l}</button>`).join('')}</div>` : ''}${[...months].map(([k, a]) => `<div class="day"><span>${ym(k)}</span><span class="sub num">${n0(a.reduce((s, x) => s + (x.yen || 0), 0))}円</span></div><section class="card" style="padding-block:4px">${a.map(serviceRow).join('')}</section>`).join('')}`;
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
      // 何年分も並ぶときは、目盛りに年も入れる
      tick = (d, plain) => (range === 'all' ? `${d.slice(2, 4)}/${+d.slice(5, 7)}` : plain),
      bars = distBy === 'year' ? byYear(distances(fills).months).map((y) => ({ v: y.km, l: `${y.year}年`, t: `${y.year}年${y.part ? '（一部の期間）' : ''}`, part: y.part })) : dist.months.map((m) => ({ v: m.km, l: tick(m.month, `${+m.month.slice(5)}月`), t: `${ym(m.month)}${m.part ? '（一部の期間）' : ''}`, part: m.part })),
      best = [...s.ok].sort((a, b) => b.kmL - a.kmL),
      mon = new Map();
    if (s.rows.length) {
      const [y, m] = s.rows[0].date.split('-').map(Number),
        end = s.rows.at(-1).date.slice(0, 7);
      for (let i = 0; ; i++) {
        const k = iso(new Date(y, m - 1 + i, 1)).slice(0, 7);
        mon.set(k, 0);
        if (k >= end) break;
      }
      s.rows.forEach((r) => mon.set(r.date.slice(0, 7), mon.get(r.date.slice(0, 7)) + r.yen));
    }
    charts.push(
      ['#c1', eco(s.ok).map((d, i) => ({ ...d, l: tick(s.ok[i].date, d.l) })), { unit: 'km/L', avg: s.avg }],
      ['#c2', s.rows.filter((r) => r.yen).map((r) => ({ v: r.yen / r.litres, l: tick(r.date, md(r.date)), t: slash(r.date) })), { unit: '円/L' }],
      ['#c3', [...mon].map(([k, v]) => ({ v, l: tick(k, `${+k.slice(5)}月`), t: ym(k) })), { type: 'col', unit: '円', digits: 0 }],
      ['#c4', bars, { type: 'col', unit: 'km', digits: 0 }],
    );
    const tile = (l, v) => `<div><span class="sub">${l}</span><b>${v}</b></div>`,
      head = (t, u) => `<header><h2>${t}</h2><span class="sub">${u}</span></header>`,
      svg = (id, l) => `<svg class="chart" id="${id}" role="img" aria-label="${l}"></svg>`;
    return `${top}${segs('', '期間', 'range', range, [['3m', '3か月'], ['1y', '1年'], ['all', '全期間']])}
    <section class="card tiles four num">${tile('平均燃費', `${n1(s.avg)} km/L`)}${tile('1kmあたり', `${n1(s.perKm)}円`)}${tile('走行距離', `${n0(dist.total)} km`)}${tile('給油代', `${n0(s.yen)}円`)}</section>
    <section class="card">${head('燃費の推移', '点線は平均')}${svg('c1', '燃費の推移')}${best.length > 1 ? `<p class="sub num" style="margin-top:8px">最高は${slash(best[0].date)}の${n1(best[0].kmL)} km/L、最低は${slash(best.at(-1).date)}の${n1(best.at(-1).kmL)} km/Lです。</p>` : ''}</section>
    <section class="card">${head('走行距離', 'km')}<p class="num" style="margin-bottom:10px"><span class="sub">1か月あたり平均</span> <b style="font-size:1.35rem">${perMonth === null ? '–' : n0(perMonth)} km</b></p>${segs('', '走行距離のまとめ方', 'dist', distBy, [['month', '月別'], ['year', '年別（全期間）']])}${svg('c4', '走行距離')}
      <p class="sub" style="margin-top:8px">給油と給油の間の距離を日数で割り振った推定です。記録漏れの区間も含みます。${bars.some((b) => b.part) ? '薄い棒は、記録がその期間の一部だけのものです。' : ''}</p></section>
    <div class="half"><section class="card">${head('月ごとの給油代', '円')}${svg('c3', '月ごとの給油代')}</section><section class="card">${head('ガソリン単価の推移', '円/L')}${svg('c2', 'ガソリン単価の推移')}</section></div>`;
  },
  settings() {
    const { savedAt } = S.info(),
      n = S.dirty();
    return `<h1>設定</h1>${notices()}<div class="half"><section class="card"><h2>乗り物</h2><p class="sub">押すと、名前や種類を変えられます。</p>${S.vehicles().map((v) => `<button class="row" data-vedit="${esc(v.id)}"><span class="mid"><span class="t">${esc(v.name)}</span><span class="s">${TYPE[v.type]}・${counts(v.id)}</span></span><span class="link" style="margin:0;min-height:0">変更</span></button>`).join('')}<button class="btn" data-vnew style="margin-top:8px">乗り物を追加</button></section>
    <div><section class="card"><h2>ファイルに書き出す</h2><p class="sub gap">記録はこの端末の中だけにあります。すべての記録を1つのファイルにして、もう一方の端末への受け渡しと、消えたときの控えに使います。<br>${savedAt ? `最後の書き出し: ${when(savedAt)}${n ? '（そのあとに変更あり）' : ''}` : 'まだ書き出していません。'}</p><div class="btns"><button class="btn pri" data-export>書き出す</button>${!phone && navigator.canShare?.({ files: [new File(['{}'], 'a.json', { type: 'application/json' })] }) ? '<button class="btn" data-share>AirDropなどで送る</button>' : ''}</div>${phone ? '<p class="sub" style="margin-top:10px">「iCloud Drive」に保存すると、記録がiCloudに送られます。端末内だけに置くときは「このiPhone内」を選んでください。</p>' : ''}</section>
    <section class="card"><h2>ファイルを読み込む</h2><p class="sub gap">今の記録に統合します。同じ記録を両方で直したときは、後から直した方が残ります。同じファイルを何度読み込んでも、二重にはなりません。</p><label class="btn" tabindex="0">ファイルを選ぶ<input type="file" id="file" accept=".json,application/json" hidden></label></section>
    <section class="card"><h2>CSVから給油記録を入れる</h2><p class="sub gap">ほかのアプリや表計算ソフトの記録を取り込みます。選んだあとに、内容を確かめてから取り込みます。1行目の見出しは、次のとおりです。<br><span style="overflow-wrap:anywhere">${HEADER}</span></p><label class="btn" tabindex="0">CSVを選ぶ<input type="file" id="csv" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden></label></section>
    <section class="card"><h2>家計簿から店名を入れる</h2><p class="sub gap">家計簿アプリで書き出したファイル（.json）から、日付と金額が合う支出を探し、店名のない給油記録に店名を入れます。ファイルは照合に使うだけで、家計簿の内容は保存しません。<br>店名のない給油記録: ${noShop().length}件</p>${noShop().length ? '<label class="btn" tabindex="0">家計簿のファイルを選ぶ<input type="file" id="book" accept=".json,application/json" hidden></label>' : ''}</section></div></div>`;
  },
};
const noShop = () => S.vehicles().flatMap((v) => S.fills(v.id).filter((f) => !f.place).map((f) => ({ ...f, type: v.type, car: v.name })));
const paint = () => charts.forEach(([s, d, o]) => chart($(s), d, o));
const route = () => (Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : 'home');
function draw() {
  // 記録を読み終える前に描くと、記録が0件に見えてしまう
  if (!S.isReady()) return;
  stale = false;
  const r = route(),
    a = (k, i, l) => `<a href="#${k}" ${k === r ? 'aria-current="page"' : ''}>${icon(i)}${l}</a>`;
  $('#nav').innerHTML = `<span class="brand">給油記録</span>${a('home', 'home', 'ホーム')}${a('history', 'list', '履歴')}<button class="add" data-new>${icon('plus')}入力</button>${a('analysis', 'chart', '分析')}${a('settings', 'gear', '設定')}`;
  charts.length = 0;
  $('#tip').classList.remove('on');
  $('#main').innerHTML = views[r]();
  drawnOn = today();
  paint();
}

// ---------- 入力画面 ----------
const shell = (title, body, ok = '保存') => `<div class="sh"><button data-close>閉じる</button><h2>${title}</h2>${ok ? `<button data-ok>${ok}</button>` : '<span></span>'}</div><div class="body">${body}</div>`;
const lastPlace = (id) => economy(S.fills(id)).at(-1)?.place || '';
const newFill = (vehicleId = S.vehicle().id) => ({ kind: 'fill', id: null, vehicleId, date: today(), mode: 'odo', km: '', litres: '', unit: '', yen: '', full: true, missed: false, place: lastPlace(vehicleId), memo: '', used: [], auto: null });
const editFill = (f) => ({ ...f, kind: 'fill', mode: 'odo', km: String(f.odo), litres: f.litres.toFixed(2), yen: f.yen ? String(f.yen) : '', unit: f.yen ? unit(f) : '', used: f.yen ? ['litres', 'yen'] : ['litres'], auto: f.yen ? 'unit' : null, free: !f.yen });
const newService = (type = '', vehicleId = S.vehicle().id) => ({ kind: 'service', id: null, vehicleId, type, by: 'shop', date: today(), title: '', km: '', yen: '', ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, ''])), auto: true, until: '', place: '', memo: '' });
const editService = (x) => {
  const s = (v) => (v === null ? '' : String(v));
  return { ...x, kind: 'service', km: s(x.odo), yen: s(x.yen), ...Object.fromEntries(Object.keys(COSTS).map((k) => [k, s(x[k])])), auto: x.yen === null || rest(x) === 0 };
};
const parsedService = () => parseService(form, S.services(form.vehicleId), S.fills(form.vehicleId), today());
function previewService() {
  const { data, err, warn } = parsedService();
  if (err) return `<span class="${form.type ? 'err' : 'sub'}">${esc(err)}</span>`;
  const left = rest(data);
  return `<span class="sub">合計</span> <b class="num">${yenOf(data.yen)}</b>${left ? `<br><span class="sub num">${left > 0 ? `内訳に入っていない分が${n0(left)}円あります` : `内訳の合計より${n0(-left)}円少ない金額です（値引きなど）`}</span>` : ''}${warn.map((w) => `<br><span class="warn-t">${esc(w)}</span>`).join('')}`;
}
const recSeg = (f) => (f.id ? '' : segs('', '記録の種類', 'rec', f.kind, [['fill', '給油'], ['service', '整備・車検']]));
const carSelect = (f) => (S.vehicles().length > 1 ? `<label class="f" style="border:0"><span>乗り物</span><select id="f-vehicleId" data-f="vehicleId">${S.vehicles().map((v) => `<option value="${esc(v.id)}" ${v.id === f.vehicleId ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : '');
const HINT = { wash: '手洗い、洗車機など', oil: '銘柄、量など', tire: '銘柄、サイズなど', parts: 'ワイパー、電池など', goods: '買った物', inspect: '交換した部品など', other: '点検、修理など' };
const parsed = () => parseForm(form, S.fills(form.vehicleId), today());
function preview() {
  const { data, err, ok } = parsed(),
    list = S.fills(form.vehicleId);
  if (err) return `<span class="err">${esc(err)}</span>`;
  if (!ok) return '<span class="sub">走行距離と、給油量・単価・金額のうち2つを入れると、燃費が出ます</span>';
  const me = { ...data, id: form.id || '\uffff' },
    e = economy([...list.filter((x) => x.id !== form.id), me]).find((x) => x.id === me.id),
    twin = twinOf(list, me) ? '<br><span class="warn-t">同じ日・同じ金額・同じ量の記録が、すでにあります</span>' : '';
  return (
    (e.kmL
      ? `<span class="sub">今回の燃費</span><br><b class="num">${n1(e.kmL)} km/L</b> <span class="sub num">${n0(e.span)} km走行</span>`
      : `<span class="sub">${data.missed ? '記録漏れがあるため、今回の燃費は計算しません' : data.full ? '次の満タン給油から燃費が出ます' : '次に満タンにしたとき、今回の分も合わせて計算します'}</span>`) + twin
  );
}
const sheets = {
  fill(f) {
    const p = before(S.fills(f.vehicleId), f),
      num = (k, l, u, ph = '') => `<label class="f"><span>${l}</span><input id="f-${k}" data-f="${k}" inputmode="decimal" autocomplete="off" value="${esc(f[k])}" placeholder="${ph}" class="${f.auto === k ? 'auto' : ''}"><span>${u}</span></label>`,
      txt = (k, l, extra = '') => `<label class="f"><span>${l}</span><input class="txt" id="f-${k}" data-f="${k}" value="${esc(f[k])}" placeholder="任意" maxlength="${k === 'memo' ? 2000 : 200}" ${extra}></label>`,
      chk = (k, l) => `<label class="chk"><input type="checkbox" id="f-${k}" data-f="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`,
      places = [...new Set(S.vehicles().flatMap((v) => S.fills(v.id).map((x) => x.place)))].filter(Boolean);
    return shell(
      f.id ? '給油を直す' : '給油を入力',
      `${recSeg(f)}${carSelect(f)}${segs('', '距離の入れ方', 'mode', f.mode, [['odo', '総走行距離'], ['trip', '前回からの距離']])}
      ${num('km', f.mode === 'odo' ? '総走行距離' : '前回から', 'km', f.mode === 'odo' && p ? `前回 ${n0(p.odo)}` : '')}${num('litres', '給油量', 'L')}${num('unit', '単価', '円/L')}${num('yen', '金額', '円')}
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
      mine = S.vehicles().flatMap((v) => S.services(v.id)),
      keys = costKeys(f.type, f.by),
      costs = (ks) => ks.map((k) => num(k, COSTS[k], '円', '任意')).join(''),
      last = Math.max(0, ...[...S.fills(f.vehicleId), ...S.services(f.vehicleId)].filter((x) => x.id !== f.id).map((x) => x.odo || 0)),
      chips = `<div class="chips pick" role="group" aria-label="種類">${Object.entries(TYPES).map(([k, l]) => `<button class="chip" data-type="${k}" aria-pressed="${k === f.type}">${l}</button>`).join('')}</div>`;
    return shell(
      f.id ? '整備・車検を直す' : '整備・車検を入力',
      `${recSeg(f)}${carSelect(f)}${chips}${
        f.type
          ? `${canSelf(f.type) ? segs('', '作業した人', 'by', f.by, [['shop', 'お店に依頼'], ['self', '自分で作業']]) : ''}
      <label class="f"><span>日付</span><input type="date" id="f-date" data-f="date" value="${esc(f.date)}" max="${today()}"></label>
      ${f.type === 'inspect' ? `<label class="f"><span>次の満了日</span><input type="date" id="f-until" data-f="until" value="${esc(f.until)}"></label>` : ''}
      ${txt('title', '内容', `任意（${HINT[f.type]}）`, uniq(mine.filter((x) => x.type === f.type).map((x) => x.title)))}
      ${num('km', '総走行距離', 'km', `任意${last ? `（直近 ${n0(last)}）` : ''}`)}
      ${f.type === 'inspect' ? `<h3>法定費用</h3>${costs(LEGAL)}<h3>整備費用</h3>${costs(['parts', 'labor'])}<h3>合計</h3>` : costs(keys)}${num('yen', keys.length ? '合計' : '金額', '円')}
      ${keys.length ? '<p class="sub">内訳が分からないときは、合計だけで構いません。</p>' : ''}
      <div class="pre" id="pre" aria-live="polite">${previewService()}</div>
      ${txt('place', f.type === 'goods' ? '購入先' : 'お店', '任意', uniq([...mine, ...S.vehicles().flatMap((v) => S.fills(v.id))].map((x) => x.place)))}${txt('memo', 'メモ')}`
          : `<div class="pre" id="pre" aria-live="polite">${previewService()}</div>`
      }
      ${f.id ? '<button class="btn danger" data-del style="width:100%;margin-top:14px">この記録を削除</button>' : ''}`,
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
  csv(f) {
    const p = csvPlan(f),
      list = f.all ? p.rows : p.check,
      n = p.used.length,
      chip = (o, k, l, on) => `<button class="chip" data-pick="${o.line}:${k}" aria-pressed="${!!on}">${l}</button>`,
      one = (o) => `<div class="crow${o.data ? '' : ' off'}"><div class="mid"><b class="num">${o.date ? slash(o.date) : `${o.line}行目`}</b> <span class="num">${o.error ? '' : `${n0(o.odo)} km・${n2(o.litres)} L${o.yen ? `・${n0(o.yen)}円` : ''}`}</span>${o.kmL ? `<b class="num r">${n1(o.kmL)} km/L</b>` : ''}</div>
        ${o.error ? `<p class="err">${o.line}行目: ${esc(o.error)}</p>` : ''}${o.notes.map((x) => `<p class="sub">${esc(x)}</p>`).join('')}${o.state === 'have' ? '<p class="sub">取り込み済みか、同じ記録があります</p>' : ''}
        ${['new', 'maybe'].includes(o.state) ? `<div class="chips">${chip(o, 'use', '取り込む', o.use)}${o.use ? chip(o, 'full', '満タン', o.full) + chip(o, 'missed', '直前に記録漏れ', o.missed) : ''}</div>` : ''}</div>`;
    return `<div class="sh"><button data-close>やめる</button><h2>CSVの確認</h2><button data-ok ${n ? '' : 'disabled'}>取り込む</button></div><div class="body">
      <label class="f" style="border:0"><span>乗り物</span><select id="f-vehicleId" data-f="vehicleId">${S.vehicles().map((v) => `<option value="${esc(v.id)}" ${v.id === f.vehicleId ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <div class="pre"><b class="num">${n}件</b>を「${esc(S.vehicles().find((v) => v.id === f.vehicleId).name)}」に取り込みます。${n ? `<br><span class="sub num">${slash(p.used[0].date)}〜${slash(p.used.at(-1).date)}</span>` : ''}${p.have ? `<br><span class="sub">すでにある記録${p.have}件は、取り込みません。</span>` : ''}${p.bad ? `<br><span class="err">読めない行が${p.bad}件あります。</span>` : ''}</div>
      ${p.after.map((x) => `<label class="chk" style="border:0"><input type="checkbox" data-after="${esc(x.id)}" ${f.after[x.id] === false ? '' : 'checked'}><span>${slash(x.date)}の記録の前に、記録していない給油がある<br><span class="sub">このまま取り込むと、その回の燃費が${n1(x.kmL)} km/Lと大きくなりすぎるためです。</span></span></label>`).join('')}
      ${segs('', '表示する行', 'show', f.all ? 'all' : 'check', [['check', `確認が必要 ${p.check.length}件`], ['all', `すべて ${p.rows.length}件`]])}
      ${list.map(one).join('') || '<p class="empty">確認が必要な行はありません。</p>'}</div>`;
  },
  shops(f) {
    const n = f.list.filter((x) => x.pick).length,
      hit = f.list.filter((x) => x.options.length),
      ask = hit.filter((x) => !x.sure),
      sure = hit.filter((x) => x.sure),
      one = (x) => `<div class="crow"><div><b class="num">${slash(x.fill.date)}</b> <span class="num">${esc(x.fill.car)}・${n2(x.fill.litres)} L${x.fill.yen ? `・${n0(x.fill.yen)}円` : '・金額なし'}</span></div>
        <select class="shop" data-shop="${esc(x.fill.id)}" aria-label="${slash(x.fill.date)}の店名"><option value="">入れない</option>${x.options.map((o) => `<option value="${esc(o.place)}" ${o.place === x.pick ? 'selected' : ''}>${esc(o.place)}${o.notes.length ? `（${esc(o.notes.join('、'))}）` : ''}</option>`).join('')}</select>${x.sure ? '' : x.options.map((o) => `<p class="sub">${esc(o.place)}: ${esc(o.notes.join('、') || '日付と金額が同じ')}</p>`).join('')}</div>`,
      part = (t, l) => (l.length ? `<h2 style="margin-top:20px">${t} <span class="num">${l.length}件</span></h2>${l.map(one).join('')}` : '');
    return `<div class="sh"><button data-close>やめる</button><h2>店名の確認</h2><button data-ok ${n ? '' : 'disabled'}>入れる</button></div><div class="body"><div class="pre"><b class="num" id="shop-n">${n}件</b>の給油記録に店名を入れます。${f.list.length > hit.length ? `<br><span class="sub">合う支出が見つからない記録が${f.list.length - hit.length}件あります。</span>` : ''}</div>
      ${part('選んでください', ask)}${part('日付と金額が同じ', sure)}</div>`;
  },
  confirm: (f) => shell(esc(f.title), `<p style="padding:10px 0">${esc(f.text)}</p>`, esc(f.yes || '')),
};
const drawSheet = () => {
  const top = sheetEl.querySelector('.body')?.scrollTop || 0;
  sheetEl.className = ['fill', 'service', 'csv', 'shops'].includes(form.kind) ? '' : 'small';
  sheetEl.innerHTML = sheets[form.kind](form);
  sheetEl.querySelector('.body').scrollTop = top;
};
function open(f) {
  form = f;
  drawSheet();
  if (!sheetEl.open) sheetEl.showModal();
  if (!touch && !['cars', 'csv', 'shops', 'service'].includes(f.kind)) $(f.kind === 'vehicle' ? '#f-name' : '#f-km')?.focus();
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
      const undo = await S.put([{ id: f.id || crypto.randomUUID(), kind: 'service', data }]);
      await S.pickVehicle(data.vehicleId);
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
    } else if (f.kind === 'csv') {
      const p = csvPlan(f),
        items = p.used.map((o) => ({ id: o.id, kind: 'fill', data: o.data }));
      if (!items.length) return;
      for (const x of p.after)
        if (f.after[x.id] !== false) {
          const { id, ...data } = S.fills(f.vehicleId).find((y) => y.id === x.id);
          items.push({ id, kind: 'fill', data: { ...data, missed: true } });
        }
      const undo = await S.put(items);
      await S.pickVehicle(f.vehicleId);
      close();
      location.hash = 'history';
      draw();
      toastUndo(`${p.used.length}件を取り込みました`, undo);
    } else if (f.kind === 'shops') {
      // 確認しているあいだに、別の画面で店名が入った記録は変えない
      const now = new Map(noShop().map((x) => [x.id, x])),
        items = f.list
          .filter((x) => x.pick && now.has(x.fill.id))
          .map((x) => {
            const { id, type, car, ...data } = now.get(x.fill.id);
            return { id, kind: 'fill', data: { ...data, place: x.pick } };
          });
      if (!items.length) return;
      const undo = await S.put(items);
      close();
      draw();
      toastUndo(`${items.length}件に店名を入れました`, undo);
    } else {
      close();
      await f.fn();
    }
  } finally {
    busy = false;
  }
}

// ---------- 書き出しと読み込み ----------
async function send(share) {
  // 共有の画面はボタンを押した直後しか開けないので、ここで待ち時間を作らない
  const pack = S.makePack(),
    d = new Date(),
    file = new File([pack.text], `給油記録-${phone ? 'スマホ' : 'PC'}-${today()}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.json`, { type: 'application/json' });
  if (share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name === 'AbortError') return;
      throw new Error('共有の画面を開けませんでした');
    }
    // PCから送っただけでは、PCに控えのファイルは残らない
    if (!phone) return toast('送りました。もう一方の端末で読み込んでください');
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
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
  const from = `${when(p.createdAt)}に書き出したファイル`;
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
    title: p.fills + p.services ? '新しい内容はありません' : '記録のないファイルです',
    text: p.fills + p.services ? `${from}の給油記録${p.fills}件${p.services ? `と整備・車検の記録${p.services}件` : ''}は、すべてこの端末に反映済みです。この端末の記録は、給油${S.count()}件${S.serviceCount() ? `、整備・車検${S.serviceCount()}件` : ''}です。` : `${from}には、記録が入っていません。別の日時のファイルを選んでください。`,
  });
}
async function receive(file) {
  const p = S.readPack(await file.text());
  if (!p.rows.length) return nothingNew(p);
  const fills = p.rows.filter((r) => r.kind === 'fill').length,
    services = p.rows.filter((r) => r.kind === 'service').length,
    cars = p.rows.length - fills - services,
    parts = [fills && `給油記録${fills}件`, services && `整備・車検の記録${services}件`, cars && `乗り物の設定${cars}件`].filter(Boolean);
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

const csvPlan = (f) => plan(f.rows, S.fills(f.vehicleId), f.vehicleId, f.pick);
async function receiveCsv(file) {
  if (file.size > 5e6) throw new Error('ファイルが大きすぎます。給油記録のCSVを選んでください');
  const { rows } = readCsv(decode(await file.arrayBuffer()), today());
  open({ kind: 'csv', rows, vehicleId: S.vehicle().id, pick: {}, after: {}, all: false });
}

async function receiveBook(file) {
  const list = findShops(noShop(), readBook(await file.text())).sort((a, b) => (a.fill.date < b.fill.date ? 1 : -1));
  if (!list.some((x) => x.options.length)) return open({ kind: 'confirm', title: '合う支出がありません', text: `店名のない給油記録${list.length}件と、日付や金額が合う支出は見つかりませんでした。家計簿に店名が入っているか、書き出した時期が新しいかを確かめてください。` });
  open({ kind: 'shops', list: list.map((x) => ({ ...x, sure: !!x.pick })) });
}

// ---------- 操作 ----------
const acts = {
  // 整備・車検の履歴を見ているときは、その入力から始める
  new: () => open(route() === 'history' && hist === 'service' ? newService(only) : newFill()),
  rec: (k) => {
    if (k === form.kind) return;
    const { vehicleId, date } = form;
    open({ ...(k === 'fill' ? newFill(vehicleId) : newService('', vehicleId)), date });
    $(`[data-rec="${k}"]`).focus();
  },
  edit: (id) => {
    const v = S.vehicle().id,
      x = S.services(v).find((y) => y.id === id);
    open(x ? editService(x) : editFill(S.fills(v).find((y) => y.id === id)));
  },
  go: (v) => {
    [location.hash, hist] = v.split(':');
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
  dist: (v) => {
    distBy = v;
    const y = scrollY;
    draw();
    scrollTo(0, y);
  },
  close,
  ok: submit,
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
  vnew: () => open({ kind: 'vehicle', id: null, name: '', type: 'car' }),
  vedit: (id) => open({ ...S.vehicles().find((v) => v.id === id), kind: 'vehicle' }),
  type: (t) => {
    if (form.kind === 'service') reshape(form, { type: t });
    else form.type = t;
    drawSheet();
    $(`#sheet [data-type="${t}"]`).focus();
  },
  vdel: () => {
    const { id } = form,
      { name } = S.vehicles().find((v) => v.id === id),
      ids = [...S.fills(id), ...S.services(id)].map((x) => x.id);
    open({
      kind: 'confirm',
      title: '削除しますか？',
      text: `「${name}」と、その記録（${counts(id)}）を削除します。`,
      yes: '削除する',
      fn: async () => {
        const undo = await S.remove([id, ...ids]);
        draw();
        toastUndo('削除しました', undo);
      },
    });
  },
  show: (v) => {
    form.all = v === 'all';
    drawSheet();
  },
  // 「取り込む」「満タン」「直前に記録漏れ」の選び直し
  pick: (v) => {
    const [line, k] = v.split(':'),
      o = csvPlan(form).rows.find((x) => x.line === Number(line));
    form.pick[line] = { ...form.pick[line], [k]: !o[k] };
    drawSheet();
    $(`[data-pick="${v}"]`)?.focus();
  },
  export: () => guard(() => send(phone)),
  share: () => guard(() => send(true)),
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const k = Object.keys(el.dataset).find((x) => Object.hasOwn(acts, x));
  if (k) run(() => acts[k](el.dataset[k]));
});
document.addEventListener('change', (e) => {
  const fn = { file: receive, csv: receiveCsv, book: receiveBook }[e.target.id];
  if (!fn) return;
  const [file] = e.target.files;
  e.target.value = '';
  if (file) run(() => fn(file));
});
sheetEl.addEventListener('input', (e) => {
  const k = e.target.dataset.f;
  if (e.target.dataset.shop) {
    form.list.find((x) => x.fill.id === e.target.dataset.shop).pick = e.target.value;
    const n = form.list.filter((x) => x.pick).length;
    $('#shop-n').textContent = `${n}件`;
    sheetEl.querySelector('[data-ok]').disabled = !n;
  }
  if (e.target.dataset.after) form.after[e.target.dataset.after] = e.target.checked;
  if (!k) return;
  if (form.kind === 'csv') {
    Object.assign(form, { vehicleId: e.target.value, pick: {}, after: {} });
    drawSheet();
    $('#f-vehicleId').focus();
    return;
  }
  const num = ['km', 'litres', 'unit', 'yen', ...Object.keys(COSTS)].includes(k);
  if (k === 'vehicleId') {
    if (!form.id && form.kind === 'fill' && form.place === lastPlace(form.vehicleId)) form.place = lastPlace(e.target.value);
    form.vehicleId = e.target.value;
    drawSheet();
    $('#f-vehicleId').focus();
    // 新しい入力で選び直したら、保存せずに閉じても、ほかの画面もその乗り物にそろえる。
    // 記録を直しているときは、保存して移したときにそろえる
    if (!form.id) {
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
    return;
  }
  if (form.kind !== 'fill') return;
  if (num && k !== 'km') {
    third(form, k);
    for (const x of ['litres', 'unit', 'yen']) {
      const el = $(`#f-${x}`);
      if (x !== k) el.value = form[x];
      el.classList.toggle('auto', form.auto === x);
    }
  }
  $('#pre').innerHTML = preview();
});
sheetEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !e.target.matches('input:not([type=checkbox])')) return;
  e.preventDefault();
  if (touch) e.target.blur();
  else run(submit);
});
sheetEl.addEventListener('close', () => {
  form = null;
  if (stale) draw();
  setTimeout(renew, 1500); // 保存が終わるのを待つ
});
addEventListener('hashchange', () => {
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
